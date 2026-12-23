import { recommendSalads } from '../lib/saladPairing'
import { getRecipe, saladRecipes } from './salads'
import type { DaySlot, Leftover, Ratings, WeekPlan } from './types'

export const LEFTOVER_PRESET_VERSION = 3

export const LEFTOVER_PANTRY: Leftover[] = [
  { ingredientId: 'apple', amount: 6, urgent: true },
  { ingredientId: 'soba', amount: 300, urgent: false },
  { ingredientId: 'buckwheat', amount: 400, urgent: false },
  { ingredientId: 'soy', amount: 10, urgent: false },
  { ingredientId: 'bulgur', amount: 300, urgent: false },
  { ingredientId: 'spaghetti', amount: 450, urgent: false },
  { ingredientId: 'tuna-can', amount: 300, urgent: false },
  { ingredientId: 'rice-round', amount: 400, urgent: false },
  { ingredientId: 'rice-basmati', amount: 1000, urgent: false },
  { ingredientId: 'fusilli', amount: 225, urgent: false },
  { ingredientId: 'ptitim', amount: 120, urgent: false },
  { ingredientId: 'olive-oil', amount: 13.25, urgent: false },
  { ingredientId: 'apple-vinegar', amount: 6.75, urgent: false },
  { ingredientId: 'truffle-oil', amount: 10, urgent: false },
  { ingredientId: 'carrot-grated', amount: 500, urgent: true },
  { ingredientId: 'white-beans', amount: 240, urgent: false },
  { ingredientId: 'pesto', amount: 100, urgent: true },
  { ingredientId: 'mustard-grainy', amount: 5.25, urgent: false },
  { ingredientId: 'tomato', amount: 250, urgent: true },
  { ingredientId: 'dill', amount: 20, urgent: true },
  { ingredientId: 'beet-cooked', amount: 500, urgent: true },
  { ingredientId: 'horseradish', amount: 10, urgent: false },
  { ingredientId: 'bryndza', amount: 125, urgent: true },
  { ingredientId: 'potato', amount: 360, urgent: false },
  { ingredientId: 'fish-head-bones', amount: 600, urgent: true },
  { ingredientId: 'cauliflower', amount: 150, urgent: true },
  { ingredientId: 'broccoli', amount: 200, urgent: true },
  { ingredientId: 'spinach-frozen', amount: 300, urgent: false },
  { ingredientId: 'ginger', amount: 50, urgent: false },
  { ingredientId: 'turkey-bones', amount: 500, urgent: true },
  { ingredientId: 'pollock', amount: 180, urgent: true },
  { ingredientId: 'meatballs-frozen', amount: 200, urgent: false },
]

const PRESET_DAYS: Array<Pick<DaySlot, 'id' | 'cookLabel' | 'lunchLabel' | 'recipeId' | 'busy'> & { saladId: string; lunchRecipeId?: string }> = [
  { id: 'tue-22', cookLabel: 'Вт 22.12', lunchLabel: 'Обед Ср 23.12', recipeId: 'tuna-pesto-spaghetti', saladId: 'salad-beet-bryndza', busy: true },
  { id: 'wed-23', cookLabel: 'Ср 23.12', lunchLabel: 'Обед Чт 24.12', recipeId: 'beef-teriyaki-soba', saladId: 'salad-apple-carrot-mustard', busy: false },
  { id: 'thu-24', cookLabel: 'Чт 24.12', lunchLabel: 'Обед Пт 25.12', recipeId: 'hake-garlic', lunchRecipeId: 'ukha-pollock', saladId: 'salad-beet-bryndza', busy: false },
  { id: 'fri-25', cookLabel: 'Пт 25.12', lunchLabel: 'Обед Сб 26.12', recipeId: 'turkey-buckwheat-beans', saladId: 'salad-apple-carrot-mustard', busy: false },
  { id: 'sat-26', cookLabel: 'Сб 26.12', lunchLabel: 'Обед Вс 27.12', recipeId: 'beef-meatballs-fusilli', saladId: 'salad-iron-spinach', busy: false },
  { id: 'sun-27', cookLabel: 'Вс 27.12', lunchLabel: 'Обед Пн 28.12', recipeId: 'turkey-thigh-buckwheat', lunchRecipeId: 'turkey-ptitim-soup', saladId: 'salad-warm-truffle', busy: false },
  { id: 'mon-28', cookLabel: 'Пн 28.12', lunchLabel: 'Обед Вт 29.12', recipeId: 'mussels-tomato-lime', saladId: 'salad-vitamin', busy: false },
]

export function buildLeftoverWeek(ratings: Ratings = {}, ironFocus = true): WeekPlan {
  const days: DaySlot[] = []
  for (const meta of PRESET_DAYS) {
    const main = getRecipe(meta.recipeId)
    const adjacent = days.length > 0 ? [days[days.length - 1].saladId] : []
    const recommended = recommendSalads(main, saladRecipes, { ironFocus, ratings, adjacentSaladIds: adjacent }, 3)
    const preferredOk = recommended.some((item) => item.salad.id === meta.saladId) || Boolean(meta.saladId)
    days.push({
      ...meta,
      saladId: preferredOk ? meta.saladId : recommended[0]?.salad.id ?? saladRecipes[0].id,
      lunchRecipeId: meta.lunchRecipeId,
      mainSwaps: {},
      saladSwaps: {},
    })
  }
  return { generatedAt: '2026-12-22T00:00:00.000Z', days }
}

export function isLeftoverWeek(week: WeekPlan | null): boolean {
  return Boolean(week?.days.some((day) => day.id === 'tue-22' && day.recipeId === 'tuna-pesto-spaghetti'))
}
