import { ingredientById } from '../data/ingredients'
import { isSoupRecipe, recipeById, recipes } from '../data/salads'
import { substitutions } from '../data/substitutions'
import { CATEGORIES, DAY_META, type BuyOverride, type DaySlot, type Leftover, type Ratings, type Recipe, type Swap, type Unit, type WeekPlan } from '../data/types'
import { normalizeCheckedShopping } from './shopping'
import type { PersistedState } from './storage'

const units: Unit[] = ['г', 'мл', 'шт', 'ч. л.', 'ст. л.', 'зубч.', 'уп']

function fail(path: string, reason: string): never {
  throw new Error(`${path} — ${reason}.`)
}

function object(value: unknown, path: string, fields?: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(path, 'ожидался объект')
  const proto = Object.getPrototypeOf(value)
  if (proto && Object.getPrototypeOf(proto) !== null) fail(path, 'некорректный объект')
  for (const key of Object.keys(value)) {
    if (key.length > 200 || Object.hasOwn(Object.prototype, key) || key === 'prototype' || (fields && !fields.includes(key))) {
      fail(path, `недопустимое поле «${key.slice(0, 80)}»`)
    }
  }
  return value as Record<string, unknown>
}

function list(value: unknown, path: string, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) fail(path, `ожидался список до ${max} элементов`)
  return Array.from(value)
}

function text(value: unknown, path: string, max = 120): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max || value.includes('\0')) {
    fail(path, `ожидался текст длиной от 1 до ${max} знаков`)
  }
  return value
}

function timestamp(value: unknown, path: string): string {
  const input = text(value, path, 32)
  const date = new Date(input)
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== input) fail(path, 'некорректная дата сохранения')
  return input
}

function choice<T extends string>(value: unknown, options: readonly T[], path: string): T {
  const found = options.find(option => option === value)
  if (!found) fail(path, `нужно одно из значений «${options.join('», «')}»`)
  return found
}

function flag(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') fail(path, 'ожидалось «да» или «нет»')
  return value
}

function amount(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1_000_000) {
    fail(path, 'количество должно быть от 0 до 1 000 000')
  }
  return value
}

function integer(value: unknown, path: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    fail(path, `ожидалось целое число от ${min} до ${max}`)
  }
  return value
}

function ingredient(value: unknown, path: string): string {
  const id = text(value, path)
  if (!ingredientById.has(id)) fail(path, `неизвестный продукт «${id}»`)
  return id
}

function recipe(value: unknown, path: string): Recipe {
  const id = text(value, path)
  const item = recipeById.get(id)
  if (!item) fail(path, `неизвестный рецепт «${id}»`)
  return item
}

function swaps(value: unknown, path: string, dishes: Recipe[], legacyWarnings?: string[]): Record<string, Swap> {
  const output: Record<string, Swap> = {}
  for (const [fromId, raw] of Object.entries(object(value, path))) {
    ingredient(fromId, path)
    const row = object(raw, path, ['toId', 'customNote', 'amountRatio', 'amount'])
    const swap: Swap = {}
    if (row.amount !== undefined) {
      swap.amount = amount(row.amount, path)
      if (swap.amount <= 0) fail(path, 'количество должно быть положительным')
    }
    if (row.customNote !== undefined) swap.customNote = text(row.customNote, path, 1000)
    if (row.toId !== undefined) {
      swap.toId = ingredient(row.toId, path)
      // Historical pairs must survive loading. Only the recipe-specific
      // cooking policy may decide whether a stored pair is usable today.
      const pair = substitutions.find(item => item.fromId === fromId && item.toId === swap.toId)
      if (!pair) fail(path, `неизвестная замена «${fromId}» на «${swap.toId}»`)
      if (row.amountRatio !== undefined && row.amountRatio !== pair.amountRatio) fail(path, 'неверный коэффициент замены')
      swap.amountRatio = pair.amountRatio
    } else if ((!swap.customNote && swap.amount === undefined) || row.amountRatio !== undefined) {
      fail(path, 'укажите количество, замену или заметку')
    }
    // Older clients could keep a previous soup's or salad's swap after
    // changing the dish. Only quarantine a fully validated entry.
    const contains = (dish: Recipe) => dish.ingredients.some(line => line.ingredientId === fromId)
    if (!dishes.some(contains) || (swap.amount !== undefined && !contains(dishes[0]))) {
      if (!legacyWarnings || !recipes.some(dish => dish.type === dishes[0].type && contains(dish))) {
        fail(path, `продукт «${fromId}» не входит в блюдо`)
      }
      const from = ingredientById.get(fromId)!.name
      const to = swap.toId ? ' → ' + ingredientById.get(swap.toId)!.name : ' (заметка)'
      legacyWarnings.push(`${path} — ${from}${to}. Запись пропущена, так как исходного продукта больше нет в блюде.`)
      continue
    }
    output[fromId] = swap
  }
  return output
}

