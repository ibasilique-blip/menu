import { compareMenus, type Difference } from './menuDiff'
import { findIngredient } from '../data/ingredients'
import { getRecipe } from '../data/salads'
import type { BuyOverride, Ratings } from '../data/types'
import { buildShoppingList } from './shopping'
import type { PersistedState as Menu } from './storage'

// Postgres jsonb does not preserve the insertion order of object keys.
export function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(key =>
    Object.hasOwn(b, key) && same(Reflect.get(a, key), Reflect.get(b, key)))
}

export type Choice = 'local' | 'remote'
export type Conflict = Difference

function allKeys(...items: object[]) {
  return new Set(items.flatMap(item => Object.keys(item)))
}

function quantity(item?: BuyOverride) {
  return item ? `${item.amount} ${item.unit}` : 'По рецепту'
}

function sameWeek(a: Menu, b: Menu) {
  return a.assembleCount === b.assembleCount && a.week?.generatedAt === b.week?.generatedAt
}

function samePurchase(a: Menu, b: Menu, id: string) {
  return a.checkedShopping.includes(id) === b.checkedShopping.includes(id)
    && same(a.buyOverrides[id], b.buyOverrides[id])
}

function demand(menu: Menu) {
  const lines = menu.week ? buildShoppingList(menu.week, menu.leftovers) : []
  return new Map(lines.map(line => [line.ingredientId, line.toBuy]))
}

// A rebuild starts a new shopping list. Within one week only the items whose
// required purchases changed (e.g. after a dish swap) depend on the plan.
function planPurchaseChanges(local: Menu, remote: Menu) {
  const ids = new Set([...local.checkedShopping, ...remote.checkedShopping,
    ...allKeys(local.buyOverrides, remote.buyOverrides)])
  for (const id of ids) if (samePurchase(local, remote, id)) ids.delete(id)
  if (!ids.size || !sameWeek(local, remote)) return ids
  const mine = demand(local), theirs = demand(remote)
  return new Set([...ids].filter(id => mine.get(id) !== theirs.get(id)))
}

export function reconcile(base: Menu, local: Menu, remote: Menu, choice?: Choice) {
  const conflicts: Conflict[] = []
  function take<T>(name: string, b: T, l: T, r: T, describe: (value: T) => string = String): T {
    if (same(b, l) || same(l, r)) return r
    if (same(b, r)) return l
    conflicts.push({ label: name, local: describe(l), remote: describe(r) })
    return choice === 'local' ? l : r
  }

  // A cooked flag, its deduction snapshot and the stock deduction form a unit.
  const plan = (m: Menu) => ({ week: m.week, leftovers: m.leftovers, assembleCount: m.assembleCount })
  const oldPlan = plan(base), minePlan = plan(local), otherPlan = plan(remote)
  const mineChanged = !same(oldPlan, minePlan), theirsChanged = !same(oldPlan, otherPlan)
  const plansDiffer = !same(minePlan, otherPlan)
  const bound = plansDiffer ? planPurchaseChanges(local, remote) : new Set<string>()
  // Only a concurrent edit needs review. A previously acknowledged purchase
  // that a rebuild cleared must not block that rebuild.
  const shoppingConflict = [...bound].some(id =>
    (mineChanged && !samePurchase(base, remote, id)) || (theirsChanged && !samePurchase(base, local, id)))
  const planConflict = shoppingConflict || (plansDiffer && mineChanged && theirsChanged)
  if (planConflict) {
    conflicts.push(...compareMenus(local, remote, true))
    // Localized timestamps can hide two rebuilds within the same second.
    if (!conflicts.length && local.week && remote.week && !sameWeek(local, remote)) {
      conflicts.push({ label: 'Создано', local: local.week.generatedAt, remote: remote.week.generatedAt })
    }
  }
  const useLocal = planConflict ? choice === 'local' : mineChanged
  const group = useLocal ? minePlan : otherPlan

  // If both devices are on the same new week, their common list started empty.
  const reset = sameWeek(local, remote) && !sameWeek(base, local)
  const old = new Set(reset ? [] : base.checkedShopping)
  const mine = new Set(local.checkedShopping), theirs = new Set(remote.checkedShopping)
  const checks = planConflict && useLocal ? [...mine, ...theirs] : [...theirs, ...mine]
  const checkedShopping = [...new Set(checks)].filter(id => {
    if (!bound.has(id)) return old.has(id) === mine.has(id) ? theirs.has(id) : mine.has(id)
    if (planConflict && mine.has(id) !== theirs.has(id)) {
      conflicts.push({ label: 'Покупки · ' + (findIngredient(id)?.name ?? id),
        local: mine.has(id) ? 'Куплено' : '—', remote: theirs.has(id) ? 'Куплено' : '—' })
    }
    return useLocal ? mine.has(id) : theirs.has(id)
  })

  const buyOverrides: Menu['buyOverrides'] = {}
  for (const id of allKeys(local.buyOverrides, remote.buyOverrides)) {
    const name = findIngredient(id)?.name ?? id
    const l = local.buyOverrides[id], r = remote.buyOverrides[id]
    if (planConflict && bound.has(id) && !same(l, r)) {
      conflicts.push({ label: 'Фасовка · ' + name, local: quantity(l), remote: quantity(r) })
    }
    const item = bound.has(id) ? (useLocal ? l : r)
      : take(name, reset ? undefined : base.buyOverrides[id], l, r, quantity)
    if (item) buyOverrides[id] = item
  }

  const ratings: Ratings = {}
  for (const id of allKeys(base.ratings, local.ratings, remote.ratings)) {
    for (const person of ['dmitriy', 'girlfriend'] as const) {
      const rating = take(`${getRecipe(id).title} • ${person === 'dmitriy' ? 'Дмитрий' : 'Девушка'}`,
        base.ratings[id]?.[person], local.ratings[id]?.[person], remote.ratings[id]?.[person],
        value => value ? ({ love: 'Любимое', ok: 'Ок', hide: 'Скрыто' })[value] : 'Без оценки')
      if (rating) (ratings[id] ??= {})[person] = rating
    }
  }

  const state: Menu = {
    ...remote, ...group, checkedShopping, buyOverrides, ratings,
    budgetCap: take('Бюджет', base.budgetCap, local.budgetCap, remote.budgetCap, n => `${n} ₽`),
    budgetLimited: take('Лимит', base.budgetLimited, local.budgetLimited, remote.budgetLimited),
    personView: take('Порции', base.personView, local.personView, remote.personView,
      v => ({ batch: 'Всё блюдо', dmitriy: 'Дмитрий', girlfriend: 'Девушка' })[v]),
    ironFocus: take('Железо', base.ironFocus, local.ironFocus, remote.ironFocus),
  }
  return { state, conflicts, shoppingConflict }
}
