import { getIngredient } from '../data/ingredients'
import { getRecipe } from '../data/salads'
import { preparationFor, reviewedVariant } from '../data/substitutions'
import type { Macros, PersonView, Recipe, RecipeIngredient, Swap } from '../data/types'

export const EMPTY_MACROS: Macros = { kcal: 0, p: 0, f: 0, c: 0 }

export function addMacros(a: Macros, b: Macros): Macros {
  return { kcal: a.kcal + b.kcal, p: a.p + b.p, f: a.f + b.f, c: a.c + b.c }
}

export function scaleMacros(macros: Macros, factor: number): Macros {
  return {
    kcal: macros.kcal * factor,
    p: macros.p * factor,
    f: macros.f * factor,
    c: macros.c * factor,
  }
}

export function gramsOf(ingredientId: string, amount: number): number {
  const ingredient = getIngredient(ingredientId)
  if (ingredient.unit === 'шт' || ingredient.unit === 'зубч.') return amount * (ingredient.gramsPerPiece ?? 1)
  if (ingredient.unit === 'ч. л.') return amount * (ingredient.gramsPerTeaspoon ?? 5)
  if (ingredient.unit === 'ст. л.') return amount * (ingredient.gramsPerTablespoon ?? 15)
  if (ingredient.unit === 'уп') return amount * (ingredient.standardPackGrams || 100)
  return amount
}

export function macrosForAmount(ingredientId: string, amount: number): Macros {
  const ingredient = getIngredient(ingredientId)
  const grams = gramsOf(ingredientId, amount)
  return scaleMacros(ingredient.macrosPer100g, grams / 100)
}

export function ironForAmount(ingredientId: string, amount: number): number {
  const ingredient = getIngredient(ingredientId)
  return ingredient.ironMgPer100g * (gramsOf(ingredientId, amount) / 100)
}

export function recipeIron(recipe: Recipe, swaps: Record<string, Swap> = {}): number {
  return resolveLines(recipe, swaps).reduce((sum, line) => sum + ironForAmount(line.ingredientId, line.amount), 0)
}

export function slotIron(
  recipeId: string,
  saladId: string,
  mainSwaps: Record<string, Swap>,
  saladSwaps: Record<string, Swap>,
  view: PersonView,
): number {
  const main = recipeIron(getRecipe(recipeId), mainSwaps)
  const salad = recipeIron(getRecipe(saladId), saladSwaps)
  return (main + salad) * portionFactor(view)
}

export function dayIron(
  recipeId: string,
  lunchRecipeId: string | undefined,
  saladId: string,
  mainSwaps: Record<string, Swap>,
  saladSwaps: Record<string, Swap>,
  view: PersonView,
  lunchSwaps: Record<string, Swap> = {},
): number {
  if (!lunchRecipeId || lunchRecipeId === recipeId) {
    return slotIron(recipeId, saladId, mainSwaps, saladSwaps, view)
  }
  const dinner = recipeIron(getRecipe(recipeId), mainSwaps) * mealFactor(view)
  const lunch = recipeIron(getRecipe(lunchRecipeId), lunchSwaps) * mealFactor(view)
  const salad = recipeIron(getRecipe(saladId), saladSwaps) * portionFactor(view)
  return dinner + lunch + salad
}

export function linesHaveVitaminC(recipe: Recipe, swaps: Record<string, Swap> = {}): boolean {
  return resolveLines(recipe, swaps).some((line) => getIngredient(line.ingredientId).hasVitaminC)
}

export function linesHaveCalcium(recipe: Recipe, swaps: Record<string, Swap> = {}): boolean {
  return resolveLines(recipe, swaps).some((line) => getIngredient(line.ingredientId).isCalciumBlocker)
}

const IRON_SOURCE_IDS = new Set([
  'beef-lean',
  'beef-mince',
  'mussels',
  'turkey-thigh',
  'lentils',
  'red-lentils',
  'buckwheat',
  'white-beans',
  'red-beans',
  'chickpeas',
  'pumpkin-seeds',
])

