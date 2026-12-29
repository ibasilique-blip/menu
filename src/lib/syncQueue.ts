import { defaultState, exportState, importState, parseLegacyState, parsePersistedState, type PersistedState as Menu } from './storage'
import { reconcile, same, type Choice, type Conflict } from './reconcile'
import type { SyncStatus } from './cloudSync'

type Disk = Pick<Storage, 'getItem' | 'setItem'>
type Operation = {
  id: string
  revision: number
  target: Menu
  item?: { id: string; checked: boolean }
}
export type Transport = {
  read(): Promise<unknown>
  write(operation: Operation): Promise<unknown>
}

// One atomic record. base is the last acknowledged document. state is the
// desired document including later edits. A sent operation is immutable until
// acknowledged. Coalescing unsent changes keeps the queue bounded offline.
type Journal = {
  version: 1
  revision: number | null
  empty: boolean
  base: Menu
  state: Menu
  flight: Operation | null
}
type Snapshot = { revision: number; state: Menu; empty: boolean }
type View = {
  state: Menu
  status: SyncStatus
  pending: boolean
  message: string
  conflicts: Conflict[]
}

function revision(n: unknown): number {
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) throw new Error('Некорректная версия меню.')
  return n
}

class SnapshotError extends Error {}
type TransferCopy = { raw: string; warnings: string[] }

function readSnapshot(data: unknown, writing: boolean) {
  try {
    return validateSnapshot(data, writing)
  } catch (err) {
    throw new SnapshotError(reason(err))
  }
}

function validateSnapshot(data: unknown, writing: boolean) {
  if (!data || typeof data !== 'object' || !('revision' in data) || !('state' in data)) {
    throw new Error('Сервер не вернул меню.')
  }
  const status = 'status' in data ? data.status : null
  if (writing && status !== 'applied' && status !== 'conflict' && status !== 'duplicate') {
    throw new Error('Неизвестный ответ сервера.')
  }
  const raw = data.state
  const rev = revision(data.revision)
  const empty = rev === 0 && !!raw && typeof raw === 'object' && !Array.isArray(raw) && !Object.keys(raw).length
  const { state, warnings } = rev === 0 && !empty
    ? parseLegacyState(raw)
    : { state: parsePersistedState(empty ? defaultState : raw), warnings: [] }
  const original = warnings.length ? { raw: JSON.stringify(raw), warnings } : null
  // Seed empty rows and normalize legacy snapshots with a conditional full
  // save on the first edit, before switching to per-ingredient operations.
  return { revision: rev, state, empty: empty || !same(raw, state), status, original }
}

function readJournal(raw: string | null): Journal {
  if (raw === null) {
    const base = parsePersistedState(defaultState)
    return { version: 1, revision: null, empty: true, base, state: base, flight: null }
  }
  const j = JSON.parse(raw)
  if (j?.version !== 1 || typeof j.empty !== 'boolean') throw new Error('Неизвестный формат очереди.')
  const rev = j.revision === null ? null : revision(j.revision)
  const base = parsePersistedState(j.base)
  const state = parsePersistedState(j.state)
  let flight: Operation | null = null
  if (j.flight !== null) {
    const op = j.flight
    if (typeof op?.id !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(op.id)
      || rev === null || op.revision !== rev) throw new Error('Некорректная запись очереди.')
    const target = parsePersistedState(op.target)
    const item = itemChange(base, target, j.empty)
    if (!same(op.item, item)) throw new Error('Некорректная операция с покупкой.')
    flight = { id: op.id, revision: rev, target, item }
  }
  return { version: 1, revision: rev, empty: j.empty, base, state, flight }
}

function itemChange(base: Menu, target: Menu, empty: boolean) {
  if (empty || !same({ ...base, checkedShopping: [] }, { ...target, checkedShopping: [] })) return
  const a = new Set(base.checkedShopping)
  const b = new Set(target.checkedShopping)
  const changed = [...new Set([...a, ...b])].filter(id => a.has(id) !== b.has(id))
  if (changed.length === 1) return { id: changed[0], checked: b.has(changed[0]) }
}

