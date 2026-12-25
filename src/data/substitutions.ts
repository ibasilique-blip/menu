import type { DaySlot, Recipe, Substitution, Swap } from './types'

const fishIds = ['hake', 'pollock', 'redfish', 'cod', 'tilapia', 'pink-salmon', 'chum', 'pike-perch']

function fishSwaps(): Substitution[] {
  const rules: Substitution[] = []
  for (const fromId of fishIds) {
    for (const toId of fishIds) {
      if (fromId === toId) continue
      rules.push({
        fromId,
        toId,
        amountRatio: 1,
        note: 'Та же масса рыбы. Время жарки подстройте по толщине куска.',
        stepNote: 'Рыба готова, когда мякоть легко расслаивается вилкой.',
      })
    }
  }
  return rules
}

function pair(fromId: string, toId: string, amountRatio: number, note?: string, stepNote?: string, timeDeltaMin?: number): Substitution[] {
  return [
    { fromId, toId, amountRatio, note, stepNote, timeDeltaMin },
    { fromId: toId, toId: fromId, amountRatio: Number((1 / amountRatio).toFixed(2)), note, stepNote, timeDeltaMin: timeDeltaMin ? -timeDeltaMin : undefined },
  ]
}

// Legacy catalogue used to recognise saved swaps. A pair alone never enables cooking.
export const substitutions: Substitution[] = [
  ...fishSwaps(),
  ...pair('chicken-breast', 'turkey-fillet', 1, 'Готовится так же: время и способ можно не менять.'),
  ...pair('turkey-fillet', 'turkey-thigh', 1.1, 'Бедро сочнее, время тушения можно оставить прежним.'),
  ...pair('turkey-mince', 'chicken-breast', 1, 'Филе нарежьте мелким кубиком вместо фарша.', 'Обжаривайте кубики, а не формуйте тефтели.'),
  ...pair('beef-lean', 'beef-mince', 1, 'Фарш готовится быстрее полосок.', undefined, -8),
  ...pair('beef-mince', 'turkey-mince', 1, 'Фарш индейки суше: не пересушивайте на сковороде.'),
  { fromId: 'squid', toId: 'shrimp', amountRatio: 0.9, note: 'Креветки готовятся так же коротко.', stepNote: 'Снимите с огня, как только креветки порозовеют.', timeDeltaMin: 0 },
  { fromId: 'shrimp', toId: 'squid', amountRatio: 1.1, note: 'Кальмар держите на огне не дольше 2–3 минут.' },
  { fromId: 'squid', toId: 'turkey-fillet', amountRatio: 0.75, note: 'Индейку готовьте до полной готовности, дольше кальмара.', timeDeltaMin: 6 },
  { fromId: 'shrimp', toId: 'turkey-fillet', amountRatio: 0.8, note: 'Индейку нарежьте полосками и доведите до готовности.', timeDeltaMin: 6 },
  { fromId: 'mussels', toId: 'shrimp', amountRatio: 0.8, note: 'Креветки прогрейте до розового цвета.' },
  { fromId: 'mussels', toId: 'squid', amountRatio: 0.85, note: 'Кальмар готовьте коротко.' },
  { fromId: 'tuna-can', toId: 'chicken-breast', amountRatio: 1.1, note: 'Готовую курицу разберите вилкой.', stepNote: 'Курицу заранее отварите или обжарьте.', timeDeltaMin: 12 },
  ...pair('lentils', 'red-lentils', 1, 'Красная чечевица разваривается быстрее обычной.', undefined, -5),
  ...pair('sesame', 'pumpkin-seeds', 1, 'Тыквенные семечки можно посыпать так же, как кунжут.'),
  ...pair('bulgur', 'buckwheat', 1, 'Гречку отварите до мягкости.'),
  ...pair('bulgur', 'rice-basmati', 1, 'Рис басмати варите в кастрюле.'),
  ...pair('bulgur', 'couscous', 1, 'Кускус только залейте кипятком.', undefined, -8),
  ...pair('rice-basmati', 'buckwheat', 1),
  ...pair('rice-basmati', 'couscous', 0.95),
  ...pair('pasta', 'soba', 1, 'Собу варите меньше времени, чем пшеничную пасту.', undefined, -3),
  ...pair('pasta', 'rice-basmati', 0.9),
  ...pair('potato', 'buckwheat', 0.4, 'Сухой крупы нужно меньше, чем сырого картофеля.'),
  ...pair('potato', 'rice-basmati', 0.4),
  ...pair('zucchini', 'broccoli', 1, 'Брокколи готовьте до мягкости соцветий.'),
  ...pair('zucchini', 'cauliflower', 1),
  ...pair('zucchini', 'green-beans', 0.9),
  ...pair('broccoli', 'cauliflower', 1),
  ...pair('broccoli', 'green-beans', 0.9),
  ...pair('bell-pepper', 'zucchini', 1),
  ...pair('tomato', 'tomatoes-canned', 1.1, 'Консервированные томаты дают больше соуса.'),
  ...pair('spinach-fresh', 'spinach-frozen', 1.3, 'Мороженый шпинат сначала прогрейте на сковороде и слейте воду.', 'Прогрейте шпинат на сковороде, слейте лишнюю жидкость и только потом добавляйте в блюдо.', 4),
  ...pair('bryndza', 'feta', 1, 'Нежирная фета крошится так же, как брынза.'),
  { fromId: 'soy', toId: 'apple-vinegar', amountRatio: 0.4, note: 'Вместо соевого соуса: яблочный уксус, щепотка соли и капля мёда.', stepNote: 'Смешайте яблочный уксус, щепотку соли и немного мёда. Соевый вкус будет мягче.' },
  { fromId: 'lime', toId: 'apple-vinegar', amountRatio: 0.35, note: 'Яблочный уксус заменяет кислоту лайма. Начинайте с малого количества.' },
  { fromId: 'lime', toId: 'balsamic', amountRatio: 0.3, note: 'Бальзамик даёт кислоту и лёгкую сладость.' },
  { fromId: 'honey', toId: 'apple-vinegar', amountRatio: 0.4, note: 'Если мёда нет, смягчите соус яблочным уксусом и щепоткой соли.' },
  { fromId: 'coconut-milk', toId: 'tomatoes-canned', amountRatio: 1, note: 'Томатный соус вместо кокосового молока. Карри и куркуму оставьте.' },
  { fromId: 'white-beans', toId: 'chickpeas', amountRatio: 1 },
  { fromId: 'chickpeas', toId: 'white-beans', amountRatio: 1 },
  { fromId: 'red-beans', toId: 'chickpeas', amountRatio: 1 },
  { fromId: 'chickpeas', toId: 'red-beans', amountRatio: 1 },
  { fromId: 'white-beans', toId: 'red-beans', amountRatio: 1 },
  { fromId: 'red-beans', toId: 'white-beans', amountRatio: 1 },
  { fromId: 'cucumber', toId: 'daikon', amountRatio: 1, note: 'Дайкон даёт ту же хрусткость.' },
  { fromId: 'daikon', toId: 'cucumber', amountRatio: 1 },
  { fromId: 'napa', toId: 'spinach-fresh', amountRatio: 0.6, note: 'Шпинат мягче капусты, его нужно меньше.' },
  { fromId: 'hake', toId: 'pollock', amountRatio: 1, note: 'Минтай чуть суше хека, не передерживайте на огне.' },
]