export function isHighIronMain(recipe: Recipe, swaps: Record<string, Swap> = {}): boolean {
  if (recipe.type !== 'main') return false
  return resolveLines(recipe, swaps).some((line) => IRON_SOURCE_IDS.has(line.ingredientId))
}

export function isLowerIronMain(recipe: Recipe, swaps: Record<string, Swap> = {}): boolean {
  if (recipe.type !== 'main' || isHighIronMain(recipe, swaps)) return false
  const ids = resolveLines(recipe, swaps).map((line) => line.ingredientId)
  return recipe.proteinCategory === 'fish' || ids.includes('chicken-breast')
}

export function isIronFriendlySalad(recipe: Recipe, swaps: Record<string, Swap> = {}): boolean {
  return recipe.type === 'salad' && linesHaveVitaminC(recipe, swaps) && !linesHaveCalcium(recipe, swaps)
}

export function isHighIronRecipe(recipe: Recipe, swaps: Record<string, Swap> = {}): boolean {
  if (recipe.type === 'main') return isHighIronMain(recipe, swaps)
  return recipeIron(recipe, swaps) >= 5 || resolveLines(recipe, swaps).some((line) => line.ingredientId === 'pumpkin-seeds')
}

export function mealHasVitaminC(
  main: Recipe,
  salad: Recipe,
  mainSwaps: Record<string, Swap> = {},
  saladSwaps: Record<string, Swap> = {},
): boolean {
  return linesHaveVitaminC(main, mainSwaps) || linesHaveVitaminC(salad, saladSwaps)
}

export function calciumConflictsWithIron(
  main: Recipe,
  salad: Recipe,
  mainSwaps: Record<string, Swap> = {},
  saladSwaps: Record<string, Swap> = {},
): boolean {
  return isHighIronMain(main, mainSwaps) && linesHaveCalcium(salad, saladSwaps)
}

export function formatIron(mg: number): string {
  return `${mg.toFixed(1).replace('.', ',')} мг`
}

export function priceForAmount(ingredientId: string, amount: number): number {
  const ingredient = getIngredient(ingredientId)
  if (ingredient.unit === 'шт') return amount * ingredient.approxPricePerUnit
  return (gramsOf(ingredientId, amount) / 100) * ingredient.approxPricePerUnit
}

export function portionFactor(view: PersonView): number {
  if (view === 'dmitriy') return 0.6
  if (view === 'girlfriend') return 0.4
  return 1
}

export function mealFactor(view: PersonView): number {
  if (view === 'dmitriy') return 0.3
  if (view === 'girlfriend') return 0.2
  return 0.5
}

export type ResolvedLine = RecipeIngredient & {
  originalId: string
  swapped: boolean
  customNote?: string
}

export function resolveLines(recipe: Recipe, swaps: Record<string, Swap> = {}): ResolvedLine[] {
  const choices = reviewedVariant(recipe, swaps)
  return recipe.ingredients.map(line => {
    const originalId = line.ingredientId
    const edit = swaps[originalId]
    const selected = choices?.get(originalId)
    const amount = choices && edit?.amount !== undefined ? edit.amount : line.amount * (selected?.amountRatio ?? 1)
    return {
      ...line, originalId, amount,
      ingredientId: selected?.toId ?? originalId,
      swapped: !!selected,
      customNote: edit?.customNote,
      note: selected ? selected.note : line.note,
    }
  })
}

