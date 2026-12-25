import { compareMenus, type Difference } from './menuDiff'
import { findIngredient } from '../data/ingredients'
import { getRecipe } from '../data/salads'
import type { BuyOverride, Ratings } from '../data/types'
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

export function reconcile(base: Menu, local: Menu, remote: Menu, choice?: Choice) {
  const conflicts: Conflict[] = []
  function take<T>(name: string, b: T, l: T, r: T, describe: (value: T) => string = String): T {
    if (same(b, l) || same(l, r)) return r
    if (same(b, r)) return l
    conflicts.push({ label: name, local: describe(l), remote: describe(r) })
    return choice === 'local' ? l : r
  }

  // Absolute membership (never toggle on replay). Independent SKUs commute.
  const [old, mine, theirs] = [base, local, remote].map(x => new Set(x.checkedShopping))
  const checkedShopping = [...new Set([...theirs, ...mine])].filter(id =>
    old.has(id) === mine.has(id) ? theirs.has(id) : mine.has(id))

  const buyOverrides: Menu['buyOverrides'] = {}
  for (const id of allKeys(base.buyOverrides, local.buyOverrides, remote.buyOverrides)) {
    const item = take(findIngredient(id)?.name ?? id,
      base.buyOverrides[id], local.buyOverrides[id], remote.buyOverrides[id], quantity)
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

  // A cooked flag, its deduction snapshot and the stock deduction form a unit.
  const plan = (m: Menu) => ({ week: m.week, leftovers: m.leftovers, assembleCount: m.assembleCount })
  const oldPlan = plan(base), minePlan = plan(local), otherPlan = plan(remote)
  const divergent = !same(oldPlan, minePlan) && !same(oldPlan, otherPlan) && !same(minePlan, otherPlan)
  if (divergent) conflicts.push(...compareMenus(local, remote, true))
  const group = (divergent ? choice === 'local' : !same(oldPlan, minePlan)) ? minePlan : otherPlan
  const state: Menu = {
    ...remote, ...group, checkedShopping, buyOverrides, ratings,
    budgetCap: take('Бюджет', base.budgetCap, local.budgetCap, remote.budgetCap, n => `${n} ₽`),
    budgetLimited: take('Лимит', base.budgetLimited, local.budgetLimited, remote.budgetLimited),
    personView: take('Порции', base.personView, local.personView, remote.personView,
      v => ({ batch: 'Всё блюдо', dmitriy: 'Дмитрий', girlfriend: 'Девушка' })[v]),
    ironFocus: take('Железо', base.ironFocus, local.ironFocus, remote.ironFocus),
  }
  return { state, conflicts }
}