function nextTarget(j: Journal) {
  if (j.empty || !same({ ...j.base, checkedShopping: [] }, { ...j.state, checkedShopping: [] })) return j.state
  // Several marks made offline each get a separate idempotent receipt. The
  // desired state stays intact until the last acknowledgement arrives.
  const before = new Set(j.base.checkedShopping), desired = new Set(j.state.checkedShopping)
  for (const id of new Set([...before, ...desired])) {
    if (before.has(id) === desired.has(id)) continue
    if (desired.has(id)) before.add(id)
    else before.delete(id)
    return { ...j.base, checkedShopping: [...before] }
  }
  return j.state
}

function dirty(j: Journal) {
  return !!j.flight || !same(j.base, j.state)
}

function reason(error: unknown) {
  return error instanceof Error ? error.message : 'Не удалось проверить данные.'
}

export class SyncQueue {
  readonly key: string
  transferCopy: TransferCopy | null = null
  private disk: Disk
  private remote: Transport
  private journal: Journal
  private raw: string | null
  private view: View
  private listeners = new Set<() => void>()
  private pendingConflict: Snapshot | null = null
  private running: Promise<void> | null = null
  private requested = false
  private stopped = false
  private timer?: ReturnType<typeof setTimeout>

  constructor(key: string, disk: Disk, remote: Transport) {
    this.key = key
    this.disk = disk
    this.remote = remote
    this.raw = disk.getItem(key)
    this.journal = readJournal(this.raw)
    const raw = disk.getItem(key + ':before-transfer')
    if (raw) {
      try {
        this.transferCopy = { raw, warnings: parseLegacyState(JSON.parse(raw)).warnings }
      } catch {
        this.transferCopy = { raw, warnings: ['Исходная копия требует ручной проверки.'] }
      }
    }
    this.view = { state: this.journal.state, pending: dirty(this.journal), status: 'syncing', conflicts: [], message: '' }
  }

