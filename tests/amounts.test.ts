import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { buildLeftoverWeek } from '../src/data/leftoverWeek'
import { getRecipe } from '../src/data/salads'
import { recipeSelection } from '../src/data/substitutions'
import { recipeDeduction, toggleDayCooked } from '../src/lib/cooked'
import { ironForAmount, macrosForAmount, priceForAmount, recipeCost, recipeIron, recipeMacros, resolveLines } from '../src/lib/nutrition'
import { buildShoppingList, purchasesToReview } from '../src/lib/shopping'
import { defaultState, exportState, importState, parsePersistedState } from '../src/lib/storage'

const dinner = getRecipe('turkey-mushrooms-mc')
const soup = getRecipe('ukha-pollock')

function editedWeek() {
  const week = buildLeftoverWeek()
  const day = week.days[0]
  day.recipeId = dinner.id
  day.lunchRecipeId = soup.id
  day.saladId = 'salad-spinach-beet'
  day.mainSwaps = {
    'turkey-thigh': { toId: 'chicken-thigh', amountRatio: 1 },
    potato: { toId: 'buckwheat', amountRatio: 0.4, amount: 240, customNote: 'Сухой вес' },
    mushrooms: { toId: 'zucchini', amountRatio: 1 },
  }
  day.lunchSwaps = { pollock: { amount: 440, customNote: 'Без костей' } }
  day.saladSwaps = { bryndza: { toId: 'feta', amountRatio: 1, amount: 60 } }
  return week
}

test('a quantity without a replacement changes nutrition, cost and stock but keeps the product', () => {
  const changes = { mushrooms: { amount: 300, customNote: 'Один лоток' } }
  const line = resolveLines(dinner, changes).find(item => item.originalId === 'mushrooms')!
  assert.equal(line.ingredientId, 'mushrooms')
  assert.equal(line.amount, 300)
  assert.equal(line.swapped, false)
  assert.equal(line.customNote, 'Один лоток')
  assert.equal(recipeDeduction(dinner, changes).mushrooms, 300)

  // Exactly 100 g less than the catalogue recipe.
  const diff = macrosForAmount('mushrooms', 100)
  for (const key of ['kcal', 'p', 'f', 'c'] as const) {
    assert.ok(Math.abs(recipeMacros(dinner)[key] - recipeMacros(dinner, changes)[key] - diff[key]) < 1e-8)
  }
  assert.ok(Math.abs(recipeIron(dinner) - recipeIron(dinner, changes) - ironForAmount('mushrooms', 100)) < 1e-8)
  assert.ok(Math.abs(recipeCost(dinner) - recipeCost(dinner, changes) - priceForAmount('mushrooms', 100)) < 1e-8)
  assert.equal(recipeDeduction(dinner).mushrooms, 400)
})

test('a chosen amount is absolute in the replacement unit and supersedes the ratio', () => {
  const potato = { toId: 'buckwheat', amountRatio: 0.4 }
  assert.equal(recipeDeduction(dinner, { potato }).buckwheat, 280)
  assert.equal(recipeDeduction(dinner, { potato: { ...potato, amount: 240 } }).buckwheat, 240)
  const meat = { toId: 'turkey-fillet', amountRatio: 0.91, amount: 720 }
  assert.equal(recipeDeduction(dinner, { 'turkey-thigh': meat })['turkey-fillet'], 720)
  assert.equal(recipeDeduction(dinner).potato, 700)
})

test('all three sets of edits survive a seven-day export and stay with their own dish', () => {
  const week = editedWeek()
  const restored = importState(exportState({ ...defaultState, week })).week!
  assert.equal(restored.days.length, 7)
  const day = restored.days[0]
  for (const field of ['mainSwaps', 'lunchSwaps', 'saladSwaps'] as const) {
    assert.deepEqual(day[field], week.days[0][field])
  }
  const main = recipeSelection(dinner, day)
  const lunch = recipeSelection(soup, day)
  assert.equal(main.field, 'mainSwaps')
  assert.equal(lunch.field, 'lunchSwaps')
  assert.ok(main.preparation?.steps.length)
  assert.ok(lunch.preparation?.steps.length)
  assert.deepEqual(lunch.swaps, day.lunchSwaps)
  const grain = resolveLines(dinner, main.swaps).find(line => line.originalId === 'potato')!
  assert.equal(grain.ingredientId, 'buckwheat')
  assert.equal(grain.amount, 240)
  assert.equal(grain.customNote, 'Сухой вес')
  assert.equal(recipeDeduction(soup, lunch.swaps).potato, 360)
  assert.equal(recipeDeduction(soup, lunch.swaps).pollock, 440)
})

