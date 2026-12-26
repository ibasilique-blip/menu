import { compareMenus, type Difference } from './menuDiff'
import { same } from './reconcile'
import { buildShoppingList, remainingShoppingLines } from './shopping'
import { previewImport, STORAGE_KEY, type PersistedState } from './storage'
import type { SyncQueue } from './syncQueue'

type Disk = Pick<Storage, 'getItem' | 'setItem'>
export type LegacyReview = {
  key: string
  fingerprint: string
  raw: string
  shared: PersistedState
  warnings: string[]
  error?: string
  changes: Difference[]
  additions: { ingredientId: string; name: string }[]
}

const marker = (key: string) => key + ':reviewed-v1'

// Never re-import the old browser key. A new snapshot made by an older tab
// has a different fingerprint, so it can be reviewed separately.
export async function inspectLegacy(queue: SyncQueue, disk: Disk, options: { includeUnreadable?: boolean } = {}): Promise<LegacyReview | null> {
  if (queue.get().status !== 'synced') return null
  try {
    const raw = disk.getItem(STORAGE_KEY)
    if (raw === null) return null
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw))
    const fingerprint = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('')
    const { state: shared, status } = queue.get()
    if (status !== 'synced' || disk.getItem(STORAGE_KEY) !== raw || disk.getItem(marker(queue.key)) === fingerprint) return null
    const source = { key: queue.key, fingerprint, raw, shared }
    let preview
    try {
      preview = previewImport(raw)
    } catch (e) {
      if (!options.includeUnreadable) return null
      const error = e instanceof Error ? e.message : 'Не удалось прочитать сохранение.'
      return { ...source, error, warnings: [], changes: [], additions: [] }
    }
    const { state: local, warnings } = preview
    const changes = compareMenus(local, shared)
    if (!changes.length && !warnings.length) {
      // Don't prompt about this copy later when the shared menu changes.
      disk.setItem(marker(queue.key), fingerprint)
      return null
    }
    const lines = shared.week ? buildShoppingList(shared.week, shared.leftovers) : []
    const additions = remainingShoppingLines(lines, shared.checkedShopping)
      .filter(line => local.checkedShopping.includes(line.ingredientId))
    return { ...source, warnings, changes, additions }
  } catch {
    // A bad legacy file must not prevent the current app from opening.
    return null
  }
}

export async function finishLegacy(review: LegacyReview, selected: string[], queue: SyncQueue, disk: Disk) {
  const stale = 'Данные изменились. Закройте окно и сравните версии ещё раз.'
  const untouched = () => review.key === queue.key && disk.getItem(STORAGE_KEY) === review.raw &&
    disk.getItem(marker(queue.key)) !== review.fingerprint && same(queue.get().state, review.shared)
  if (!untouched()) throw new Error(stale)
  if (selected.length) {
    if (selected.some(id => !review.additions.some(line => line.ingredientId === id))) throw new Error(stale)
    await queue.refresh()
    const current = queue.get()
    if (current.status !== 'synced') throw new Error('Дождитесь синхронизации и повторите попытку.')
    if (!untouched()) throw new Error(stale)
    // Only append the explicitly selected marks to the current household.
    // The old plan, stock, ratings and quantities never enter the queue.
    if (!queue.edit(prev => ({
      ...prev, checkedShopping: [...new Set([...prev.checkedShopping, ...selected])],
    }))) throw new Error(queue.get().message || 'Не удалось сохранить отметки.')
  }
  try { disk.setItem(marker(queue.key), review.fingerprint) }
  catch { /* The notice may appear again. Do not retry successful edits. */ }
}
