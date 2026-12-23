import { buildLeftoverWeek, LEFTOVER_PANTRY, LEFTOVER_PRESET_VERSION } from '../data/leftoverWeek'
import type { BuyOverride, Leftover, PersonView, Ratings, WeekPlan } from '../data/types'
import { normalizeCheckedShopping } from './shopping'

export const STORAGE_KEY = 'menu-na-nedelyu-v1'
const KEY = STORAGE_KEY
const CLIENT_ID_KEY = 'menu-na-nedelyu-client-id'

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

export function parsePersistedState(raw: unknown): PersistedState {
  const parsed = (raw && typeof raw === 'object' ? raw : {}) as Partial<PersistedState>
  const state: PersistedState = {
    week: parsed.week === undefined ? defaultState.week : parsed.week,
    leftovers: Array.isArray(parsed.leftovers) ? parsed.leftovers : [],
    checkedShopping: normalizeCheckedShopping(parsed.checkedShopping),
    ratings: parsed.ratings && typeof parsed.ratings === 'object' ? parsed.ratings : {},
    budgetCap: typeof parsed.budgetCap === 'number' ? parsed.budgetCap : defaultState.budgetCap,
    budgetLimited: parsed.budgetLimited ?? defaultState.budgetLimited,
    personView: parsed.personView ?? defaultState.personView,
    ironFocus: parsed.ironFocus ?? true,
    presetVersion: parsed.presetVersion ?? 1,
    buyOverrides: parsed.buyOverrides && typeof parsed.buyOverrides === 'object' ? parsed.buyOverrides : {},
    assembleCount: parsed.assembleCount ?? 0,
  }
  if (state.presetVersion < LEFTOVER_PRESET_VERSION) return applyLeftoverPreset(state)
  return state
}

export function hasSavedLocalState(): boolean {
  try {
    return Boolean(localStorage.getItem(KEY))
  } catch {
    return false
  }
}

export function loadState(): PersistedState {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return defaultState
    return parsePersistedState(JSON.parse(raw))
  } catch {
    return defaultState
  }
}

export function saveState(state: PersistedState) {
  localStorage.setItem(KEY, JSON.stringify({
    ...state,
    checkedShopping: normalizeCheckedShopping(state.checkedShopping),
  }))
}

export function getClientId(): string {
  try {
    const existing = localStorage.getItem(CLIENT_ID_KEY)
    if (existing) return existing
    const next = crypto.randomUUID()
    localStorage.setItem(CLIENT_ID_KEY, next)
    return next
  } catch {
    return `local-${Date.now()}`
  }
}

export function exportState(state: PersistedState): string {
  return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), ...state }, null, 2)
}

export function importState(raw: string): PersistedState {
  const parsed = JSON.parse(raw) as Partial<PersistedState>
  if (!parsed || typeof parsed !== 'object') throw new Error('Файл не похож на сохранение меню')
  return parsePersistedState({
    ...parsed,
    presetVersion: parsed.presetVersion ?? LEFTOVER_PRESET_VERSION,
  })
}

export function leftoverPresetState(state: PersistedState): PersistedState {
  return applyLeftoverPreset(state)
}