// Only exact, reviewed recipe variants are selectable. Keep the full preparation
// here, including any timer, instead of adjusting a total or rewriting prose.
type Preparation = Pick<Recipe, 'title' | 'steps' | 'cookTimeMin' | 'note'>
type Variant = Substitution & { preparation: Preparation }

const feta = (preparation: Preparation): Variant => ({
  fromId: 'bryndza', toId: 'feta', amountRatio: 1, preparation,
})

const variants = new Map<string, Variant>([
  ['salad-spinach-beet', feta({
    title: 'Шпинат со свёклой, сладким перцем и фетой',
    note: 'Нужна заранее отваренная свёкла.',
    cookTimeMin: 10,
    steps: [
      { text: 'Отваренную свёклу натрите крупно или нарежьте кубиком.' },
      { text: 'Перец нарежьте соломкой, фету раскрошите. Смешайте со шпинатом, заправьте маслом и бальзамиком.' },
    ],
  })],
  ['salad-spinach-warm', feta({
    title: 'Тёплый салат с мороженым шпинатом, сладким перцем, помидорами и фетой',
    cookTimeMin: 12,
    steps: [
      { text: 'На сковороде прогрейте масло с чесноком, выложите мороженый шпинат и прогрейте, пока не уйдёт лишняя влага.', timerMin: 6 },
      { text: 'Добавьте нарезанный перец и помидоры, прогрейте ещё пару минут. Снимите с огня и посыпьте фетой.', timerMin: 3 },
    ],
  })],
  ['salad-shopska', feta({
    title: 'Шопский салат с фетой',
    note: 'Помидоры, огурцы, сладкий перец, фета и укроп.',
    cookTimeMin: 10,
    steps: [
      { text: 'Нарежьте помидоры, огурцы и перец крупным кубиком.' },
      { text: 'Заправьте оливковым маслом, посолите, посыпьте укропом и раскрошенной фетой.' },
    ],
  })],
  ['salad-avocado-apple', feta({
    title: 'Свежий салат с авокадо, огурцом, яблоком и фетой',
    cookTimeMin: 8,
    steps: [
      { text: 'Нарежьте авокадо, огурец и яблоко. Смешайте со шпинатом.' },
      { text: 'Заправьте маслом и лаймом, посолите и добавьте фету.' },
    ],
  })],
  ['salad-beet-bryndza', feta({
    title: 'Свёкла с фетой, яблоком, укропом и зернистой горчицей',
    cookTimeMin: 10,
    steps: [
      { text: 'Варёную свёклу и яблоко нарежьте кубиком.' },
      { text: 'Смешайте зернистую горчицу, яблочный уксус и оливковое масло. Заправьте салат, посолите, добавьте укроп и фету.' },
    ],
  })],
])

