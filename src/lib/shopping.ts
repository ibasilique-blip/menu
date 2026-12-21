import { CATEGORIES, type IngredientCategory, type Leftover, type WeekPlan } from '../data/types'
import { getIngredient } from '../data/ingredients'
import { getRecipe } from '../data/salads'
import { formatAmount, priceForAmount, resolveLines, roundAmount } from './nutrition'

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

export function buildShoppingList(week: WeekPlan, leftovers: Leftover[]): ShoppingLine[] {
  const needed = new Map<string, number>()

  for (const day of week.days) {
    const main = getRecipe(day.recipeId)
    const salad = getRecipe(day.saladId)
    if (!day.mainCooked) {
      for (const line of resolveLines(main, day.mainSwaps)) {
        needed.set(line.ingredientId, (needed.get(line.ingredientId) ?? 0) + line.amount)
      }
    }
    if (!day.saladCooked) {
      for (const line of resolveLines(salad, day.saladSwaps)) {
        needed.set(line.ingredientId, (needed.get(line.ingredientId) ?? 0) + line.amount)
      }
    }
  }

  const home = new Map(leftovers.map((item) => [item.ingredientId, item.amount]))

  const lines: ShoppingLine[] = []
  for (const [ingredientId, amount] of needed) {
    const ingredient = getIngredient(ingredientId)
    const atHome = home.get(ingredientId) ?? 0
    const toBuy = Math.max(0, roundAmount(amount - atHome, ingredientId))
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

export function shoppingTotal(lines: ShoppingLine[]): number {
  return lines.reduce((sum, line) => sum + line.cost, 0)
}

export function shoppingPlainText(lines: ShoppingLine[]): string {
  const groups = groupShopping(lines)
  const blocks = groups.map((group) => {
    const rows = group.lines
      .filter((line) => line.toBuy > 0)
      .map((line) => {
        const buy = formatAmount(line.ingredientId, line.toBuy)
        if (line.atHome > 0) {
          return `• ${line.name}: докупить ${buy} (нужно ${formatAmount(line.ingredientId, line.needed)}, дома ${formatAmount(line.ingredientId, line.atHome)})`
        }
        return `• ${line.name}: ${buy}`
      })
    return `${group.category}\n${rows.join('\n')}`
  })
  return `Список покупок — Меню на неделю\n\n${blocks.join('\n\n')}`
}
