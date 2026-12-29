import { findIngredient } from '../data/ingredients'
import { getRecipe } from '../data/salads'
import type { DaySlot, Swap } from '../data/types'
import { ratingLabel } from './labels'
import type { PersistedState as Menu } from './storage'

export type Difference = { label: string; local: string; remote: string }

const product = (id: string) => findIngredient(id)?.name ?? id
const yes = (value?: boolean) => value ? 'Да' : 'Нет'

function edits(swaps: Record<string, Swap>) {
  return Object.entries(swaps).map(([key, swap]) =>
    [product(key), swap.toId && '→ ' + product(swap.toId),
      swap.amount !== undefined && `${swap.amount} ${findIngredient(swap.toId ?? key)?.unit ?? ''} на полную партию`,
      swap.customNote].filter(Boolean).join(' '))
}

function meal(day: DaySlot, salad: boolean) {
  const id = salad ? day.saladId : day.recipeId
  const swaps = salad ? day.saladSwaps : day.mainSwaps
  const cooked = salad ? day.saladCooked : day.mainCooked
  const notes = edits(swaps)
  const deduction = salad ? day.saladDeduction : day.mainDeduction
  const used = Object.entries(deduction ?? {}).map(([key, amount]) => `${product(key)} ${amount} ${findIngredient(key)?.unit ?? ''}`)
  return [getRecipe(id).title, ...notes, cooked && 'Готово', ...used].filter(Boolean).join(' · ')
}

function planRows({ week, leftovers, assembleCount }: Pick<Menu, 'week' | 'leftovers' | 'assembleCount'>) {
  const result = new Map<string, string>()
  week?.days.forEach((day, index) => {
    const n = index + 1
    result.set(`День ${n} · Ужин`, `${day.cookLabel} · ${meal(day, false)}${day.busy ? ' · Мало времени' : ''}`)
    result.set(`День ${n} · Обед`, [day.lunchLabel, getRecipe(day.lunchRecipeId ?? day.recipeId).title, ...edits(day.lunchSwaps ?? {})].join(' · '))
    result.set(`День ${n} · Салат`, meal(day, true))
  })
  for (const item of leftovers) {
    const name = item.customName ?? product(item.ingredientId)
    result.set(`Остатки · ${name}`, `${item.amount} ${item.customUnit ?? findIngredient(item.ingredientId)?.unit}${item.urgent ? ' · Срочно' : ''}${item.customCategory ? ' · ' + item.customCategory : ''}`)
  }
  result.set('Номер сборки', String(assembleCount))
  if (week) result.set('Создано', new Date(week.generatedAt).toLocaleString('ru-RU'))
  return result
}

function rows(m: Menu) {
  const result = planRows(m)
  result.set('Бюджет', `${m.budgetCap} ₽`)
  result.set('Ограничить бюджет', yes(m.budgetLimited))
  result.set('Акцент на железо', yes(m.ironFocus))
  result.set('Порции', ({ batch: 'Всё блюдо', dmitriy: 'Дмитрий', girlfriend: 'Девушка' })[m.personView])
  for (const id of m.checkedShopping) result.set('Покупки · ' + product(id), 'Куплено')
  for (const [id, item] of Object.entries(m.buyOverrides)) result.set('Фасовка · ' + product(id), `${item.amount} ${item.unit}`)
  for (const [id, votes] of Object.entries(m.ratings)) {
    for (const person of ['dmitriy', 'girlfriend'] as const) {
      const vote = votes[person]
      if (vote) result.set(`${getRecipe(id).title} · ${person === 'dmitriy' ? 'Дмитрий' : 'Девушка'}`, ratingLabel[vote])
    }
  }
  return result
}

function differences(a: Map<string, string>, b: Map<string, string>): Difference[] {
  return [...new Set([...a.keys(), ...b.keys()])].filter(key => a.get(key) !== b.get(key)).map(label => ({
    label, local: a.get(label) ?? '—', remote: b.get(label) ?? '—',
  }))
}

export function compareMenus(a: Menu, b: Menu, planOnly = false) {
  return planOnly ? differences(planRows(a), planRows(b)) : differences(rows(a), rows(b))
}
