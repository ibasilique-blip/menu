import { CATEGORIES, type IngredientCategory, type Leftover, type WeekPlan } from '../data/types'
import { findIngredient, findIngredientByName, getIngredient } from '../data/ingredients'
import { getRecipe } from '../data/salads'
import type { BuyOverride, Unit } from '../data/types'
import { formatAmount, formatPlainAmount, priceForAmount, resolveLines, roundAmount } from './nutrition'

function lunchRecipeIdOf(day: { recipeId: string; lunchRecipeId?: string }): string {
  return day.lunchRecipeId && day.lunchRecipeId !== day.recipeId ? day.lunchRecipeId : day.recipeId
}

export type ShoppingLine = {
  ingredientId: string
  name: string
  category: IngredientCategory
  unit: string
  needed: number
  atHome: number
  toBuy: number
  cost: number
}

function leftoverHomeAmount(leftover: Leftover, ingredientId: string): number {
  if (leftover.ingredientId === ingredientId) return leftover.amount
  const ingredient = findIngredient(ingredientId)
  if (!ingredient) return 0
  if (leftover.customName && leftover.customName.trim().toLocaleLowerCase('ru-RU') === ingredient.name.toLocaleLowerCase('ru-RU')) {
    return convertAmount(leftover.amount, leftover.customUnit ?? ingredient.unit, ingredient.unit, ingredientId)
  }
  const matched = leftover.customName ? findIngredientByName(leftover.customName) : undefined
  if (matched?.id === ingredientId) {
    return convertAmount(leftover.amount, leftover.customUnit ?? matched.unit, matched.unit, ingredientId)
  }
  return 0
}

function convertAmount(amount: number, from: Unit, to: Unit, ingredientId: string): number {
  if (from === to) return amount
  const ingredient = findIngredient(ingredientId)
  if (!ingredient) return amount
  const grams = (() => {
    if (from === 'г' || from === 'мл') return amount
    if (from === 'шт' || from === 'зубч.') return amount * (ingredient.gramsPerPiece ?? 1)
    if (from === 'ч. л.') return amount * (ingredient.gramsPerTeaspoon ?? 5)
    if (from === 'ст. л.') return amount * (ingredient.gramsPerTablespoon ?? 15)
    if (from === 'уп') return amount * (ingredient.standardPackGrams || 100)
    return amount
  })()
  if (to === 'г' || to === 'мл') return grams
  if (to === 'шт' || to === 'зубч.') return grams / (ingredient.gramsPerPiece ?? 1)
  if (to === 'ч. л.') return grams / (ingredient.gramsPerTeaspoon ?? 5)
  if (to === 'ст. л.') return grams / (ingredient.gramsPerTablespoon ?? 15)
  if (to === 'уп') return grams / (ingredient.standardPackGrams || 100)
  return amount
}

export function buyAmountInIngredientUnit(ingredientId: string, override: BuyOverride): number {
  const ingredient = getIngredient(ingredientId)
  return convertAmount(override.amount, override.unit, ingredient.unit, ingredientId)
}

export function buildShoppingList(week: WeekPlan, leftovers: Leftover[]): ShoppingLine[] {
  const needed = new Map<string, number>()

  for (const day of week.days) {
    const main = getRecipe(day.recipeId)
    const lunchId = lunchRecipeIdOf(day)
    const lunch = getRecipe(lunchId)
    const salad = getRecipe(day.saladId)
    const dinnerFactor = lunchId === day.recipeId ? 1 : 0.5
    const lunchFactor = lunchId === day.recipeId ? 0 : 0.5
    if (!day.mainCooked) {
      for (const line of resolveLines(main, day.mainSwaps)) {
        needed.set(line.ingredientId, (needed.get(line.ingredientId) ?? 0) + line.amount * dinnerFactor)
      }
      if (lunchFactor > 0) {
        for (const line of resolveLines(lunch, day.lunchSwaps)) {
          needed.set(line.ingredientId, (needed.get(line.ingredientId) ?? 0) + line.amount * lunchFactor)
        }
      }
    }
    if (!day.saladCooked) {
      for (const line of resolveLines(salad, day.saladSwaps)) {
        needed.set(line.ingredientId, (needed.get(line.ingredientId) ?? 0) + line.amount)
      }
    }
  }

  const home = new Map<string, number>()
  for (const leftover of leftovers) {
    if (findIngredient(leftover.ingredientId)) {
      home.set(leftover.ingredientId, (home.get(leftover.ingredientId) ?? 0) + leftover.amount)
    }
    for (const ingredientId of needed.keys()) {
      if (leftover.ingredientId === ingredientId) continue
      const extra = leftoverHomeAmount(leftover, ingredientId)
      if (extra > 0) home.set(ingredientId, (home.get(ingredientId) ?? 0) + extra)
    }
  }

  const lines: ShoppingLine[] = []
  for (const [ingredientId, amount] of needed) {
    const ingredient = getIngredient(ingredientId)
    const atHome = home.get(ingredientId) ?? 0
    const toBuy = Math.max(0, roundAmount(amount - atHome, ingredientId))
    if (!Number.isFinite(toBuy) || !Number.isFinite(amount)) continue
    lines.push({
      ingredientId,
      name: ingredient.name,
      category: ingredient.category,
      unit: ingredient.unit,
      needed: roundAmount(amount, ingredientId),
      atHome: roundAmount(atHome, ingredientId),
      toBuy,
      cost: priceForAmount(ingredientId, toBuy),
    })
  }

  return lines.sort((a, b) => a.name.localeCompare(b.name, 'ru'))
}

