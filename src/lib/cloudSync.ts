import type { RealtimeChannel } from '@supabase/supabase-js'
import { getClientId, parsePersistedState, type PersistedState } from './storage'
import { getSupabaseClient, MENU_STATE_ROW_ID, MENU_STATE_TABLE } from './supabaseClient'

export type SyncStatus = 'synced' | 'syncing' | 'offline'

export type SyncMeta = {
  clientId: string
  revision: number
}

export type RemoteSnapshot = {
  state: PersistedState
  meta: SyncMeta | null
  updatedAt: string
  empty: boolean
}

type RemoteRow = {
  id: string
  state: unknown
  updated_at: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function isEmptyRemoteState(value: unknown): boolean {
  if (!isRecord(value)) return true
  const keys = Object.keys(value).filter((key) => key !== '_sync')
  return keys.length === 0
}

function readSyncMeta(value: unknown): SyncMeta | null {
  if (!isRecord(value) || !isRecord(value._sync)) return null
  const clientId = typeof value._sync.clientId === 'string' ? value._sync.clientId : ''
  const revision = typeof value._sync.revision === 'number' ? value._sync.revision : Number(value._sync.revision)
  if (!clientId || !Number.isFinite(revision)) return null
  return { clientId, revision }
}

export function serializeRemoteState(state: PersistedState, revision: number): Record<string, unknown> {
  return {
    ...state,
    _sync: {
      clientId: getClientId(),
      revision,
    },
  }
}

function toSnapshot(row: RemoteRow | null): RemoteSnapshot | null {
  if (!row) return null
  const empty = isEmptyRemoteState(row.state)
  return {
    state: empty ? parsePersistedState({}) : parsePersistedState(row.state),
    meta: readSyncMeta(row.state),
    updatedAt: row.updated_at,
    empty,
  }
}

export async function fetchRemoteState(): Promise<RemoteSnapshot | null> {
  const supabase = getSupabaseClient()
  const { data, error } = await supabase
    .from(MENU_STATE_TABLE)
    .select('id,state,updated_at')
    .eq('id', MENU_STATE_ROW_ID)
    .maybeSingle()

  if (error) throw error
  return toSnapshot((data as RemoteRow | null) ?? null)
}

export async function upsertRemoteState(state: PersistedState, revision: number): Promise<RemoteSnapshot> {
  const supabase = getSupabaseClient()
  const updatedAt = new Date().toISOString()
  const payload = {
    id: MENU_STATE_ROW_ID,
    state: serializeRemoteState(state, revision),
    updated_at: updatedAt,
  }
  const { data, error } = await supabase
    .from(MENU_STATE_TABLE)
    .upsert(payload)
    .select('id,state,updated_at')
    .maybeSingle()

  if (error) throw error
  const snapshot = toSnapshot((data as RemoteRow | null) ?? { id: MENU_STATE_ROW_ID, state: payload.state, updated_at: updatedAt })
  if (!snapshot) throw new Error('Не удалось сохранить состояние')
  return snapshot
}

export function subscribeRemoteState(onChange: (snapshot: RemoteSnapshot) => void): () => void {
  const supabase = getSupabaseClient()
  let channel: RealtimeChannel | null = supabase
    .channel('menu-app-state-default')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: MENU_STATE_TABLE,
        filter: `id=eq.${MENU_STATE_ROW_ID}`,
      },
      (payload) => {
        const row = (payload.new ?? null) as RemoteRow | null
        const snapshot = toSnapshot(row)
        if (snapshot) onChange(snapshot)
      },
    )
    .subscribe()

  return () => {
    if (!channel) return
    void supabase.removeChannel(channel)
    channel = null
  }
}

export function isNewerRemote(updatedAt: string, lastAppliedAt: string | null): boolean {
  if (!lastAppliedAt) return true
  return Date.parse(updatedAt) > Date.parse(lastAppliedAt)
}
