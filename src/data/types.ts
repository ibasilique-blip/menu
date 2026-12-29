export type IngredientCategory =
  | 'Овощи и зелень'
  | 'Мясо и птица'
  | 'Рыба и морепродукты'
  | 'Крупы и паста'
  | 'Консервы и бобовые'
  | 'Сыр и молочное'
  | 'Соусы и специи'

export type Unit = 'г' | 'мл' | 'шт' | 'ч. л.' | 'ст. л.' | 'зубч.' | 'уп'

export type Macros = {
  kcal: number
  p: number
  f: number
  c: number
}

export type Ingredient = {
  id: string
  name: string
  category: IngredientCategory
  macrosPer100g: Macros
  ironMgPer100g: number
  hasVitaminC?: boolean
  isCalciumBlocker?: boolean
  /** ₽ за 100 г/мл, либо ₽ за 1 шт */
  approxPricePerUnit: number
  shelfLifeDays: number
  standardPackGrams: number
  unit: Unit
  /** граммы в 1 шт / зубчике / ложке */
  gramsPerPiece?: number
  gramsPerTeaspoon?: number
  gramsPerTablespoon?: number
  perishable?: boolean
}

export type ProteinCategory = 'poultry' | 'fish' | 'seafood' | 'beef' | 'mixed'
export type Cookware = 'pan' | 'pot' | 'multicooker'
export type BudgetTier = 'budget' | 'medium' | 'treat'
export type RecipeType = 'main' | 'salad'
export type IngredientRole = 'protein' | 'carb' | 'veg' | 'sauce' | 'other'

export type RecipeIngredient = {
  ingredientId: string
  amount: number
  role: IngredientRole
  note?: string
}

export type RecipeStep = {
  text: string
  timerMin?: number
}

export type Recipe = {
  id: string
  title: string
  type: RecipeType
  proteinCategory: ProteinCategory
  cookware: Cookware[]
  cookTimeMin: number
  budgetTier: BudgetTier
  shelfLifeDays: number
  ingredients: RecipeIngredient[]
  steps: RecipeStep[]
  compatibleSaladIds: string[]
  note?: string
  /** Суп: только слот обеда, никогда не ужин */
  isSoup?: boolean
}

export type Substitution = {
  fromId: string
  toId: string
  amountRatio: number
  note?: string
  stepNote?: string
  timeDeltaMin?: number
}

export type PersonView = 'dmitriy' | 'girlfriend' | 'batch'
export type RatingValue = 'love' | 'ok' | 'hide'
export type RatingPerson = 'dmitriy' | 'girlfriend'

export type Swap = {
  /** Quantity for a full batch, in the selected ingredient's own unit. */
  amount?: number
  toId?: string
  customNote?: string
  amountRatio?: number
}

export type DeductionSnapshot = Record<string, number>

export type DaySlot = {
  id: string
  cookLabel: string
  lunchLabel: string
  recipeId: string
  /** Если задан и отличается от ужина — отдельное блюдо на обед, сюда можно ставить суп */
  lunchRecipeId?: string
  saladId: string
  busy: boolean
  mainSwaps: Record<string, Swap>
  saladSwaps: Record<string, Swap>
  /** Only for a separate lunch. Older plans omit it. */
  lunchSwaps?: Record<string, Swap>
  mainCooked?: boolean
  saladCooked?: boolean
  mainDeduction?: DeductionSnapshot
  saladDeduction?: DeductionSnapshot
}

export type WeekPlan = {
  generatedAt: string
  days: DaySlot[]
}

export type Leftover = {
  ingredientId: string
  amount: number
  urgent: boolean
  customName?: string
  customUnit?: Unit
  customCategory?: IngredientCategory
}

export type BuyOverride = {
  amount: number
  unit: Unit
}

export type Ratings = Record<string, Partial<Record<RatingPerson, RatingValue>>>

export const CATEGORIES: IngredientCategory[] = [
  'Овощи и зелень',
  'Мясо и птица',
  'Рыба и морепродукты',
  'Крупы и паста',
  'Консервы и бобовые',
  'Сыр и молочное',
  'Соусы и специи',
]

export const DAY_META = [
  { id: 'sun', cookLabel: 'Ужин Вс', lunchLabel: 'Обед Пн' },
  { id: 'mon', cookLabel: 'Ужин Пн', lunchLabel: 'Обед Вт' },
  { id: 'tue', cookLabel: 'Ужин Вт', lunchLabel: 'Обед Ср' },
  { id: 'wed', cookLabel: 'Ужин Ср', lunchLabel: 'Обед Чт' },
  { id: 'thu', cookLabel: 'Ужин Чт', lunchLabel: 'Обед Пт' },
  { id: 'fri', cookLabel: 'Ужин Пт', lunchLabel: 'Обед Сб' },
  { id: 'sat', cookLabel: 'Ужин Сб', lunchLabel: 'Обед Вс' },
] as const