export function groupShopping(lines: ShoppingLine[]): { category: IngredientCategory; lines: ShoppingLine[] }[] {
  return CATEGORIES.map((category) => ({
    category,
    lines: lines.filter((line) => line.category === category),
  })).filter((group) => group.lines.length > 0)
}

/** A larger requirement can invalidate a checkmark or a chosen package.
 * Keep all unaffected purchases, including packs that still cover the need. */
export function purchasesToReview(before: ShoppingLine[], after: ShoppingLine[], checked: string[], overrides: Record<string, BuyOverride>) {
  const previous = new Map(before.map(line => [line.ingredientId, line.toBuy]))
  return after.filter(({ ingredientId: id, toBuy }) => {
    if (toBuy <= (previous.get(id) ?? 0)) return false
    const pack = overrides[id]
    return pack ? buyAmountInIngredientUnit(id, pack) < toBuy : checked.includes(id)
  })
}

export function shoppingTotal(lines: ShoppingLine[]): number {
  return lines.reduce((sum, line) => sum + line.cost, 0)
}

/** Stable shopping-row key: catalog ingredient id, unchanged across renders and syncs. */
export function shoppingItemKey(line: Pick<ShoppingLine, 'ingredientId'> | string): string {
  return typeof line === 'string' ? line.trim() : line.ingredientId.trim()
}

export function normalizeCheckedShopping(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const next: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const key = shoppingItemKey(item)
    if (!key || seen.has(key)) continue
    seen.add(key)
    next.push(key)
  }
  return next
}

export function isShoppingItemChecked(checked: readonly string[], line: Pick<ShoppingLine, 'ingredientId'> | string): boolean {
  const key = shoppingItemKey(line)
  return checked.some((item) => shoppingItemKey(item) === key)
}

export function toggleCheckedShopping(checked: readonly string[], id: string): string[] {
  const key = shoppingItemKey(id)
  if (!key) return normalizeCheckedShopping(checked)
  const current = normalizeCheckedShopping(checked)
  return current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
}

export function buyableShoppingLines(lines: ShoppingLine[]): ShoppingLine[] {
  return lines.filter((line) => line.toBuy > 0)
}

export function remainingShoppingLines(lines: ShoppingLine[], checked: readonly string[]): ShoppingLine[] {
  return buyableShoppingLines(lines).filter((line) => !isShoppingItemChecked(checked, line))
}

function formatBuyLine(line: ShoppingLine, override?: BuyOverride): string {
  const buy = override ? formatPlainAmount(override.amount, override.unit) : formatAmount(line.ingredientId, line.toBuy)
  if (!override && line.atHome > 0) {
    return `• ${line.name}: докупить ${buy} (нужно ${formatAmount(line.ingredientId, line.needed)}, дома ${formatAmount(line.ingredientId, line.atHome)})`
  }
  return `• ${line.name}: ${buy}`
}

export function shoppingPlainText(
  lines: ShoppingLine[],
  options: {
    checked?: readonly string[]
    buyOverrides?: Record<string, BuyOverride>
  } = {},
): string {
  const remaining = remainingShoppingLines(lines, options.checked ?? [])
  const groups = groupShopping(remaining)
  const blocks = groups.map((group) => {
    const rows = group.lines.map((line) => formatBuyLine(line, options.buyOverrides?.[shoppingItemKey(line)]))
    return `${group.category}\n${rows.join('\n')}`
  })
  return `Список покупок — Меню на неделю\n\n${blocks.join('\n\n')}`
}
