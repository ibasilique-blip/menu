import { getSupabaseClient } from './supabaseClient'
import { request } from './device'
import type { Transport } from './syncQueue'

export type SyncStatus = 'synced' | 'syncing' | 'offline' | 'pending' | 'conflict' | 'error'

export function cloudTransport(token: string): Transport {
  return {
    read: () => request(token, 'read'),
    write(op) {
      const common = { revision: op.revision, operation: op.id }
      return op.item
        ? request(token, 'check', { ...common, ingredient: op.item.id, checked: op.item.checked })
        : request(token, 'save', { ...common, state: op.target })
    },
  }
}

// A broadcast carries no data and confers no authority. Re-read the protected
// document on a signal, even if a previous broadcast was lost or out of order.
export function subscribeRemoteState(topic: string, invalidate: () => void) {
  const db = getSupabaseClient()
  const channel = db.channel('menu-' + topic)
    .on('broadcast', { event: 'refresh' }, invalidate).subscribe()
  return () => { void db.removeChannel(channel) }
}