  get = () => this.view
  hasSnapshot = () => this.journal.revision !== null
  listen = (fn: () => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  private show(status: SyncStatus, message = '', conflicts: Conflict[] = []) {
    this.view = { state: this.journal.state, pending: dirty(this.journal), status, message, conflicts }
    this.listeners.forEach(fn => fn())
  }

  private checkTab() {
    // Another tab may already have received a newer confirmation.
    if (this.disk.getItem(this.key) !== this.raw) throw new Error('Меню изменилось в другой вкладке. Обновите страницу.')
  }

  private readRemote(raw: unknown) {
    const snapshot = readSnapshot(raw, false)
    if (snapshot.original && !this.transferCopy && this.journal.revision === null) {
      // Retain untouched revision zero separately from import/conflict restores.
      this.checkTab()
      try {
        this.disk.setItem(this.key + ':before-transfer', snapshot.original.raw)
      } catch {
        throw new SnapshotError('Не удалось сохранить исходную копию. Освободите место и повторите.')
      }
      this.transferCopy = snapshot.original
    }
    return snapshot
  }

  private saveBackup() {
    this.checkTab()
    this.disk.setItem(this.key + ':backup', exportState(this.journal.state))
  }

  private persist(next: Journal) {
    this.checkTab()
    const json = JSON.stringify(next)
    if (json !== this.raw) this.disk.setItem(this.key, json)
    this.raw = json
    this.journal = next
  }

  backup = (kind?: 'import' | 'conflict' | 'shared'): Menu | null => {
    if (!kind || kind === 'import') {
      const raw = this.disk.getItem(this.key + ':backup')
      if (raw !== null) return importState(raw)
      if (kind) return null
    }
    const pair = this.disk.getItem(this.key + ':conflict')
    if (pair === null) return null
    return parsePersistedState(JSON.parse(pair)[kind === 'shared' ? 'shared' : 'local'])
  }

  replace = (reviewed: Menu, next: Menu) => {
    if (this.stopped || this.pendingConflict) return false
    if (!same(reviewed, this.journal.state)) {
      this.show('error', 'Меню изменилось. Сравните версии заново.')
      return false
    }
    return this.edit(next, { backup: true })
  }

  edit = (update: Menu | ((prev: Menu) => Menu), opts: { slow?: boolean; backup?: boolean } = {}) => {
    if (this.stopped || this.pendingConflict) return false
    const j = this.journal
    try {
      const next = parsePersistedState(typeof update === 'function' ? update(j.state) : update)
      if (opts.backup) this.saveBackup()
      this.persist({ ...j, state: next })
    } catch (e) {
      this.show('error', 'Правка не сохранена. ' + reason(e))
      return false
    }
    this.show('pending')
    clearTimeout(this.timer)
    this.timer = setTimeout(this.refresh, opts.slow ? 300 : 0)
    return true
  }

  private accept(snapshot: Snapshot, acknowledged: boolean, choice?: Choice) {
    const j = this.journal
    if (snapshot.revision < (j.revision ?? 0) || (acknowledged && snapshot.revision <= (j.revision ?? 0))) {
      throw new Error('Сервер вернул устаревшую версию. Локальная копия сохранена.')
    }
    // Once a request succeeded, only replay edits made AFTER it was sent.
    // A duplicate receipt can already contain later changes from the other phone.
    const base = acknowledged && j.flight ? j.flight.target : j.base
    const { state, conflicts, shoppingConflict } = reconcile(base, j.state, snapshot.state, choice)
    if (conflicts.length && !choice) {
      this.pendingConflict = snapshot
      const message = shoppingConflict
        ? 'На другом устройстве изменились меню или покупки. Выберите неделю вместе с её списком покупок.'
        : 'Одни и те же данные изменились на двух устройствах.'
      this.show('conflict', message, conflicts)
      return
    }
    this.persist({
      version: 1, revision: snapshot.revision, base: snapshot.state, empty: snapshot.empty,
      state: parsePersistedState(state), flight: null,
    })
    this.pendingConflict = null
    this.show(dirty(this.journal) ? 'pending' : 'synced')
  }

  resolve = (choice: Choice) => {
    if (!this.pendingConflict) return
    try {
      // Do not replace the rollback point saved immediately before an import.
      this.checkTab()
      this.disk.setItem(this.key + ':conflict', JSON.stringify({
        local: this.journal.state, shared: this.pendingConflict.state,
      }))
      this.accept(this.pendingConflict, this.pendingConflictAcknowledged, choice)
      void this.refresh()
    } catch (e) {
      this.show('conflict', reason(e), this.view.conflicts)
    }
  }
  private pendingConflictAcknowledged = false

  private async drain() {
    let collisions = 0
    while (!this.stopped && !this.pendingConflict) {
      const j = this.journal
      let op = j.flight
      // Retry a possibly committed RPC before a GET can replace its receipt.
      if (!op && this.requested) {
        this.requested = false
        if (!dirty(j)) this.show('syncing')
        const raw = await this.remote.read()
        if (this.stopped) return
        this.pendingConflictAcknowledged = false
        this.accept(this.readRemote(raw), false)
        continue
      }
      if (!dirty(j) || j.revision === null) return
      if (!op) {
        const target = nextTarget(j)
        op = { id: crypto.randomUUID(), revision: j.revision, target, item: itemChange(j.base, target, j.empty) }
        this.persist({ ...j, flight: op })
      }
      this.show('pending')
      const raw = await this.remote.write(op)
      if (this.stopped) return
      const answer = readSnapshot(raw, true)
      this.pendingConflictAcknowledged = answer.status !== 'conflict'
      this.accept(answer, this.pendingConflictAcknowledged)
      if (answer.status === 'conflict' && ++collisions >= 5 && !this.pendingConflict) {
        this.show('pending', 'Меню сейчас меняют. Повторим позже.')
        return
      }
    }
  }

  refresh = (): Promise<void> => {
    if (this.stopped || this.pendingConflict) return Promise.resolve()
    this.requested = true
    if (!this.running) {
      this.running = this.drain().catch(err => {
        if (!this.stopped) {
          const status = err instanceof SnapshotError ? 'error' : dirty(this.journal) ? 'pending' : 'offline'
          this.show(status, reason(err))
        }
      }).finally(() => { this.running = null })
    }
    return this.running
  }

  offline = () => {
    if (!this.pendingConflict) this.show(dirty(this.journal) ? 'pending' : 'offline')
  }

  start = () => { this.stopped = false; void this.refresh() }
  stop = () => { this.stopped = true; clearTimeout(this.timer) }
}