export function substitutionsFor(ingredientId: string, recipeId: string): Substitution[] {
  const variant = variants.get(recipeId)
  return variant?.fromId === ingredientId ? [variant] : []
}

// No ingredient change: undefined. Unreviewed change or combination: null.
// Never partially apply a set of swaps whose combined steps have not been reviewed.
export function reviewedVariant(recipe: Recipe, swaps: Record<string, Swap>): Variant | null | undefined {
  let selected: Variant | undefined
  for (const [fromId, swap] of Object.entries(swaps)) {
    if (!swap.toId) continue
    const variant = variants.get(recipe.id)
    if (selected || !variant || variant.fromId !== fromId || variant.toId !== swap.toId ||
        (swap.amountRatio !== undefined && swap.amountRatio !== variant.amountRatio) ||
        !recipe.ingredients.some((line) => line.ingredientId === fromId)) return null
    selected = variant
  }
  return selected
}

export function preparationFor(recipe: Recipe, swaps: Record<string, Swap>): Preparation | null {
  const variant = reviewedVariant(recipe, swaps)
  return variant === null ? null : variant?.preparation ?? recipe
}

// A salad preview or a separate soup must never read/write another dish's swaps.
// Older clients could save a soup swap under dinner. Lock both until reviewed.
export function recipeSelection(recipe: Recipe, day?: DaySlot) {
  const field = day?.recipeId === recipe.id ? 'mainSwaps' : day?.saladId === recipe.id ? 'saladSwaps' : undefined
  const swaps = field && day ? day[field] : {}
  const ambiguousLunch = day?.lunchRecipeId === recipe.id && !field && Object.values(day.mainSwaps).some((s) => s.toId)
  return {
    field,
    swaps,
    preparation: ambiguousLunch ? null : preparationFor(recipe, swaps),
  } as const
}
