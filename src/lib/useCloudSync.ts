import { useEffect, useState, useSyncExternalStore } from 'react'
import { cloudTransport, subscribeRemoteState } from './cloudSync'
import { SyncQueue } from './syncQueue'

export function useCloudSync(key: string, household: string) {
  const [queue] = useState(() => new SyncQueue(key, localStorage, cloudTransport(household)))
  const sync = useSyncExternalStore(queue.listen, queue.get)

  useEffect(() => {
    queue.start()
    const refresh = () => { if (document.visibilityState !== 'hidden') void queue.refresh() }
    const timer = window.setInterval(refresh, 20_000)
    let unsubscribe: (() => void) | undefined
    try {
      unsubscribe = subscribeRemoteState(household, refresh)
    } catch {
      // Polling and explicit refresh continue without Realtime.
    }
    window.addEventListener('online', refresh)
    window.addEventListener('offline', queue.offline)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      queue.stop()
      unsubscribe?.()
      window.clearInterval(timer)
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', queue.offline)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [household, queue])

  return { ...sync, queue }
}
