import type { Leftover, PersonView, Ratings, WeekPlan } from '../data/types'

const KEY = 'menu-na-nedelyu-v1'

export type PersistedState = {
  week: WeekPlan | null
  leftovers: Leftover[]
  checkedShopping: string[]
  ratings: Ratings
  budgetCap: number
  budgetLimited: boolean
  personView: PersonView
  ironFocus: boolean
}

export const defaultState: PersistedState = {
  week: null,
  leftovers: [],
  checkedShopping: [],
  ratings: {},
  budgetCap: 5000,
  budgetLimited: true,
  personView: 'dmitriy',
  ironFocus: true,
}

export function loadState(): PersistedState {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return defaultState
    const parsed = JSON.parse(raw) as Partial<PersistedState>
    return {
      ...defaultState,
      ...parsed,
      leftovers: parsed.leftovers ?? [],
      checkedShopping: parsed.checkedShopping ?? [],
      ratings: parsed.ratings ?? {},
      ironFocus: parsed.ironFocus ?? true,
    }
  } catch {
    return defaultState
  }
}

export function saveState(state: PersistedState) {
  localStorage.setItem(KEY, JSON.stringify(state))
}

export function exportState(state: PersistedState): string {
  return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), ...state }, null, 2)
}

export function importState(raw: string): PersistedState {
  const parsed = JSON.parse(raw) as Partial<PersistedState>
  if (!parsed || typeof parsed !== 'object') throw new Error('Файл не похож на сохранение меню')
  return {
    ...defaultState,
    ...parsed,
    leftovers: parsed.leftovers ?? [],
    checkedShopping: parsed.checkedShopping ?? [],
    ratings: parsed.ratings ?? {},
    ironFocus: parsed.ironFocus ?? true,
  }
}
