import { saladRecipes } from '../data/salads'
import type { Ratings, Recipe } from '../data/types'
import {
  isHighIronMain,
  isIronFriendlySalad,
  isLowerIronMain,
  linesHaveCalcium,
  linesHaveVitaminC,
  recipeIron,
} from './nutrition'

export type Salad = Recipe

export type SaladPairingContext = {
  ironFocus?: boolean
  ratings?: Ratings
  adjacentSaladIds?: string[]
}

export type SaladRecommendation = {
  salad: Recipe
  score: number
  reasons: string[]
  hasVitaminC: boolean
  hasCalcium: boolean
  ironFriendly: boolean
}

type ReasonHit = { text: string; weight: number }

type MainProfile = {
  ironRich: boolean
  lowIron: boolean
  asian: boolean
  seafood: boolean
  mediterranean: boolean
  rich: boolean
  light: boolean
  ids: Set<string>
}

type SaladProfile = {
  ids: Set<string>
  vitaminC: boolean
  calcium: boolean
  crisp: boolean
  asian: boolean
  mediterranean: boolean
  hearty: boolean
  crunch: boolean
  family: string
}

const VITAMIN_C_IDS = ['bell-pepper', 'broccoli', 'tomato', 'tomatoes-canned', 'tomato-paste', 'lime', 'apple', 'cauliflower', 'radish']
const CRISP_IDS = ['cucumber', 'tomato', 'bell-pepper', 'daikon', 'napa', 'apple', 'lime', 'dill', 'apple-vinegar', 'radish']
const PRIMARY_VEGS = ['spinach-fresh', 'spinach-frozen', 'beet', 'beet-cooked', 'broccoli', 'cucumber', 'tomato', 'daikon', 'bell-pepper', 'zucchini', 'cauliflower', 'napa', 'radish']

const SALAD_SIGNATURE: Record<string, string> = {
  'salad-tuna-beans': 'Тунец, фасоль и шпинат',
  'salad-cucumbers': 'Битые огурцы с кунжутом',
  'salad-coleslaw': 'Хрустящий коулслоу',
  'salad-spinach-beet': 'Свёкла, перец и брынза',
  'salad-spinach-fresh': 'Шпинат, томаты и авокадо',
  'salad-spinach-warm': 'Тёплый шпинат с брынзой',
  'salad-daikon-crunch': 'Дайкон, яблоко и укроп',
  'salad-beet-apple': 'Свёкла с яблоком и авокадо',
  'salad-shopska': 'Шопский: томаты и брынза',
  'salad-avocado-apple': 'Авокадо, огурец и брынза',
  'salad-napa': 'Пекинская капуста и огурец',
  'salad-vitamin': 'Тёртая свёкла и яблоко',
  'salad-iron-spinach': 'Перец, томаты и лайм',
  'salad-iron-warm': 'Тёплый шпинат без брынзы',
  'salad-beet-bryndza': 'Свёкла, брынза и яблоко',
  'salad-beet-horseradish': 'Свёкла с хреном и яблоком',
  'salad-apple-carrot-mustard': 'Яблоко, тёртая морковь и перец',
  'salad-warm-truffle': 'Тёплый шпинат с трюфельным маслом',
  'salad-radish-cucumber': 'Редис, огурец и укроп',
  'salad-chickpea-pepper': 'Нут, перец и лайм',
  'salad-corn-tomato': 'Кукуруза, томаты и огурец',
  'salad-shrimp-avocado': 'Креветки, авокадо и лайм',
  'salad-egg-spinach': 'Яйца, шпинат и семечки',
  'salad-napa-radish': 'Пекинская капуста и редис',
  'salad-broccoli-mozzarella': 'Брокколи и моцарелла',
  'salad-tuna-cucumber': 'Тунец, огурец и укроп',
  'salad-white-beans-dill': 'Белая фасоль и перец',
}

