import { buildLeftoverWeek, LEFTOVER_PANTRY, LEFTOVER_PRESET_VERSION } from '../data/leftoverWeek'
import type { BuyOverride, Leftover, PersonView, Ratings, WeekPlan } from '../data/types'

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
  presetVersion: number
  buyOverrides: Record<string, BuyOverride>
  assembleCount: number
}

export const defaultState: PersistedState = {
  week: buildLeftoverWeek(),
  leftovers: LEFTOVER_PANTRY,
  checkedShopping: [],
  ratings: {},
  budgetCap: 5000,
  budgetLimited: true,
  personView: 'dmitriy',
  ironFocus: true,
  presetVersion: LEFTOVER_PRESET_VERSION,
  buyOverrides: {},
  assembleCount: 0,
}

function applyLeftoverPreset(state: PersistedState): PersistedState {
  return {
    ...state,
    week: buildLeftoverWeek(state.ratings, state.ironFocus),
    leftovers: LEFTOVER_PANTRY,
    checkedShopping: [],
    presetVersion: LEFTOVER_PRESET_VERSION,
  }
}

export function loadState(): PersistedState {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return defaultState
    const parsed = JSON.parse(raw) as Partial<PersistedState>
    const state: PersistedState = {
      ...defaultState,
      ...parsed,
      leftovers: parsed.leftovers ?? [],
      checkedShopping: parsed.checkedShopping ?? [],
      ratings: parsed.ratings ?? {},
      ironFocus: parsed.ironFocus ?? true,
      presetVersion: parsed.presetVersion ?? 1,
      buyOverrides: parsed.buyOverrides ?? {},
      assembleCount: parsed.assembleCount ?? 0,
    }
    if (state.presetVersion < LEFTOVER_PRESET_VERSION) return applyLeftoverPreset(state)
    return state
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
    presetVersion: parsed.presetVersion ?? LEFTOVER_PRESET_VERSION,
    buyOverrides: parsed.buyOverrides ?? {},
    assembleCount: parsed.assembleCount ?? 0,
  }
}

export function leftoverPresetState(state: PersistedState): PersistedState {
  return applyLeftoverPreset(state)
}
