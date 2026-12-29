import { dinnerRecipes, getRecipe, isSoupRecipe, saladRecipes, soupRecipes } from '../data/salads'
import type { DaySlot, Leftover, Ratings, Recipe, WeekPlan } from '../data/types'
import { DAY_META } from '../data/types'
import { isHighIronMain, isIronFriendlySalad, isLowerIronMain, linesHaveCalcium, plannedRecipe, recipeCost, recipeIron, recipeMacros } from './nutrition'
import { bestSaladForMain, rankSalads, saladClashesWithMain, type SaladPairingContext } from './saladPairing'
import { buildShoppingList, shoppingTotal } from './shopping'

export type GenerateOptions = {
  leftovers: Leftover[]
  ratings: Ratings
  budgetLimited: boolean
  budgetCap: number
  busyDays: Record<string, boolean>
  previous?: WeekPlan | null
  seed?: number
  ironFocus?: boolean
}

function hidden(recipeId: string, ratings: Ratings): boolean {
  const rating = ratings[recipeId]
  return rating?.dmitriy === 'hide' || rating?.girlfriend === 'hide'
}

function ratingScore(recipeId: string, ratings: Ratings): number {
  const rating = ratings[recipeId]
  let score = 0
  if (rating?.dmitriy === 'love') score += 8
  if (rating?.girlfriend === 'love') score += 8
  if (rating?.dmitriy === 'love' && rating?.girlfriend === 'love') score += 6
  if (rating?.dmitriy === 'ok') score += 1
  if (rating?.girlfriend === 'ok') score += 1
  return score
}

function leftoverScore(recipe: Recipe, leftovers: Leftover[], dayIndex: number): number {
  const ids = new Set(recipe.ingredients.map((line) => line.ingredientId))
  let score = 0
  for (const leftover of leftovers) {
    if (!ids.has(leftover.ingredientId)) continue
    const urgency = leftover.urgent ? 14 : 6
    const early = dayIndex <= 2 ? 1.6 : 0.45
    score += urgency * early
  }
  return score
}

function overlapScore(recipe: Recipe, usedPerishable: Set<string>): number {
  let score = 0
  for (const line of recipe.ingredients) {
    if (usedPerishable.has(line.ingredientId)) score += 3
  }
  return score
}