test('invalid quantities are rejected even alongside an otherwise valid note or substitution', () => {
  for (const amount of [0, -1, '2', NaN, Infinity, null, true]) {
    const week = editedWeek()
    const day = week.days[0]
    for (const [field, ingredient] of [['mainSwaps', 'potato'], ['lunchSwaps', 'pollock'], ['saladSwaps', 'bryndza']] as const) {
      const changes = day[field]!
      const invalid = { ...day, [field]: { ...changes, [ingredient]: { ...changes[ingredient], amount } } }
      const state = { ...defaultState, week: { ...week, days: [invalid, ...week.days.slice(1)] } }
      assert.throws(() => parsePersistedState(state), Error, field + ' ' + String(amount))
    }
  }
})

test('split meals halve each main once, keep the whole salad and undo only actual deductions', () => {
  const week = editedWeek()
  const day = week.days[0]
  week.days = [day]
  const amounts = { 'chicken-thigh': 410, buckwheat: 120, zucchini: 200, potato: 180, pollock: 220 }
  const stock = Object.keys(amounts).concat('turkey-thigh', 'feta').map(ingredientId => ({
    ingredientId, amount: ingredientId === 'pollock' ? 80 : 500, urgent: false,
  }))
  const cart = buildShoppingList(week, stock)
  for (const [id, amount] of Object.entries({ ...amounts, feta: 60 })) {
    assert.equal(cart.find(line => line.ingredientId === id)?.needed, amount, id)
  }
  assert.equal(cart.find(line => line.ingredientId === 'pollock')?.toBuy, 140)
  assert.ok(!cart.some(line => ['turkey-thigh', 'mushrooms', 'bryndza'].includes(line.ingredientId)))

  const cooked = toggleDayCooked(week, stock, day.id, 'main')
  const used = cooked.week.days[0].mainDeduction!
  for (const [id, amount] of Object.entries({ ...amounts, pollock: 80 })) assert.equal(used[id], amount, id)
  assert.equal(cooked.leftovers.find(item => item.ingredientId === 'turkey-thigh')?.amount, 500)
  assert.equal(cooked.leftovers.find(item => item.ingredientId === 'feta')?.amount, 500)
  const undo = toggleDayCooked(cooked.week, cooked.leftovers, day.id, 'main')
  assert.equal(undo.leftovers.length, stock.length)
  for (const item of stock) assert.deepEqual(undo.leftovers.find(row => row.ingredientId === item.ingredientId), item)
  assert.deepEqual(buildShoppingList(undo.week, undo.leftovers), cart)
})

test('only increased shopping demand not covered by an existing purchase needs review', () => {
  const week = editedWeek()
  week.days = week.days.slice(0, 1)
  const before = buildShoppingList(week, [])
  week.days[0].mainSwaps.potato.amount = 360
  const after = buildShoppingList(week, [])
  const checked = ['buckwheat', 'potato', 'tomato']
  assert.deepEqual(purchasesToReview(before, after, checked, {}).map(l => l.ingredientId), ['buckwheat'])
  assert.deepEqual(purchasesToReview(after, before, checked, {}), [])
  assert.deepEqual(purchasesToReview(before, after, checked, { buckwheat: { amount: 200, unit: 'г' } }), [])
  assert.equal(purchasesToReview(before, after, [], { buckwheat: { amount: 120, unit: 'г' } })[0].toBuy, 180)
})

test('each supported meat, vegetable and side combination has a coherent cooking guide', () => {
  for (const meat of ['chicken-thigh', 'turkey-fillet', 'chicken-breast']) {
    for (const veg of ['zucchini', 'bell-pepper']) {
      for (const grain of ['buckwheat', 'rice-basmati']) {
        const day = buildLeftoverWeek().days[0]
        day.recipeId = dinner.id
        day.mainSwaps = { 'turkey-thigh': { toId: meat }, mushrooms: { toId: veg }, potato: { toId: grain } }
        const guide = recipeSelection(dinner, day).preparation!
        const text = guide.title + ' ' + guide.steps.map(s => s.text).join(' ')
        assert.doesNotMatch(text, /шампиньон|картофел/i)
        assert.match(text, grain === 'buckwheat' ? /греч/ : /рис/)
        assert.match(text, veg === 'zucchini' ? /кабач/ : /перец/)
        assert.match(text, /74 °C/)
        assert.equal(guide.steps.reduce((n, s) => n + (s.timerMin ?? 0), 0), guide.cookTimeMin)
      }
    }
  }
})