// Use this object only in consumers that expect an unmodified Recipe,
// e.g. salad matching. Never apply its substitutions a second time.
export function plannedRecipe(recipe: Recipe, swaps: Record<string, Swap> = {}): Recipe {
  const guide = preparationFor(recipe, swaps)
  if (!guide || !Object.values(swaps).some(s => s.toId || s.amount !== undefined)) return recipe
  const ingredients = resolveLines(recipe, swaps)
  const protein = ingredients.find(line => line.role === 'protein' && line.swapped)?.ingredientId
  const proteinCategory = protein?.startsWith('chicken-') || protein?.startsWith('turkey-') ? 'poultry'
    : protein?.startsWith('beef-') ? 'beef'
    : protein && ['shrimp', 'squid', 'mussels'].includes(protein) ? 'seafood'
    : protein && ['tuna-can', 'tilapia', 'cod', 'hake', 'pollock', 'redfish', 'pike-perch', 'chum', 'pink-salmon'].includes(protein) ? 'fish'
    : protein === 'chickpeas' && recipe.proteinCategory === 'fish' && !ingredients.some(line => line.ingredientId === 'tuna-can') ? 'mixed'
    : recipe.proteinCategory
  return { ...recipe, ...guide, note: guide.note, ingredients, proteinCategory }
}

// Preserve entered fractions for shopping and stock. Round only binary noise,
// never a user's 0.1 spoon to zero or a 0.25 clove up to half.
export function roundAmount(amount: number, _ingredientId: string): number {
  return Number.isFinite(amount) ? Number(amount.toFixed(4)) : 0
}

export function recipeMacros(recipe: Recipe, swaps: Record<string, Swap> = {}): Macros {
  return resolveLines(recipe, swaps).reduce(
    (sum, line) => addMacros(sum, macrosForAmount(line.ingredientId, line.amount)),
    EMPTY_MACROS,
  )
}

export function recipeCost(recipe: Recipe, swaps: Record<string, Swap> = {}): number {
  return resolveLines(recipe, swaps).reduce(
    (sum, line) => sum + priceForAmount(line.ingredientId, line.amount),
    0,
  )
}

export function slotMacros(
  recipeId: string,
  saladId: string,
  mainSwaps: Record<string, Swap>,
  saladSwaps: Record<string, Swap>,
  view: PersonView,
): Macros {
  const main = recipeMacros(getRecipe(recipeId), mainSwaps)
  const salad = recipeMacros(getRecipe(saladId), saladSwaps)
  return scaleMacros(addMacros(main, salad), portionFactor(view))
}

export function dayMacros(
  recipeId: string,
  lunchRecipeId: string | undefined,
  saladId: string,
  mainSwaps: Record<string, Swap>,
  saladSwaps: Record<string, Swap>,
  view: PersonView,
  lunchSwaps: Record<string, Swap> = {},
): Macros {
  if (!lunchRecipeId || lunchRecipeId === recipeId) {
    return slotMacros(recipeId, saladId, mainSwaps, saladSwaps, view)
  }
  const dinner = scaleMacros(recipeMacros(getRecipe(recipeId), mainSwaps), mealFactor(view))
  const lunch = scaleMacros(recipeMacros(getRecipe(lunchRecipeId), lunchSwaps), mealFactor(view))
  const salad = scaleMacros(recipeMacros(getRecipe(saladId), saladSwaps), portionFactor(view))
  return addMacros(addMacros(dinner, lunch), salad)
}

export function formatMacros(macros: Macros): string {
  return `${Math.round(macros.kcal)} ккал · Б ${Math.round(macros.p)} · Ж ${Math.round(macros.f)} · У ${Math.round(macros.c)}`
}

export function formatAmount(ingredientId: string, amount: number): string {
  const ingredient = getIngredient(ingredientId)
  const rounded = roundAmount(amount, ingredientId)
  const pretty = Number.isInteger(rounded) ? String(rounded) : String(rounded).replace('.', ',')
  return `${pretty} ${ingredient.unit}`
}

export function formatPlainAmount(amount: number, unit: string): string {
  if (!Number.isFinite(amount)) return `0 ${unit}`
  const rounded = Math.round(amount * 100) / 100
  const pretty = Number.isInteger(rounded) ? String(rounded) : String(rounded).replace('.', ',')
  return `${pretty} ${unit}`
}