function mulberry32(seed: number) {
  let t = seed >>> 0
  return () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

function pairingContext(ratings: Ratings, ironFocus: boolean, adjacentSaladIds: string[] = []): SaladPairingContext {
  return { ratings, ironFocus, adjacentSaladIds }
}

function neighborSalads(days: DaySlot[], index: number): string[] {
  const ids: string[] = []
  if (index > 0) ids.push(days[index - 1].saladId)
  if (index < days.length - 1) ids.push(days[index + 1].saladId)
  return ids
}

function pickSalad(
  main: Recipe,
  ratings: Ratings,
  leftovers: Leftover[],
  dayIndex: number,
  used: Set<string>,
  rand: () => number,
  budgetLimited = false,
  ironFocus = false,
  adjacentSaladIds: string[] = [],
): Recipe {
  const rankedAll = rankSalads(main, saladRecipes, pairingContext(ratings, ironFocus, adjacentSaladIds))
  const ironPool = ironFocus && isHighIronMain(main) ? rankedAll.filter((item) => item.ironFriendly) : rankedAll
  const ranked = ironPool.length > 0 ? ironPool : rankedAll
  const topScore = ranked[0]?.score ?? 0
  const pool = ranked.filter((item) => item.score >= topScore - 16).slice(0, 6)
  const candidates = pool.length > 0 ? pool : ranked
  const chosen = candidates
    .map((item) => ({
      salad: item.salad,
      score:
        item.score +
        leftoverScore(item.salad, leftovers, dayIndex) +
        (used.has(item.salad.id) ? -6 : 3) +
        (adjacentSaladIds.includes(item.salad.id) ? -10 : 0) +
        (budgetLimited ? -recipeCost(item.salad) / 40 : 0) +
        rand(),
    }))
    .sort((a, b) => b.score - a.score)
  return chosen[0]?.salad ?? bestSaladForMain(main, pairingContext(ratings, ironFocus, adjacentSaladIds))?.salad ?? saladRecipes[0]
}

function emptyDay(meta: (typeof DAY_META)[number], busy: boolean): DaySlot {
  return {
    id: meta.id,
    cookLabel: meta.cookLabel,
    lunchLabel: meta.lunchLabel,
    recipeId: dinnerRecipes[0].id,
    saladId: saladRecipes[0].id,
    busy,
    mainSwaps: {},
    saladSwaps: {},
  }
}

export function generateWeek(options: GenerateOptions): WeekPlan {
  const rand = mulberry32(options.seed ?? Date.now())
  const usedMains = new Set<string>()
  const usedSalads = new Set<string>()
  const usedPerishable = new Set<string>()
  let previousProtein: string | null = null
  const days: DaySlot[] = []

  for (let index = 0; index < DAY_META.length; index += 1) {
    const meta = DAY_META[index]
    const busy = Boolean(options.busyDays[meta.id])
    const previousIds = new Set(options.previous?.days.map((day) => day.recipeId) ?? [])
    const candidates = dinnerRecipes.filter((recipe) => {
      if (hidden(recipe.id, options.ratings)) return false
      if (busy && recipe.cookTimeMin > 25) return false
      if (previousProtein && recipe.proteinCategory === previousProtein && recipe.proteinCategory !== 'mixed') return false
      return true
    })
    const pool = candidates.length > 0 ? candidates : dinnerRecipes.filter((recipe) => !hidden(recipe.id, options.ratings))
    const ranked = pool
      .map((recipe) => {
        let score = leftoverScore(recipe, options.leftovers, index)
        score += ratingScore(recipe.id, options.ratings)
        score += overlapScore(recipe, usedPerishable)
        if (usedMains.has(recipe.id)) score -= 40
        if (previousIds.has(recipe.id)) score -= 12
        if (options.budgetLimited && recipe.budgetTier === 'treat') score -= 7
        if (options.budgetLimited && recipe.budgetTier === 'budget') score += 3
        const protein = recipeMacros(recipe).p * 0.3
        if (protein >= 45 && protein <= 62) score += 4
        if (options.ironFocus && isHighIronMain(recipe)) score += 4 + Math.min(recipeIron(recipe), 40) / 16
        score += rand() * 2
        return { recipe, score }
      })
      .sort((a, b) => b.score - a.score)

    const chosen = ranked[0]?.recipe ?? dinnerRecipes[0]
    const previousSalad = days[index - 1]?.saladId
    const salad = pickSalad(chosen, options.ratings, options.leftovers, index, usedSalads, rand, options.budgetLimited, Boolean(options.ironFocus), previousSalad ? [previousSalad] : [])
    usedMains.add(chosen.id)
    usedSalads.add(salad.id)
    previousProtein = chosen.proteinCategory
    for (const line of [...chosen.ingredients, ...salad.ingredients]) {
      usedPerishable.add(line.ingredientId)
    }
    days.push({
      ...emptyDay(meta, busy),
      recipeId: chosen.id,
      saladId: salad.id,
    })
  }

  let plan: WeekPlan = { generatedAt: new Date().toISOString(), days }
  if (options.budgetLimited) {
    plan = fitBudget(plan, options)
  }
  plan = repairRotation(plan, options)
  if (options.budgetLimited) {
    for (let pass = 0; pass < 3; pass += 1) {
      plan = fitBudget(plan, options)
      plan = repairRotation(plan, options)
    }
    plan = fitBudget(plan, options)
    plan = repairRotation(plan, options)
    plan = fitBudget(plan, options)
  }
  plan = repairIronPairing(plan, options)
  if (options.ironFocus) plan = ensureLowerIronDays(plan, options)
  plan = repairIronPairing(plan, options)
  if (options.budgetLimited) plan = fitBudget(plan, options)
  plan = repairRotation(plan, options)
  if (options.ironFocus) plan = ensureLowerIronDays(plan, options)
  if (options.budgetLimited) plan = fitBudget(plan, options)
  if (options.ironFocus) plan = ensureLowerIronDays(plan, options)
  plan = repairIronPairing(plan, options)
  plan = assignLunchSoups(plan, options)
  return repairConsecutiveSalads(plan, options)
}

function assignLunchSoups(plan: WeekPlan, options: GenerateOptions): WeekPlan {
  const soups = soupRecipes.filter((recipe) => !hidden(recipe.id, options.ratings))
  if (soups.length === 0) return plan
  const leftoverIds = new Set(options.leftovers.map((item) => item.ingredientId))
  const ranked = soups
    .map((recipe) => ({
      recipe,
      score: leftoverScore(recipe, options.leftovers, 0) + (recipe.ingredients.some((line) => leftoverIds.has(line.ingredientId)) ? 8 : 0),
    }))
    .sort((a, b) => b.score - a.score)
  const lunchCount = ranked[0] && ranked[0].score > 0 ? 2 : 1
  const used = new Set<string>()
  let assigned = 0
  return {
    ...plan,
    days: plan.days.map((day, index) => {
      if (assigned >= lunchCount) return { ...day, lunchRecipeId: undefined }
      const soup = ranked.find((item) => !used.has(item.recipe.id))?.recipe
      if (!soup) return { ...day, lunchRecipeId: undefined }
      const prefer = soup.ingredients.some((line) => leftoverIds.has(line.ingredientId)) || index % 3 === 2
      if (!prefer && assigned === 0 && index < plan.days.length - 1) return { ...day, lunchRecipeId: undefined }
      used.add(soup.id)
      assigned += 1
      return { ...day, lunchRecipeId: soup.id }
    }),
  }
}

function repairConsecutiveSalads(plan: WeekPlan, options: GenerateOptions): WeekPlan {
  let current = plan
  for (let index = 1; index < current.days.length; index += 1) {
    if (current.days[index].saladId !== current.days[index - 1].saladId) continue
    const day = current.days[index]
    const main = getRecipe(day.recipeId)
    const next = pickSalad(
      main,
      options.ratings,
      options.leftovers,
      index,
      new Set(current.days.map((item) => item.saladId)),
      () => 0,
      Boolean(options.budgetLimited),
      Boolean(options.ironFocus),
      neighborSalads(current.days, index),
    )
    if (next.id === day.saladId) continue
    if (options.ironFocus && isHighIronMain(main) && !isIronFriendlySalad(next)) continue
    current = {
      ...current,
      days: current.days.map((item, itemIndex) =>
        itemIndex === index ? { ...item, saladId: next.id, saladSwaps: {} } : item,
      ),
    }
  }
  return current
}

function ensureLowerIronDays(plan: WeekPlan, options: GenerateOptions): WeekPlan {
  if (plan.days.filter((day) => isLowerIronMain(getRecipe(day.recipeId))).length >= 2) return plan
  let current = plan
  for (let index = 0; index < current.days.length && current.days.filter((day) => isLowerIronMain(getRecipe(day.recipeId))).length < 2; index += 1) {
    const day = current.days[index]
    if (isLowerIronMain(getRecipe(day.recipeId))) continue
    const previousProtein = index > 0 ? getRecipe(current.days[index - 1].recipeId).proteinCategory : null
    const nextProtein = index < current.days.length - 1 ? getRecipe(current.days[index + 1].recipeId).proteinCategory : null
    const used = new Set(current.days.map((item) => item.recipeId))
    const replacement = dinnerRecipes
      .filter((recipe) => isLowerIronMain(recipe) && !isSoupRecipe(recipe))
      .filter((recipe) => !hidden(recipe.id, options.ratings))
      .filter((recipe) => !used.has(recipe.id))
      .filter((recipe) => !day.busy || recipe.cookTimeMin <= 25)
      .filter((recipe) => !previousProtein || recipe.proteinCategory !== previousProtein || recipe.proteinCategory === 'mixed')
      .filter((recipe) => !nextProtein || recipe.proteinCategory !== nextProtein || recipe.proteinCategory === 'mixed')
      .filter((recipe) => !options.budgetLimited || recipe.budgetTier !== 'treat')
      .sort((a, b) => recipeCost(a) - recipeCost(b))[0]
    if (!replacement) continue
    const salad = pickSalad(replacement, options.ratings, options.leftovers, index, new Set(current.days.map((item) => item.saladId)), () => 0, options.budgetLimited, true, neighborSalads(current.days, index))
    current = {
      ...current,
      days: current.days.map((item, itemIndex) =>
        itemIndex === index ? { ...item, recipeId: replacement.id, saladId: salad.id, mainSwaps: {}, saladSwaps: {} } : item,
      ),
    }
  }
  return current
}

function repairRotation(plan: WeekPlan, options: GenerateOptions): WeekPlan {
  let current = plan
  for (let index = 1; index < current.days.length; index += 1) {
    const previous = getRecipe(current.days[index - 1].recipeId)
    const day = current.days[index]
    const recipe = getRecipe(day.recipeId)
    if (recipe.proteinCategory === 'mixed' || recipe.proteinCategory !== previous.proteinCategory) continue
    const used = new Set(current.days.map((item) => item.recipeId))
    const nextProtein = index < current.days.length - 1 ? getRecipe(current.days[index + 1].recipeId).proteinCategory : null
    const replacement = dinnerRecipes
      .filter((item) => !hidden(item.id, options.ratings))
      .filter((item) => !used.has(item.id))
      .filter((item) => !day.busy || item.cookTimeMin <= 25)
      .filter((item) => item.proteinCategory !== previous.proteinCategory || item.proteinCategory === 'mixed')
      .filter((item) => !nextProtein || item.proteinCategory !== nextProtein || item.proteinCategory === 'mixed')
      .filter((item) => !options.budgetLimited || item.budgetTier !== 'treat')
      .sort((a, b) => recipeCost(a) - recipeCost(b))[0]
    if (!replacement) continue
    const salad = pickSalad(replacement, options.ratings, options.leftovers, index, new Set(current.days.map((item) => item.saladId)), () => 0, options.budgetLimited, Boolean(options.ironFocus), neighborSalads(current.days, index))
    current = {
      ...current,
      days: current.days.map((item, itemIndex) =>
        itemIndex === index ? { ...item, recipeId: replacement.id, saladId: salad.id, mainSwaps: {}, saladSwaps: {} } : item,
      ),
    }
  }
  return current
}

function fitBudget(plan: WeekPlan, options: GenerateOptions): WeekPlan {
  let current = plan
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const total = shoppingTotal(buildShoppingList(current, options.leftovers))
    if (total <= options.budgetCap) return current
    const saladIndex = current.days
      .map((day, index) => ({ index, cost: recipeCost(getRecipe(day.saladId)) }))
      .sort((a, b) => b.cost - a.cost)[0]
    if (saladIndex && saladIndex.cost > 140) {
      const day = current.days[saladIndex.index]
      const main = getRecipe(day.recipeId)
      const cheaperSalad = rankSalads(main, saladRecipes, pairingContext(options.ratings, Boolean(options.ironFocus), neighborSalads(current.days, saladIndex.index)))
        .map((item) => item.salad)
        .filter((salad) => recipeCost(salad) < saladIndex.cost - 20)
        .filter((salad) => !options.ironFocus || !isHighIronMain(main) || isIronFriendlySalad(salad))
        .sort((a, b) => recipeCost(a) - recipeCost(b) || 0)[0]
      if (cheaperSalad) {
        current = {
          ...current,
          days: current.days.map((item, index) =>
            index === saladIndex.index ? { ...item, saladId: cheaperSalad.id, saladSwaps: {} } : item,
          ),
        }
        continue
      }
    }
    const used = new Set(current.days.map((item) => item.recipeId))
    let best: { index: number; recipeId: string; saladId: string; total: number } | null = null
    for (let index = 0; index < current.days.length; index += 1) {
      const day = current.days[index]
      const previousProtein = index > 0 ? getRecipe(current.days[index - 1].recipeId).proteinCategory : null
      const nextProtein = index < current.days.length - 1 ? getRecipe(current.days[index + 1].recipeId).proteinCategory : null
      const lowerIronDays = current.days.filter((item) => isLowerIronMain(getRecipe(item.recipeId))).length
      const candidates = dinnerRecipes
        .filter((recipe) => !hidden(recipe.id, options.ratings))
        .filter((recipe) => recipe.budgetTier !== 'treat')
        .filter((recipe) => !day.busy || recipe.cookTimeMin <= 25)
        .filter((recipe) => recipe.id !== day.recipeId && !used.has(recipe.id))
        .filter((recipe) => !previousProtein || recipe.proteinCategory !== previousProtein || recipe.proteinCategory === 'mixed')
        .filter((recipe) => !nextProtein || recipe.proteinCategory !== nextProtein || recipe.proteinCategory === 'mixed')
        .filter((recipe) => !options.ironFocus || lowerIronDays > 2 || !isLowerIronMain(getRecipe(day.recipeId)) || isLowerIronMain(recipe))
      for (const recipe of candidates) {
        const salad = pickSalad(recipe, options.ratings, options.leftovers, index, new Set(), () => 0, true, Boolean(options.ironFocus), neighborSalads(current.days, index))
        const days = current.days.map((item, itemIndex) =>
          itemIndex === index ? { ...item, recipeId: recipe.id, saladId: salad.id, mainSwaps: {}, saladSwaps: {} } : item,
        )
        const nextTotal = shoppingTotal(buildShoppingList({ ...current, days }, options.leftovers))
        if (nextTotal < total && (!best || nextTotal < best.total)) {
          best = { index, recipeId: recipe.id, saladId: salad.id, total: nextTotal }
        }
      }
    }
    if (!best) return current
    current = {
      ...current,
      days: current.days.map((item, index) =>
        index === best!.index ? { ...item, recipeId: best!.recipeId, saladId: best!.saladId, mainSwaps: {}, saladSwaps: {} } : item,
      ),
    }
  }
  return current
}