function deduction(value: unknown, path: string, cooked?: boolean): Record<string, number> {
  const result: Record<string, number> = {}
  for (const [id, quantity] of Object.entries(object(value, path))) {
    if (!cooked) fail(path, 'есть списание для неприготовленного блюда')
    result[ingredient(id, path)] = amount(quantity, path)
  }
  return result
}

function daySlot(value: unknown, index: number, legacyWarnings?: string[]): DaySlot {
  const path = `День ${index + 1}`
  const d = object(value, path, [
    'id', 'cookLabel', 'lunchLabel', 'recipeId', 'lunchRecipeId', 'saladId', 'busy',
    'mainSwaps', 'saladSwaps', 'lunchSwaps', 'mainCooked', 'saladCooked', 'mainDeduction', 'saladDeduction',
  ])
  const dinner = recipe(d.recipeId, path)
  const lunch = d.lunchRecipeId === undefined ? dinner : recipe(d.lunchRecipeId, path)
  const salad = recipe(d.saladId, path)
  if (dinner.type !== 'main' || isSoupRecipe(dinner)) fail(path, 'на ужин нужно основное блюдо без супа')
  if (lunch.type !== 'main') fail(path, 'обед не может быть салатом')
  if (salad.type !== 'salad') fail(path, 'вместо салата указано основное блюдо')
  const day: DaySlot = {
    id: text(d.id, path, 16),
    cookLabel: text(d.cookLabel, path),
    lunchLabel: text(d.lunchLabel, path),
    recipeId: dinner.id,
    saladId: salad.id,
    busy: flag(d.busy, path),
    mainSwaps: swaps(d.mainSwaps === undefined ? {} : d.mainSwaps, `${path}, замены в основном блюде`, [dinner, lunch], legacyWarnings),
    saladSwaps: swaps(d.saladSwaps === undefined ? {} : d.saladSwaps, `${path}, замены в салате`, [salad], legacyWarnings),
  }
  if (d.lunchRecipeId !== undefined) day.lunchRecipeId = lunch.id
  if (d.lunchSwaps !== undefined) {
    if (lunch.id === dinner.id) fail(path, 'отдельные замены обеда требуют отдельного блюда')
    day.lunchSwaps = swaps(d.lunchSwaps, `${path}, замены в обеде`, [lunch], legacyWarnings)
  }
  if (d.mainCooked !== undefined) day.mainCooked = flag(d.mainCooked, path)
  if (d.saladCooked !== undefined) day.saladCooked = flag(d.saladCooked, path)
  if (d.mainDeduction !== undefined) day.mainDeduction = deduction(d.mainDeduction, path, day.mainCooked)
  if (d.saladDeduction !== undefined) day.saladDeduction = deduction(d.saladDeduction, path, day.saladCooked)
  return day
}

function week(value: unknown, defaults: PersistedState, legacyWarnings?: string[]): WeekPlan | null {
  if (value === null) return null
  const plan = object(value, 'Неделя', ['days', 'generatedAt'])
  const days = list(plan.days, 'Дни недели', 7).map((day, index) => daySlot(day, index, legacyWarnings))
  if (days.length !== 7) fail('Неделя', 'в плане должно быть семь дней')
  const labels = new Set<string>()
  const presetIds = new Set(defaults.week?.days.map(d => d.id))
  for (const { id } of days) {
    if (!DAY_META.some(meta => meta.id === id) && !presetIds.has(id)) fail('Неделя', `неизвестный день «${id}»`)
    const label = id.split('-')[0]
    if (labels.has(label)) fail('Неделя', `повторяется день «${id}»`)
    labels.add(label)
  }
  return { generatedAt: timestamp(plan.generatedAt, 'Неделя'), days }
}