const SALAD_FAMILY: Record<string, string> = {
  'salad-cucumbers': 'asian-crunch',
  'salad-daikon-crunch': 'asian-crunch',
  'salad-napa': 'asian-crunch',
  'salad-shopska': 'tomato-fresh',
  'salad-spinach-fresh': 'tomato-fresh',
  'salad-iron-spinach': 'iron-spinach',
  'salad-spinach-beet': 'beet',
  'salad-beet-apple': 'beet',
  'salad-vitamin': 'beet',
  'salad-spinach-warm': 'warm-spinach',
  'salad-iron-warm': 'warm-spinach',
  'salad-avocado-apple': 'avocado',
  'salad-coleslaw': 'slaw',
  'salad-tuna-beans': 'tuna',
  'salad-beet-bryndza': 'beet',
  'salad-beet-horseradish': 'beet-iron',
  'salad-apple-carrot-mustard': 'apple-crunch',
  'salad-warm-truffle': 'warm-spinach',
  'salad-radish-cucumber': 'radish-crunch',
  'salad-chickpea-pepper': 'legume',
  'salad-corn-tomato': 'tomato-fresh',
  'salad-shrimp-avocado': 'avocado',
  'salad-egg-spinach': 'iron-spinach',
  'salad-napa-radish': 'asian-crunch',
  'salad-broccoli-mozzarella': 'cheese-veg',
  'salad-tuna-cucumber': 'tuna',
  'salad-white-beans-dill': 'legume',
}

function idsOf(recipe: Recipe): Set<string> {
  return new Set(recipe.ingredients.map((line) => line.ingredientId))
}

function hasAny(ids: Set<string>, pool: readonly string[]): boolean {
  return pool.some((id) => ids.has(id))
}

function hidden(recipeId: string, ratings?: Ratings): boolean {
  const rating = ratings?.[recipeId]
  return rating?.dmitriy === 'hide' || rating?.girlfriend === 'hide'
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)))
}

function profileMain(main: Recipe): MainProfile {
  const ids = idsOf(main)
  const title = main.title.toLowerCase()
  const asian =
    ids.has('soy') ||
    ids.has('sesame') ||
    ids.has('sesame-oil') ||
    ids.has('ginger') ||
    ids.has('soba') ||
    /терияки|стир-фрай|вок|азиат|соба/.test(title)
  const seafood = main.proteinCategory === 'fish' || main.proteinCategory === 'seafood'
  const mediterranean = seafood || ids.has('olives') || ids.has('oregano') || ids.has('thyme')
  const rich =
    /тушён|рагу|болоньез|плов|чили|тефтел|фрикадел|карри|суп/.test(title) ||
    ids.has('coconut-milk') ||
    ids.has('potato') ||
    ids.has('tomatoes-canned') ||
    ids.has('tomato-paste') ||
    (ids.has('buckwheat') && (main.proteinCategory === 'beef' || ids.has('turkey-thigh') || ids.has('turkey-mince')))
  const light = !rich && (ids.has('chicken-breast') || /на пару|медово-горчичн/.test(title))
  return {
    ironRich: isHighIronMain(main) || recipeIron(main) >= 18,
    lowIron: isLowerIronMain(main),
    asian,
    seafood,
    mediterranean,
    rich,
    light,
    ids,
  }
}

function saladFamily(salad: Recipe): string {
  return SALAD_FAMILY[salad.id] ?? salad.id
}

function profileSalad(salad: Recipe): SaladProfile {
  const ids = idsOf(salad)
  return {
    ids,
    vitaminC: linesHaveVitaminC(salad) || hasAny(ids, VITAMIN_C_IDS),
    calcium: linesHaveCalcium(salad),
    crisp: hasAny(ids, CRISP_IDS),
    asian: ids.has('soy') || ids.has('sesame') || ids.has('sesame-oil') || (ids.has('daikon') && (ids.has('cucumber') || ids.has('napa'))),
    mediterranean:
      ids.has('olive-oil') &&
      (ids.has('tomato') || ids.has('cucumber') || ids.has('avocado') || ids.has('dill') || ids.has('spinach-fresh') || ids.has('lime')),
    hearty: ids.has('avocado') || ids.has('spinach-frozen') || ids.has('bryndza') || ids.has('beet') || ids.has('tuna-can') || ids.has('white-beans'),
    crunch: ids.has('cucumber') || ids.has('daikon') || ids.has('napa') || ids.has('carrot-grated'),
    family: saladFamily(salad),
  }
}

