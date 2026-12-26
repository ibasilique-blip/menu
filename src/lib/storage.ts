import { buildLeftoverWeek, LEFTOVER_PANTRY, LEFTOVER_PRESET_VERSION } from '../data/leftoverWeek'
import type { BuyOverride, Leftover, PersonView, Ratings, WeekPlan } from '../data/types'
import { validateState } from './validation'

export const STORAGE_KEY = 'menu-na-nedelyu-v1'
const KEY = STORAGE_KEY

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
    buyOverrides: {},
    presetVersion: LEFTOVER_PRESET_VERSION,
  }
}

export function parsePersistedState(raw: unknown): PersistedState {
  return validateState(raw, defaultState)
}

// Only for revision zero and explicit legacy previews. Keep the source for
// download when a warning is returned. Queue writes and backups stay strict.
export function parseLegacyState(raw: unknown) {
  const warnings: string[] = []
  const state = validateState(raw, defaultState, warnings)
  return { state, warnings }
}

export function loadState(): PersistedState {
  const raw = localStorage.getItem(KEY)
  return raw === null ? defaultState : importState(raw)
}

export function saveState(state: PersistedState) {
  localStorage.setItem(KEY, JSON.stringify(parsePersistedState(state)))
}

export function exportState(state: PersistedState): string {
  return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), ...state }, null, 2)
}

export function downloadRaw(raw: string, filename: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }))
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024

function readJson(raw: string): unknown {
  if (raw.length > MAX_IMPORT_BYTES || new Blob([raw]).size > MAX_IMPORT_BYTES) {
    throw new Error('Сохранение слишком большое. Максимальный размер файла — 2 МБ.')
  }
  try {
    return JSON.parse(raw)
  } catch {
    throw new Error('Неверный формат JSON. Выберите файл сохранения меню.')
  }
}

export function importState(raw: string): PersistedState {
  return parsePersistedState(readJson(raw))
}

export function previewImport(raw: string) {
  return parseLegacyState(readJson(raw))
}

export function leftoverPresetState(state: PersistedState): PersistedState {
  return applyLeftoverPreset(state)
}