export type SwapOption = {
  recipe: Recipe
  salad: Recipe
  score: number
  reason: string
}

export function listSwapOptions(plan: WeekPlan, dayId: string, options: GenerateOptions, offset = 0, limit = 4): SwapOption[] {
  const index = plan.days.findIndex((day) => day.id === dayId)
  if (index < 0) return []
  const day = plan.days[index]
  const previousProtein = index > 0 ? getRecipe(plan.days[index - 1].recipeId).proteinCategory : null
  const nextProtein = index < plan.days.length - 1 ? getRecipe(plan.days[index + 1].recipeId).proteinCategory : null
  const used = new Set(plan.days.map((item) => item.recipeId))
  const candidates = dinnerRecipes
    .filter((recipe) => recipe.id !== day.recipeId)
    .filter((recipe) => !isSoupRecipe(recipe))
    .filter((recipe) => !hidden(recipe.id, options.ratings))
    .filter((recipe) => !day.busy || recipe.cookTimeMin <= 25)
    .filter((recipe) => !previousProtein || recipe.proteinCategory !== previousProtein || recipe.proteinCategory === 'mixed')
    .filter((recipe) => !nextProtein || recipe.proteinCategory !== nextProtein || recipe.proteinCategory === 'mixed')
  const ranked = (candidates.length > 0 ? candidates : dinnerRecipes.filter((recipe) => recipe.id !== day.recipeId && !isSoupRecipe(recipe)))
    .map((recipe) => {
      const salad = pickSalad(recipe, options.ratings, options.leftovers, index, new Set(plan.days.map((item) => item.saladId)), () => 0.2, options.budgetLimited, Boolean(options.ironFocus), neighborSalads(plan.days, index))
      const score =
        leftoverScore(recipe, options.leftovers, index) +
        ratingScore(recipe.id, options.ratings) +
        (used.has(recipe.id) ? -8 : 4) +
        (options.budgetLimited && recipe.budgetTier === 'treat' ? -6 : 0) +
        (options.ironFocus && isHighIronMain(recipe) ? 6 : 0)
      const reason = options.ironFocus && isHighIronMain(recipe)
        ? 'Акцент на железо, салат с витамином С'
        : leftoverScore(recipe, options.leftovers, index) > 0
          ? 'Использует остатки дома'
          : 'Подходит к соседним дням и рейтингам'
      return { recipe, salad, score, reason }
    })
    .sort((a, b) => b.score - a.score || a.recipe.title.localeCompare(b.recipe.title, 'ru'))
  if (ranked.length === 0) return []
  const start = offset % ranked.length
  const picked: SwapOption[] = []
  for (let i = 0; i < Math.min(limit, ranked.length); i += 1) {
    picked.push(ranked[(start + i) % ranked.length])
  }
  return picked
}

