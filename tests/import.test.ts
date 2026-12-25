import assert from 'node:assert/strict'
import test from 'node:test'
import { toggleDayCooked } from '../src/lib/cooked.ts'
import { generateWeek } from '../src/lib/generator.ts'
import {
  defaultState, exportState, importState, loadState, MAX_IMPORT_BYTES,
  parsePersistedState, saveState, STORAGE_KEY,
} from '../src/lib/storage.ts'

const sample = () => structuredClone(defaultState)
const copy = () => JSON.parse(exportState(sample()))

test('v1 export and an older preset preserve the actual plan, stock, marks and personal settings', () => {
  const state = sample()
  state.week = generateWeek({ ...state, busyDays: {}, seed: 2200 })
  state.leftovers = [
    { ingredientId: 'tomato', amount: 1, urgent: true },
    { ingredientId: 'custom:варенье', customName: 'Варенье', amount: 0.75, urgent: false, customUnit: 'уп', customCategory: 'Соусы и специи' },
  ]
  state.checkedShopping = ['daikon', 'potato']
  state.buyOverrides = { bryndza: { amount: 1, unit: 'уп' } }
  state.ratings = { 'squid-wok': { girlfriend: 'hide', dmitriy: 'ok' } }
  state.budgetCap = 4200
  state.assembleCount = 22
  const original = JSON.parse(JSON.stringify(state))
  assert.deepEqual(importState(exportState(state)), original)
  const legacy = { ...state, presetVersion: 2, checkedShopping: [' daikon ', 'potato', 'potato'] }
  assert.deepEqual(importState(exportState(legacy)), original)
  assert.deepEqual(parsePersistedState({ ...legacy, _sync: { clientId: 'legacy', revision: 8 } }), original)
  assert.equal(legacy.presetVersion, 2)
})

test('migration only fills missing optional fields, the user may have no active week', () => {
  const old = { week: null, leftovers: [], ratings: {}, personView: 'batch' }
  const result = parsePersistedState(old)
  assert.equal(result.week, null)
  assert.deepEqual(result.leftovers, [])
  assert.deepEqual(result.checkedShopping, [])
  assert.equal(result.personView, 'batch')
  assert.deepEqual(result.buyOverrides, {})
})

test('cooked deductions and historical swap IDs survive validation without enabling cooking', () => {
  const plan = sample()
  const cooked = toggleDayCooked(plan.week!, plan.leftovers, 'tue-22', 'main')
  const day = cooked.week.days[2]
  day.mainSwaps = { pollock: { toId: 'cod', amountRatio: 1 } } // legacy soup swap
  const other = cooked.week.days[1]
  other.recipeId = 'squid-wok'
  other.mainSwaps = { squid: { toId: 'turkey-fillet', amountRatio: 0.75 } }
  const restored = importState(exportState({ ...plan, ...cooked }))
  assert.deepEqual(restored.week!.days[0].mainDeduction, cooked.week.days[0].mainDeduction)
  assert.deepEqual(restored.week!.days[1].mainSwaps, other.mainSwaps)
  assert.deepEqual(restored.week!.days[2].mainSwaps, day.mainSwaps)
  assert.deepEqual(restored.leftovers, cooked.leftovers)
})

test('invalid files, oversized input, unsupported versions and untrusted metadata fail closed', () => {
  for (const raw of ['[', 'null', '[]', '{}', 'true', '{"week":{},"leftovers":[]}']) {
    assert.throws(() => importState(raw))
  }
  assert.throws(() => importState('я'.repeat(MAX_IMPORT_BYTES / 2 + 1)), /2 МБ/)
  for (const patch of [
    { version: 2 }, { version: '1' }, { presetVersion: 999 }, { exportedAt: '31-99-2020' },
    { _sync: { revision: '1', clientId: 'untrusted' } }, { hiddenFields: {} },
    { buyOverrides: JSON.parse('{"__proto__":{"amount":1,"unit":"г"}}') },
    { ratings: JSON.parse('{"constructor":{}}') },
  ]) assert.throws(() => importState(JSON.stringify({ ...copy(), ...patch })))
})

test('missing recipes and invalid links fail identically in cloud and file validation', () => {
  const original = copy()
  const [first, second] = original.week.days
  const unknown = { ...first, recipeId: 'unknown-recipe' }
  const broken = { ...original, week: { ...original.week, days: [unknown, ...original.week.days.slice(1)] } }
  assert.throws(() => importState(JSON.stringify(broken)), /День 1.*неизвестный рецепт.*unknown-recipe/)
  assert.throws(() => parsePersistedState(broken), /unknown-recipe/)
  assert.throws(() => parsePersistedState({ ...original, week: { ...original.week, days: [] } }), /семь/)
  for (const change of [
    { id: second.id }, { id: 'bad-day' }, { recipeId: 'ukha-pollock' }, { recipeId: first.saladId },
    { lunchRecipeId: first.saladId }, { lunchRecipeId: 'broken' }, { saladId: first.recipeId },
    { cookLabel: [] }, { busy: 'false' }, { mainSwaps: [] }, { saladSwaps: { squid: { customNote: 'x' } } },
    { mainSwaps: { 'tuna-can': { toId: 'invalid-ingredient' } } },
    { mainSwaps: { 'tuna-can': { toId: 'apple' } } },
    { mainSwaps: { 'tuna-can': { toId: 'chicken-breast', amountRatio: -1 } } },
    { saladCooked: 'true' }, { mainDeduction: { tomato: 2 } }, { mainCooked: true, mainDeduction: { tomato: -1 } },
  ]) {
    const state = copy()
    Object.assign(state.week.days[0], change)
    assert.throws(() => parsePersistedState(state), Error, JSON.stringify(change))
  }
})

test('invalid quantities, unknown products, units, settings and ratings never reach state', () => {
  const item = defaultState.leftovers[0]
  for (const patch of [
    { leftovers: [item, item] }, { leftovers: [{ ...item, ingredientId: 'not-a-product' }] },
    { leftovers: [{ ...item, amount: -1 }] }, { leftovers: [{ ...item, amount: Infinity }] },
    { leftovers: [{ ...item, customUnit: 'шт' }] }, { leftovers: [{ ...item, ingredientId: 'custom:новый' }] },
    { checkedShopping: [null] }, { checkedShopping: ['unknown'] }, { checkedShopping: 'egg' },
    { buyOverrides: { egg: { amount: 1, unit: 'литры' } } }, { buyOverrides: { egg: { amount: '2', unit: 'шт' } } },
    { ratings: { 'squid-wok': { dmitriy: 'bad' } } }, { ratings: { 'broken-recipe': {} } },
    { budgetCap: 0 }, { budgetCap: '5000' }, { budgetLimited: 1 }, { personView: 'invalid' },
    { ironFocus: null }, { assembleCount: -1.2 },
  ]) assert.throws(() => parsePersistedState({ ...sample(), ...patch }), Error, JSON.stringify(patch))
})

test('corrupt local cache remains intact and an invalid save cannot overwrite a good copy', () => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  let stored = '{"week":{}}'
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem(key: string) { assert.equal(key, STORAGE_KEY); return stored },
      setItem(key: string, value: string) { assert.equal(key, STORAGE_KEY); stored = value },
    },
  })
  try {
    assert.throws(loadState)
    assert.equal(stored, '{"week":{}}')
    saveState(sample())
    const good = stored
    assert.throws(() => saveState({ ...sample(), assembleCount: -1 }))
    assert.equal(stored, good)
    assert.equal(loadState().week!.days.length, 7)
  } finally {
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})
