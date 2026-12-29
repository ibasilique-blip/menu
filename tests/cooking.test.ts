import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { parseQuantity } from '../src/lib/quantity'
import { parsePersistedState, defaultState } from '../src/lib/storage'
import { buildLeftoverWeek } from '../src/data/leftoverWeek'
import { getRecipe, recipes, isSoupRecipe } from '../src/data/salads'
import { preparationFor, recipeSelection, substitutions, substitutionsFor } from '../src/data/substitutions'
import { resolveLines } from '../src/lib/nutrition'
import { assignDaySalad, assignRecipe } from '../src/lib/generator'
import { buildShoppingList } from '../src/lib/shopping'
import { recipeDeduction, toggleDayCooked } from '../src/lib/cooked'

test('a historical squid-to-turkey swap cannot expose squid steps or its timer', () => {
  const dish = getRecipe('squid-wok')
  const swaps = { squid: { toId: 'turkey-fillet', amountRatio: 0.75 } }
  assert.ok(!substitutionsFor('squid', dish.id).some(option => option.toId === 'turkey-fillet'))
  assert.equal(preparationFor(dish, swaps), null)
  assert.deepEqual(resolveLines(dish, swaps), resolveLines(dish))
  const original = preparationFor(dish, {})
  assert.deepEqual(original?.steps, dish.steps)
  assert.ok(original?.steps.some(step => step.timerMin === 2))
})

test('every selectable replacement has matching instructions and amounts, including timers', () => {
  let variants = 0
  let feta = 0
  for (const recipe of recipes) {
    let available = 0
    for (const line of recipe.ingredients) {
      const from = line.ingredientId
      const choices = substitutionsFor(from, recipe.id)
      assert.equal(new Set(choices.map(c => c.toId)).size, choices.length)
      for (const option of choices) {
        const { toId, amountRatio } = option
        const swaps = { [from]: { toId, amountRatio } }
        const guide = preparationFor(recipe, swaps)
        assert.ok(guide?.steps.length && guide.cookTimeMin > 0, recipe.id)
        assert.ok(guide.steps.every(s => s.text && (s.timerMin === undefined || s.timerMin > 0)))
        assert.ok(!recipe.ingredients.some(l => l.ingredientId === toId))
        assert.notDeepEqual(guide.steps, recipe.steps, recipe.id)
        const deduction = recipeDeduction(recipe, swaps)
        assert.ok(Math.abs(deduction[toId] - line.amount * amountRatio) < 1e-6)
        assert.ok(!(from in deduction))
        const week = buildLeftoverWeek()
        const day = week.days[0]
        if (recipe.type === 'salad') {
          day.saladId = recipe.id
          day.saladSwaps = swaps
        } else if (isSoupRecipe(recipe)) {
          day.lunchRecipeId = recipe.id
          day.lunchSwaps = swaps
        } else {
          day.recipeId = recipe.id
          day.mainSwaps = swaps
        }
        const saved = parsePersistedState({ ...defaultState, week }).week!.days[0]
        assert.deepEqual(recipeSelection(recipe, saved).swaps, swaps)
        assert.ok(buildShoppingList(week, []).some(l => l.ingredientId === toId))
        if (from === 'bryndza' && toId === 'feta') {
          feta++
          assert.doesNotMatch(JSON.stringify(guide), /брынз/i)
          assert.match(guide.steps.map(s => s.text).join(' '), /фет/i)
          assert.equal(guide.cookTimeMin, recipe.cookTimeMin)
          assert.deepEqual(guide.steps.map(s => s.timerMin), recipe.steps.map(s => s.timerMin))
        }
        variants++
        available++
      }
      for (const rule of substitutions.filter(rule => rule.fromId === from)) {
        if (choices.some(c => c.toId === rule.toId)) continue
        const swaps = { [from]: { toId: rule.toId, amountRatio: rule.amountRatio } }
        assert.equal(preparationFor(recipe, swaps), null)
        assert.deepEqual(resolveLines(recipe, swaps), resolveLines(recipe))
      }
    }
    assert.ok(available, recipe.id)
  }
  assert.equal(feta, 5)
  assert.ok(variants >= 180)
})

test('input is for this cooking session, supports a decimal comma, and never infers zero', () => {
  assert.equal(parseQuantity(' 600 ', 1), 600)
  assert.equal(parseQuantity('300', 0.5), 600)
  assert.equal(parseQuantity('0,25', 0.5), 0.5)
  assert.equal(parseQuantity('.5', 1), 0.5)
  for (const raw of ['', '0', '1e3', '-1', '3,4,5', '1.0234', '500001', 'Infinity']) {
    assert.equal(parseQuantity(raw, 0.5), null)
  }
  assert.equal(recipeDeduction(getRecipe('turkey-mushrooms-mc'), { salt: { amount: 0.1 } }).salt, 0.1)
})

