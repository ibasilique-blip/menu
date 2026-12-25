import { getSupabaseClient, MENU_STATE_TABLE } from './supabaseClient'
import type { Transport } from './syncQueue'

export type SyncStatus = 'synced' | 'syncing' | 'offline' | 'pending' | 'conflict' | 'error'

export function cloudTransport(household: string): Transport {
  const db = getSupabaseClient()
  return {
    async read() {
      const { data, error } = await db.from(MENU_STATE_TABLE)
        .select('id,revision,state').eq('id', household).single()
      if (error || !data) throw new Error('Проверьте подключение и доступ к семейному меню.')
      return data
    },
    async write(operation) {
      const common = {
        p_household_id: household,
        p_expected_revision: operation.revision,
        p_operation_id: operation.id,
      }
      const { data, error } = operation.item
        ? await db.rpc('menu_check_item', {
            ...common, p_ingredient_id: operation.item.id, p_checked: operation.item.checked,
          })
        : await db.rpc('menu_save', { ...common, p_state: operation.target })
      if (error) throw new Error('Нет подтверждения от сервера. Проверьте сеть и доступ к меню.')
      return data
    },
  }
}

// The realtime stream is only an invalidation signal. Never apply an event's
// body directly: events can arrive out of order or during a pending RPC.
export function subscribeRemoteState(household: string, invalidate: () => void) {
  const db = getSupabaseClient()
  const channel = db.channel(`menu-${household}`)
    .on('postgres_changes', {
      event: 'UPDATE', schema: 'public', table: MENU_STATE_TABLE, filter: `id=eq.${household}`,
    }, invalidate).subscribe()
  return () => { void db.removeChannel(channel) }
}
