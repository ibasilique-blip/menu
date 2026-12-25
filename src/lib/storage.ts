import { buildLeftoverWeek, LEFTOVER_PANTRY, LEFTOVER_PRESET_VERSION } from '../data/leftoverWeek'
import type { BuyOverride, Leftover, PersonView, Ratings, WeekPlan } from '../data/types'
import { validateState } from './validation'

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
  return validateState(raw, defaultState)
}

export function hasSavedLocalState(): boolean {
  try {
    return Boolean(localStorage.getItem(KEY))
  } catch {
    return false
  }
}

export function loadState(): PersistedState {
  const raw = localStorage.getItem(KEY)
  return raw === null ? defaultState : importState(raw)
}

export function saveState(state: PersistedState) {
  localStorage.setItem(KEY, JSON.stringify(parsePersistedState(state)))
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

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024

export function importState(raw: string): PersistedState {
  if (raw.length > MAX_IMPORT_BYTES || new Blob([raw]).size > MAX_IMPORT_BYTES) {
    throw new Error('Сохранение слишком большое. Максимальный размер файла — 2 МБ.')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error('Неверный формат JSON. Выберите файл сохранения меню.')
  }
  return parsePersistedState(parsed)
}

export function leftoverPresetState(state: PersistedState): PersistedState {
  return applyLeftoverPreset(state)
}