test('a separate lunch remains available after a valid dinner edit and changes independently', () => {
  const day = buildLeftoverWeek().days[2]
  day.mainSwaps = { hake: { toId: 'cod' } }
  day.lunchSwaps = { pollock: { toId: 'pike-perch' } }
  const lunch = recipeSelection(getRecipe(day.lunchRecipeId!), day)
  assert.match(lunch.preparation!.title, /судак/i)
  assert.equal(lunch.factor, 0.5)
  assert.match(recipeSelection(getRecipe(day.recipeId), day).preparation!.title, /треск/i)
})

test('an unreviewed combination or ratio is never partially applied', () => {
  const salad = getRecipe('salad-shopska')
  const swaps = { bryndza: { toId: 'feta' }, cucumber: { toId: 'daikon' } }
  assert.equal(preparationFor(salad, swaps), null)
  assert.deepEqual(resolveLines(salad, swaps), resolveLines(salad))
  assert.equal(preparationFor(salad, { bryndza: { toId: 'feta', amountRatio: 20 } }), null)
})

test('receipt, portions, instructions and reset use the same cheese', () => {
  const week = buildLeftoverWeek()
  const day = week.days[0]
  week.days = [day]
  const salad = getRecipe(day.saladId)
  day.saladSwaps = { bryndza: { toId: 'feta' } }
  assert.match(recipeSelection(salad, day).preparation!.title, /фет/i)
  const basket = buildShoppingList(week, [])
  assert.equal(basket.find(line => line.ingredientId === 'feta')?.needed, 70)
  assert.ok(!basket.some(line => line.ingredientId === 'bryndza'))
  day.saladSwaps = {}
  assert.deepEqual(recipeSelection(salad, day).preparation?.steps, salad.steps)
  assert.equal(buildShoppingList(week, []).find(line => line.ingredientId === 'bryndza')?.needed, 70)
})

test('preview, separate lunch and custom notes cannot silently replace ingredients', () => {
  const day = buildLeftoverWeek().days[2]
  day.saladSwaps = { bryndza: { toId: 'feta' } }
  const candidate = recipeSelection(getRecipe('salad-shopska'), day)
  assert.equal(candidate.field, undefined)
  assert.deepEqual(candidate.swaps, {})
  const soup = getRecipe(day.lunchRecipeId!)
  assert.equal(recipeSelection(soup, day).field, 'lunchSwaps')
  assert.deepEqual(recipeSelection(soup, day).swaps, {})
  day.mainSwaps = { pollock: { toId: 'cod' } }
  assert.equal(recipeSelection(soup, day).preparation, null)
  assert.equal(recipeSelection(getRecipe(day.recipeId), day).preparation, null)
  const note = { hake: { customNote: 'Проверить запасы' } }
  const main = getRecipe(day.recipeId)
  assert.equal(preparationFor(main, note), main)
  assert.deepEqual(recipeDeduction(main, note), recipeDeduction(main))
  assert.equal(resolveLines(main, note).find(line => line.originalId === 'hake')?.swapped, false)
})

test('reselecting a salad is a no-op, changing a dish clears only its stale swaps', () => {
  const week = buildLeftoverWeek()
  const day = week.days[2]
  day.saladSwaps = { bryndza: { toId: 'feta' } }
  day.mainSwaps = { pollock: { toId: 'cod' }, hake: { customNote: 'Проверить вес' } }
  assert.deepEqual(assignDaySalad(week, day.id, day.saladId), week)
  const soup = assignRecipe(week, day.id, 'turkey-ptitim-soup', {}, []).days[2]
  assert.deepEqual(soup.mainSwaps, { hake: { customNote: 'Проверить вес' } })
  assert.deepEqual(soup.saladSwaps, day.saladSwaps)
  const dinner = assignRecipe(week, day.id, 'beef-mushrooms', {}, [], true).days[2]
  assert.notEqual(dinner.saladId, day.saladId)
  assert.deepEqual(dinner.saladSwaps, {})
})

test('unresolved legacy swaps cannot deduct original ingredients but a prior deduction can be undone', () => {
  const week = buildLeftoverWeek()
  const day = week.days[0]
  day.recipeId = 'squid-wok'
  day.mainSwaps = { squid: { toId: 'turkey-fillet', amountRatio: 0.75 } }
  const stock = [{ ingredientId: 'squid', amount: 500, urgent: false }]
  assert.deepEqual(toggleDayCooked(week, stock, day.id, 'main'), { week, leftovers: stock })
  day.mainCooked = true
  day.mainDeduction = { 'turkey-fillet': 200 }
  const undone = toggleDayCooked(week, stock, day.id, 'main')
  assert.equal(undone.week.days[0].mainCooked, false)
  assert.equal(undone.leftovers.find(item => item.ingredientId === 'turkey-fillet')?.amount, 200)
})