function overlapPenalty(main: MainProfile, salad: SaladProfile): { penalty: number; contrast: boolean } {
  let overlap = 0
  for (const veg of PRIMARY_VEGS) {
    if (main.ids.has(veg) && salad.ids.has(veg)) overlap += 1
  }
  const spinachMain = main.ids.has('spinach-fresh') || main.ids.has('spinach-frozen')
  const spinachSalad = salad.ids.has('spinach-fresh') || salad.ids.has('spinach-frozen')
  if (spinachMain && spinachSalad) overlap += 1
  if (main.ids.has('daikon') && salad.ids.has('daikon')) overlap += 1
  if (main.ids.has('cucumber') && salad.ids.has('cucumber')) overlap += 1
  const penalty = Math.min(22, overlap * 7)
  return { penalty, contrast: overlap === 0 }
}

function ratingBoost(saladId: string, ratings?: Ratings): { delta: number; bothLove: boolean } {
  const rating = ratings?.[saladId]
  let delta = 0
  if (rating?.dmitriy === 'love') delta += 8
  if (rating?.girlfriend === 'love') delta += 8
  if (rating?.dmitriy === 'ok') delta += 2
  if (rating?.girlfriend === 'ok') delta += 2
  const bothLove = rating?.dmitriy === 'love' && rating?.girlfriend === 'love'
  if (bothLove) delta += 6
  return { delta, bothLove }
}

function pickReasons(hits: ReasonHit[], saladId: string): string[] {
  const unique: ReasonHit[] = []
  for (const hit of hits.sort((a, b) => b.weight - a.weight)) {
    if (unique.some((item) => item.text === hit.text)) continue
    unique.push(hit)
    if (unique.length === 1) break
  }
  const signature = SALAD_SIGNATURE[saladId]
  if (signature && unique[0]?.text !== signature) unique.push({ text: signature, weight: 50 })
  if (unique.length === 0) unique.push({ text: 'Сбалансированная пара к блюду', weight: 1 })
  return unique.slice(0, 2).map((item) => item.text)
}

function displayScore(raw: number): number {
  return clampScore(Math.round(38 + (raw - 18) * 0.58))
}

type ScoredSalad = SaladRecommendation & { raw: number }

function evaluateSalad(main: Recipe, salad: Recipe, context: SaladPairingContext = {}): ScoredSalad {
  const ironFocus = Boolean(context.ironFocus)
  const mainProfile = profileMain(main)
  const saladProfile = profileSalad(salad)
  const ironPriority = ironFocus || mainProfile.ironRich
  const hits: ReasonHit[] = []
  let raw = 46

  if (ironPriority && mainProfile.ironRich) {
    if (saladProfile.vitaminC) {
      raw += 18
      hits.push({ text: '+ Витамин С для усвоения железа', weight: 100 })
    } else {
      raw -= 14
    }
    if (isIronFriendlySalad(salad)) raw += 10
    if (!saladProfile.calcium) {
      raw += 8
      hits.push({ text: 'Без кальция — не мешает железу', weight: 92 })
    } else {
      raw -= 55
    }
  } else if (mainProfile.lowIron) {
    if (saladProfile.calcium) {
      raw += 12
      hits.push({ text: 'Брынза к лёгкому блюду', weight: 70 })
    }
    if (saladProfile.vitaminC) raw += 4
  } else if (saladProfile.calcium && ironFocus) {
    raw -= 8
  }

  if (mainProfile.rich && saladProfile.crisp) {
    raw += 14
    hits.push({ text: 'Свежая кислинка к сытному блюду', weight: 84 })
  }
  if (mainProfile.rich && saladProfile.crunch) {
    raw += 6
    hits.push({ text: 'Хруст к мягкому гарниру', weight: 78 })
  }
  if (mainProfile.rich && saladProfile.hearty && !saladProfile.crisp) raw -= 8

  if (mainProfile.seafood || mainProfile.mediterranean) {
    if (saladProfile.mediterranean) {
      raw += 14
      hits.push({
        text: mainProfile.seafood ? 'Хорошо сочетается с рыбой' : 'Средиземноморский профиль',
        weight: 80,
      })
    }
  }

  if (mainProfile.asian) {
    if (saladProfile.asian) {
      raw += 18
      hits.push({ text: 'В азиатском стиле', weight: 86 })
    } else if (saladProfile.crunch) {
      raw += 6
    }
    if (saladProfile.calcium) raw -= 24
  }

  if (mainProfile.light && saladProfile.hearty) {
    raw += 10
    hits.push({ text: 'Сытный салат к лёгкому блюду', weight: 72 })
  }

  const overlap = overlapPenalty(mainProfile, saladProfile)
  raw -= overlap.penalty
  if (overlap.contrast) {
    raw += 6
    hits.push({ text: 'Контраст к овощам основного блюда', weight: 60 })
  }

  if (main.compatibleSaladIds.includes(salad.id)) raw += 8

  const ratings = ratingBoost(salad.id, context.ratings)
  raw += ratings.delta
  if (ratings.bothLove) hits.push({ text: 'Нравится обоим', weight: 88 })

  if (context.adjacentSaladIds?.includes(salad.id)) raw -= 18

  if (ironPriority && mainProfile.ironRich && saladProfile.calcium) {
    raw = Math.min(raw, 22)
  }

  return {
    salad,
    raw,
    score: displayScore(raw),
    reasons: pickReasons(hits, saladRecipes.find(item => item.id === salad.id)?.title === salad.title ? salad.id : ''),
    hasVitaminC: saladProfile.vitaminC,
    hasCalcium: saladProfile.calcium,
    ironFriendly: isIronFriendlySalad(salad),
  }
}