function leftovers(value: unknown): Leftover[] {
  const ids = new Set<string>()
  return list(value, 'Остатки', 1000).map((entry, index) => {
    const path = `Остатки, строка ${index + 1}`
    const row = object(entry, path, ['ingredientId', 'amount', 'urgent', 'customName', 'customUnit', 'customCategory'])
    const id = text(row.ingredientId, path, 200)
    if (ids.has(id)) fail(path, `повторяется продукт «${id}»`)
    ids.add(id)
    const item: Leftover = { ingredientId: id, amount: amount(row.amount, path), urgent: flag(row.urgent, path) }
    if (id.startsWith('custom:')) {
      item.customName = text(row.customName, path, 180)
      if (id !== 'custom:' + item.customName.trim().toLocaleLowerCase('ru-RU').replaceAll('ё', 'е')) fail(path, 'название не совпадает с кодом продукта')
      item.customUnit = choice(row.customUnit, units, path)
      item.customCategory = choice(row.customCategory, CATEGORIES, path)
    } else {
      ingredient(id, path)
      if (row.customName !== undefined || row.customUnit !== undefined || row.customCategory !== undefined) {
        fail(path, 'название, единица и отдел для этого продукта заданы в каталоге')
      }
    }
    return item
  })
}

function ratings(value: unknown): Ratings {
  const result: Ratings = {}
  for (const [id, raw] of Object.entries(object(value, 'Оценки'))) {
    recipe(id, 'Оценки')
    const row = object(raw, 'Оценки', ['dmitriy', 'girlfriend'])
    const entry: Ratings[string] = {}
    for (const person of ['dmitriy', 'girlfriend'] as const) {
      if (row[person] !== undefined) entry[person] = choice(row[person], ['love', 'ok', 'hide'] as const, 'Оценки')
    }
    result[id] = entry
  }
  return result
}

function overrides(value: unknown): Record<string, BuyOverride> {
  const result: Record<string, BuyOverride> = {}
  for (const [id, raw] of Object.entries(object(value, 'Покупки'))) {
    ingredient(id, 'Покупки')
    const row = object(raw, 'Покупки', ['amount', 'unit'])
    result[id] = { amount: amount(row.amount, 'Покупки'), unit: choice(row.unit, units, 'Единица покупки') }
  }
  return result
}

// Construct a new state from known fields. Never spread import metadata over
// application state, and never apply a new sample menu as a migration.
export function validateState(value: unknown, defaults: PersistedState, legacyWarnings?: string[]): PersistedState {
  const data = object(value, 'Сохранение', [...Object.keys(defaults), 'version', 'exportedAt', '_sync'])
  if (data.version !== undefined && data.version !== 1) fail('Сохранение', 'эта версия файла не поддерживается')
  if (data.exportedAt !== undefined) timestamp(data.exportedAt, 'Дата экспорта')
  if (data.presetVersion !== undefined) integer(data.presetVersion, 'Версия меню', 1, defaults.presetVersion)
  if (data._sync !== undefined) {
    const old = object(data._sync, 'Синхронизация', ['clientId', 'revision'])
    text(old.clientId, 'Устройство')
    integer(old.revision, 'Версия синхронизации', 0, Number.MAX_SAFE_INTEGER)
  }
  const checked = list(data.checkedShopping === undefined ? [] : data.checkedShopping, 'Отметки покупок', 1000)
  return {
    week: week(data.week, defaults, legacyWarnings),
    leftovers: leftovers(data.leftovers),
    checkedShopping: normalizeCheckedShopping(checked.map(v => ingredient(text(v, 'Отметки покупок').trim(), 'Отметки покупок'))),
    ratings: ratings(data.ratings === undefined ? {} : data.ratings),
    budgetCap: data.budgetCap === undefined ? defaults.budgetCap : integer(data.budgetCap, 'Бюджет', 3500, 8000),
    budgetLimited: data.budgetLimited === undefined ? defaults.budgetLimited : flag(data.budgetLimited, 'Ограничение бюджета'),
    personView: data.personView === undefined ? defaults.personView : choice(data.personView, ['dmitriy', 'girlfriend', 'batch'], 'Порции'),
    ironFocus: data.ironFocus === undefined ? defaults.ironFocus : flag(data.ironFocus, 'Акцент на железо'),
    presetVersion: defaults.presetVersion,
    buyOverrides: overrides(data.buyOverrides === undefined ? {} : data.buyOverrides),
    assembleCount: data.assembleCount === undefined ? 0 : integer(data.assembleCount, 'Номер сборки', 0, 1_000_000_000),
  }
}
