import { getRecipe } from '../data/salads'
import { preparationFor } from '../data/substitutions'
import type { DaySlot, DeductionSnapshot, Leftover, Recipe, Swap, WeekPlan } from '../data/types'
import { resolveLines, roundAmount } from './nutrition'

export function recipeDeduction(recipe: Recipe, swaps: Record<string, Swap> = {}): DeductionSnapshot {
  const snapshot: DeductionSnapshot = {}
  for (const line of resolveLines(recipe, swaps)) {
    snapshot[line.ingredientId] = roundAmount((snapshot[line.ingredientId] ?? 0) + line.amount, line.ingredientId)
  }
  return snapshot
}

export function applyDeduction(leftovers: Leftover[], needed: DeductionSnapshot): { leftovers: Leftover[]; snapshot: DeductionSnapshot } {
  const snapshot: DeductionSnapshot = {}
  const next = leftovers.map((item) => ({ ...item }))
  for (const [ingredientId, amount] of Object.entries(needed)) {
    const index = next.findIndex((item) => item.ingredientId === ingredientId)
    if (index < 0) {
      snapshot[ingredientId] = 0
      continue
    }
    const taken = Math.min(next[index].amount, amount)
    snapshot[ingredientId] = taken
    next[index] = { ...next[index], amount: Math.max(0, next[index].amount - taken) }
  }
  return { leftovers: next.filter((item) => item.amount > 0), snapshot }
}

export function restoreDeduction(leftovers: Leftover[], snapshot: DeductionSnapshot = {}): Leftover[] {
  const next = leftovers.map((item) => ({ ...item }))
  for (const [ingredientId, amount] of Object.entries(snapshot)) {
    if (amount <= 0) continue
    const index = next.findIndex((item) => item.ingredientId === ingredientId)
    if (index < 0) next.push({ ingredientId, amount, urgent: false })
    else next[index] = { ...next[index], amount: next[index].amount + amount }
  }
  return next
}

export function toggleDayCooked(
  week: WeekPlan,
  leftovers: Leftover[],
  dayId: string,
  kind: 'main' | 'salad',
): { week: WeekPlan; leftovers: Leftover[] } {
  const day = week.days.find((item) => item.id === dayId)
  if (!day) return { week, leftovers }
  const cooked = kind === 'main' ? Boolean(day.mainCooked) : Boolean(day.saladCooked)
  if (cooked) {
    const snapshot = kind === 'main' ? day.mainDeduction : day.saladDeduction
    return {
      leftovers: restoreDeduction(leftovers, snapshot),
      week: {
        ...week,
        days: week.days.map((item) =>
          item.id === dayId
            ? kind === 'main'
              ? { ...item, mainCooked: false, mainDeduction: {} }
              : { ...item, saladCooked: false, saladDeduction: {} }
            : item,
        ),
      },
    }
  }

  const recipe = getRecipe(kind === 'main' ? day.recipeId : day.saladId)
  const swaps = kind === 'main' ? day.mainSwaps : day.saladSwaps
  // A legacy substitution needs confirmation before any stock is deducted.
  // The undo path above must still restore its original deduction snapshot.
  if (!preparationFor(recipe, swaps)) return { week, leftovers }
  const needed = recipeDeduction(recipe, swaps)
  if (kind === 'main' && day.lunchRecipeId && day.lunchRecipeId !== day.recipeId) {
    const lunch = getRecipe(day.lunchRecipeId)
    if (!preparationFor(lunch, day.lunchSwaps ?? {})) return { week, leftovers }
    const lunchNeed = recipeDeduction(lunch, day.lunchSwaps)
    for (const [ingredientId, amount] of Object.entries(lunchNeed)) {
      needed[ingredientId] = roundAmount(((needed[ingredientId] ?? 0) * 0.5) + amount * 0.5, ingredientId)
    }
    for (const ingredientId of Object.keys(needed)) {
      if (!(ingredientId in lunchNeed)) needed[ingredientId] = roundAmount(needed[ingredientId] * 0.5, ingredientId)
    }
  }
  const applied = applyDeduction(leftovers, needed)
  return {
    leftovers: applied.leftovers,
    week: {
      ...week,
      days: week.days.map((item) =>
        item.id === dayId
          ? kind === 'main'
            ? { ...item, mainCooked: true, mainDeduction: applied.snapshot }
            : { ...item, saladCooked: true, saladDeduction: applied.snapshot }
          : item,
      ),
    },
  }
}

export function releaseDayCooked(day: DaySlot, leftovers: Leftover[]): { day: DaySlot; leftovers: Leftover[] } {
  let nextLeftovers = leftovers
  if (day.mainCooked) nextLeftovers = restoreDeduction(nextLeftovers, day.mainDeduction)
  if (day.saladCooked) nextLeftovers = restoreDeduction(nextLeftovers, day.saladDeduction)
  return {
    leftovers: nextLeftovers,
    day: { ...day, mainCooked: false, saladCooked: false, mainDeduction: {}, saladDeduction: {} },
  }
}