function withoutRaw(item: ScoredSalad): SaladRecommendation {
  return {
    salad: item.salad,
    score: item.score,
    reasons: item.reasons,
    hasVitaminC: item.hasVitaminC,
    hasCalcium: item.hasCalcium,
    ironFriendly: item.ironFriendly,
  }
}

export function scoreSalad(main: Recipe, salad: Recipe, context: SaladPairingContext = {}): SaladRecommendation {
  return withoutRaw(evaluateSalad(main, salad, context))
}

export function rankSalads(main: Recipe, salads: Recipe[] = saladRecipes, context: SaladPairingContext = {}): SaladRecommendation[] {
  const open = salads.filter((salad) => salad.type === 'salad' && !hidden(salad.id, context.ratings))
  const pool = open.length > 0 ? open : salads.filter((salad) => salad.type === 'salad')
  return pool
    .map((salad) => evaluateSalad(main, salad, context))
    .sort((a, b) => b.raw - a.raw || a.salad.title.localeCompare(b.salad.title, 'ru'))
    .map(withoutRaw)
}

export function recommendSalads(
  main: Recipe,
  salads: Recipe[] = saladRecipes,
  context: SaladPairingContext = {},
  limit = 3,
): SaladRecommendation[] {
  const ranked = rankSalads(main, salads, context)
  const picked: SaladRecommendation[] = []
  const families = new Set<string>()

  for (const item of ranked) {
    const family = saladFamily(item.salad)
    if (families.has(family)) continue
    picked.push(item)
    families.add(family)
    if (picked.length === limit) return picked
  }

  for (const item of ranked) {
    if (picked.some((entry) => entry.salad.id === item.salad.id)) continue
    picked.push(item)
    if (picked.length === limit) break
  }

  return picked
}

export function saladClashesWithMain(main: Recipe, salad: Recipe, context: SaladPairingContext = {}): boolean {
  const ironFocus = Boolean(context.ironFocus)
  const ironRich = isHighIronMain(main) || recipeIron(main) >= 18
  if (ironRich && linesHaveCalcium(salad) && (ironFocus || ironRich)) return true
  const mainProfile = profileMain(main)
  if (mainProfile.asian && linesHaveCalcium(salad)) return true
  const scored = scoreSalad(main, salad, context)
  const best = recommendSalads(main, saladRecipes, context, 1)[0]
  if (!best) return scored.score < 40
  return scored.score < 40 || best.score - scored.score >= 22
}

export function bestSaladForMain(main: Recipe, context: SaladPairingContext = {}): SaladRecommendation | undefined {
  return recommendSalads(main, saladRecipes, context, 1)[0]
}

export function adjacentSaladIds(days: { id: string; saladId: string }[], dayId: string): string[] {
  const index = days.findIndex((day) => day.id === dayId)
  if (index < 0) return []
  const ids: string[] = []
  if (index > 0) ids.push(days[index - 1].saladId)
  if (index < days.length - 1) ids.push(days[index + 1].saladId)
  return ids
}
