import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { buildLeftoverWeek } from '../src/data/leftoverWeek'
import { getRecipe, recipes } from '../src/data/salads'
import { preparationFor, recipeSelection, substitutions, substitutionsFor } from '../src/data/substitutions'
import { resolveLines } from '../src/lib/nutrition'
import { assignDaySalad, assignRecipe } from '../src/lib/generator'
import { buildShoppingList } from '../src/lib/shopping'
import { recipeDeduction, toggleDayCooked } from '../src/lib/cooked'

test('a historical squid-to-turkey swap cannot expose squid steps or its timer', () => {
  const dish = getRecipe('squid-wok')
  const swaps = { squid: { toId: 'turkey-fillet', amountRatio: 0.75 } }
  assert.deepEqual(substitutionsFor('squid', dish.id), [])
  assert.equal(preparationFor(dish, swaps), null)
  assert.deepEqual(resolveLines(dish, swaps), resolveLines(dish))
  const original = preparationFor(dish, {})
  assert.deepEqual(original?.steps, dish.steps)
  assert.ok(original?.steps.some(step => step.timerMin === 2))
})

test('every selectable replacement has matching instructions and amounts, including timers', () => {
  let variants = 0
  for (const recipe of recipes) {
    for (const line of recipe.ingredients) {
      const from = line.ingredientId
      const choices = substitutionsFor(from, recipe.id)
      for (const rule of substitutions.filter(rule => rule.fromId === from)) {
        const swaps = { [from]: { toId: rule.toId, amountRatio: rule.amountRatio } }
        const guide = preparationFor(recipe, swaps)
        if (!choices.some(choice => choice.toId === rule.toId)) {
          assert.equal(guide, null)
          assert.deepEqual(resolveLines(recipe, swaps), resolveLines(recipe))
          continue
        }
        variants++
        assert.ok(guide?.steps.length)
        assert.doesNotMatch(JSON.stringify(guide), /брынз/i)
        assert.match(guide.steps.map(step => step.text).join(' '), /фет/i)
        assert.equal(guide.cookTimeMin, recipe.cookTimeMin)
        assert.deepEqual(guide.steps.map(step => step.timerMin), recipe.steps.map(step => step.timerMin))
        assert.equal(recipeDeduction(recipe, swaps).feta, line.amount)
      }
    }
  }
  assert.equal(variants, 5)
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
  assert.equal(recipeSelection(soup, day).field, undefined)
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
