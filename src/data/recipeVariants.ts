import { getRecipe } from './salads'
import type { Recipe, Substitution } from './types'

export type Preparation = Pick<Recipe, 'title' | 'steps' | 'cookTimeMin' | 'note'>
export type Variant = Substitution & { recipeId: string; preparation: Preparation }

// A changed step owns its timer. Unchanged steps (e.g. cooking a side dish)
// are shared with the original recipe. Step numbers match the recipe screen.
export function v(
  recipeId: string, fromId: string, toId: string, title: string,
  steps: Record<number, string | [string, number]>, tip: string,
  amountRatio = 1, cookTimeMin?: number,
): Variant {
  const recipe = getRecipe(recipeId)
  if (Object.keys(steps).some(n => !recipe.steps[Number(n) - 1])) throw new Error('Нет шага в ' + recipeId)
  return {
    recipeId, fromId, toId, amountRatio, stepNote: tip,
    preparation: {
      title, cookTimeMin: cookTimeMin ?? recipe.cookTimeMin,
      steps: recipe.steps.map((original, index) => {
        const change = steps[index + 1]
        if (!change) return original
        if (typeof change === 'string') return { text: change }
        return { text: change[0], timerMin: change[1] }
      }),
    },
  }
}