export function applySwapOption(plan: WeekPlan, dayId: string, recipeId: string, saladId: string): WeekPlan {
  if (isSoupRecipe(recipeId)) return plan
  return {
    ...plan,
    days: plan.days.map((item) =>
      item.id === dayId ? { ...item, recipeId, saladId, mainSwaps: {}, saladSwaps: {}, mainCooked: false, saladCooked: false } : item,
    ),
  }
}

export function swapDay(plan: WeekPlan, dayId: string, options: GenerateOptions): WeekPlan {
  const chosen = listSwapOptions(plan, dayId, options, 0, 1)[0]
  if (!chosen) return plan
  return applySwapOption(plan, dayId, chosen.recipe.id, chosen.salad.id)
}

export function assignRecipe(plan: WeekPlan, dayId: string, recipeId: string, ratings: Ratings, leftovers: Leftover[], ironFocus = false): WeekPlan {
  const recipe = getRecipe(recipeId)
  const index = plan.days.findIndex((day) => day.id === dayId)
  return {
    ...plan,
    days: plan.days.map((day, dayIndex) => {
      if (day.id !== dayId) return day
      if (recipe.type === 'salad') return recipe.id === day.saladId ? day : { ...day, saladId: recipe.id, saladSwaps: {} }
      if (isSoupRecipe(recipe)) {
        if (day.lunchRecipeId === recipe.id) return day
        // Earlier versions also stored soup edits in the dinner map.
        const dinner = getRecipe(day.recipeId)
        const mainSwaps = Object.fromEntries(Object.entries(day.mainSwaps)
          .filter(([id]) => dinner.ingredients.some(line => line.ingredientId === id)))
        return { ...day, lunchRecipeId: recipe.id, mainSwaps, lunchSwaps: undefined }
      }
      if (day.recipeId === recipe.id) return day
      const currentSalad = plannedRecipe(getRecipe(day.saladId), day.saladSwaps)
      const context = pairingContext(ratings, ironFocus, neighborSalads(plan.days, index < 0 ? dayIndex : index))
      const keepSalad = Boolean(day.saladId && !saladClashesWithMain(recipe, currentSalad, context))
      const salad = pickSalad(recipe, ratings, leftovers, dayIndex, new Set(plan.days.map((item) => item.saladId)), () => 0, false, ironFocus, neighborSalads(plan.days, dayIndex))
      const saladId = keepSalad ? day.saladId : salad.id
      return { ...day, recipeId: recipe.id, saladId, mainSwaps: {}, saladSwaps: saladId === day.saladId ? day.saladSwaps : {} }
    }),
  }
}

