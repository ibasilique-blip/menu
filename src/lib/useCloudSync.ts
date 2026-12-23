import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import {
  fetchRemoteState,
  isNewerRemote,
  subscribeRemoteState,
  upsertRemoteState,
  type RemoteSnapshot,
  type SyncStatus,
} from './cloudSync'
import { getClientId, hasSavedLocalState, saveState, type PersistedState } from './storage'

const TEXT_SAVE_MS = 300
const POLL_MS = 20_000

type SavePace = 'fast' | 'debounced'

export function useCloudSync(
  state: PersistedState,
  setState: Dispatch<SetStateAction<PersistedState>>,
) {
  const [status, setStatus] = useState<SyncStatus>('syncing')
  const [clientId] = useState(() => getClientId())
  const stateRef = useRef(state)
  const hydratedRef = useRef(false)
  const skipNextPushRef = useRef(false)
  const dirtyRef = useRef(false)
  const paceRef = useRef<SavePace>('fast')
  const revisionRef = useRef(0)
  const lastAppliedAtRef = useRef<string | null>(null)
  const lastPushedRevisionRef = useRef(0)
  const saveTimerRef = useRef<number | null>(null)
  const inFlightRef = useRef(false)
  const queuedRef = useRef(false)
  const pushStateRef = useRef<(next: PersistedState) => Promise<void>>(async () => {})

  const markPace = useCallback((pace: SavePace) => {
    paceRef.current = pace
    dirtyRef.current = true
  }, [])

  const applyRemote = useCallback((snapshot: RemoteSnapshot, options?: { force?: boolean }) => {
    if (snapshot.empty) return false
    const ownEcho =
      snapshot.meta?.clientId === clientId &&
      (snapshot.meta?.revision ?? 0) <= lastPushedRevisionRef.current
    if (ownEcho && !options?.force) {
      lastAppliedAtRef.current = snapshot.updatedAt
      return false
    }
    if (!options?.force && !isNewerRemote(snapshot.updatedAt, lastAppliedAtRef.current)) return false
    if (dirtyRef.current && !options?.force) return false

    skipNextPushRef.current = true
    lastAppliedAtRef.current = snapshot.updatedAt
    if (snapshot.meta?.clientId === clientId) {
      revisionRef.current = Math.max(revisionRef.current, snapshot.meta.revision)
      lastPushedRevisionRef.current = Math.max(lastPushedRevisionRef.current, snapshot.meta.revision)
    }
    setState(snapshot.state)
    saveState(snapshot.state)
    dirtyRef.current = false
    return true
  }, [clientId, setState])

  const pushState = useCallback(async (next: PersistedState) => {
    if (inFlightRef.current) {
      queuedRef.current = true
      return
    }
    inFlightRef.current = true
    setStatus('syncing')
    const revision = revisionRef.current + 1
    revisionRef.current = revision
    try {
      const snapshot = await upsertRemoteState(next, revision)
      lastPushedRevisionRef.current = revision
      lastAppliedAtRef.current = snapshot.updatedAt
      dirtyRef.current = false
      setStatus('synced')
    } catch {
      revisionRef.current = Math.max(0, revision - 1)
      setStatus('offline')
    } finally {
      inFlightRef.current = false
      if (queuedRef.current) {
        queuedRef.current = false
        void pushStateRef.current(stateRef.current)
      }
    }
  }, [])

  const schedulePush = useCallback((pace: SavePace) => {
    if (!hydratedRef.current) return
    if (saveTimerRef.current != null) window.clearTimeout(saveTimerRef.current)
    const delay = pace === 'debounced' ? TEXT_SAVE_MS : 0
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null
      void pushState(stateRef.current)
    }, delay)
  }, [pushState])

  const pullRemote = useCallback(async (options?: { force?: boolean; silent?: boolean; seedIfEmpty?: boolean }) => {
    if (!options?.silent) setStatus('syncing')
    try {
      const snapshot = await fetchRemoteState()
      if (!snapshot || snapshot.empty) {
        if (options?.seedIfEmpty || hasSavedLocalState() || dirtyRef.current) {
          await pushState(stateRef.current)
        } else if (!options?.silent) {
          setStatus('synced')
        }
        return
      }
      applyRemote(snapshot, { force: options?.force })
      if (!dirtyRef.current) setStatus('synced')
    } catch {
      setStatus('offline')
    }
  }, [applyRemote, pushState])

  const refresh = useCallback(async () => {
    if (dirtyRef.current) await pushState(stateRef.current)
    await pullRemote({ force: !dirtyRef.current, silent: false, seedIfEmpty: true })
  }, [pullRemote, pushState])

  useEffect(() => {
    pushStateRef.current = pushState
  }, [pushState])

  useEffect(() => {
    stateRef.current = state
    saveState(state)
    if (skipNextPushRef.current) {
      skipNextPushRef.current = false
      return
    }
    if (!hydratedRef.current) return
    schedulePush(paceRef.current)
    paceRef.current = 'fast'
  }, [state, schedulePush])

  useEffect(() => {
    let cancelled = false
    let unsubscribe = () => {}

    async function hydrate() {
      setStatus('syncing')
      try {
        const snapshot = await fetchRemoteState()
        if (cancelled) return
        if (!snapshot || snapshot.empty) {
          hydratedRef.current = true
          await pushState(stateRef.current)
          return
        }
        applyRemote(snapshot, { force: true })
        hydratedRef.current = true
        setStatus('synced')
      } catch {
        if (cancelled) return
        hydratedRef.current = true
        setStatus('offline')
      }
    }

    void hydrate()

    try {
      unsubscribe = subscribeRemoteState((snapshot) => {
        if (!hydratedRef.current) return
        if (applyRemote(snapshot)) setStatus('synced')
      })
    } catch {
      unsubscribe = () => {}
    }

    const onFocus = () => {
      if (document.visibilityState === 'hidden') return
      void pullRemote({ silent: true })
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void pullRemote({ silent: true })
    }
    const onOnline = () => {
      void pullRemote({ silent: true, seedIfEmpty: true })
    }
    const onOffline = () => setStatus('offline')

    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)

    const pollId = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      void pullRemote({ silent: true })
    }, POLL_MS)

    return () => {
      cancelled = true
      unsubscribe()
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.clearInterval(pollId)
      if (saveTimerRef.current != null) window.clearTimeout(saveTimerRef.current)
    }
  }, [applyRemote, pullRemote, pushState])

  return { status, markPace, refresh }
}