export function assignDaySalad(plan: WeekPlan, dayId: string, saladId: string): WeekPlan {
  return {
    ...plan,
    days: plan.days.map((day) => (day.id === dayId && day.saladId !== saladId ? { ...day, saladId, saladSwaps: {} } : day)),
  }
}

export function repairIronPairing(plan: WeekPlan, options: Pick<GenerateOptions, 'ratings' | 'leftovers' | 'ironFocus' | 'budgetLimited'>): WeekPlan {
  if (!options.ironFocus) return plan
  return {
    ...plan,
    days: plan.days.map((day, index) => {
      if (day.saladCooked || Object.keys(day.saladSwaps).length) return day
      const main = plannedRecipe(getRecipe(day.recipeId), day.mainSwaps)
      const salad = getRecipe(day.saladId)
      const needsFriendly = isHighIronMain(main) && !isIronFriendlySalad(salad)
      const wantsBryndza = isLowerIronMain(main) && !linesHaveCalcium(salad)
      if (!needsFriendly && !wantsBryndza) return day
      const next = pickSalad(main, options.ratings, options.leftovers, index, new Set(), () => 0, Boolean(options.budgetLimited), true, neighborSalads(plan.days, index))
      if (needsFriendly && !isIronFriendlySalad(next)) return day
      if (wantsBryndza && !linesHaveCalcium(next) && isIronFriendlySalad(salad)) return day
      return { ...day, saladId: next.id, saladSwaps: {} }
    }),
  }
}

export function lunchRecipeIdOf(day: DaySlot): string {
  return day.lunchRecipeId && day.lunchRecipeId !== day.recipeId ? day.lunchRecipeId : day.recipeId
}

export function dishesUsingLeftovers(leftovers: Leftover[]): Recipe[] {
  if (leftovers.length === 0) return []
  const ids = new Set(leftovers.map((item) => item.ingredientId))
  return [...dinnerRecipes, ...soupRecipes, ...saladRecipes]
    .map((recipe) => ({
      recipe,
      hits: recipe.ingredients.filter((line) => ids.has(line.ingredientId)).length,
    }))
    .filter((item) => item.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .map((item) => item.recipe)
}
