import { strict as assert } from 'node:assert'
import { test, type TestContext } from 'node:test'
import { defaultState, exportState, importState, parsePersistedState } from '../src/lib/storage'
import { SyncQueue, type Transport } from '../src/lib/syncQueue'

function setup(t: TestContext) {
  const store = new Map<string, string>()
  const disk = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, s: string) => { store.set(key, s) },
  }
  let revision = 0
  let state = parsePersistedState(defaultState)
  const writes: Parameters<Transport['write']>[0][] = []
  const remote: Transport = {
    read: async () => ({ revision, state: structuredClone(state) }),
    write: async op => {
      writes.push(op)
      assert.equal(op.revision, revision)
      state = parsePersistedState(op.target)
      return { revision: ++revision, status: 'applied', state }
    },
  }
  function open() {
    const q = new SyncQueue('profile-one', disk, remote)
    t.after(() => q.stop())
    return q
  }
  return { disk, open, writes, read: () => state, change: (price: number) => { state = { ...state, budgetCap: price }; revision++ } }
}

for (const choice of ['local', 'remote'] as const) {
  test('rollback survives import followed by conflict and restart, choosing ' + choice, async t => {
    const s = setup(t)
    const q = s.open()
    await q.refresh()
    const imported = importState(exportState({ ...q.get().state, budgetCap: 4200 }))
    assert(q.edit(imported, { backup: true }))
    s.change(6500)
    await q.refresh()
    assert.equal(q.get().status, 'conflict')
    assert.equal(q.backup()!.budgetCap, 5000)
    q.resolve(choice)
    await q.refresh()
    assert.equal(s.read().budgetCap, choice === 'local' ? 4200 : 6500)
    q.stop()
    const reopened = s.open()
    assert.equal(reopened.backup()!.budgetCap, 5000)
    assert.equal(reopened.backup('conflict')!.budgetCap, 4200)
    assert.equal(reopened.backup('shared')!.budgetCap, 6500)
    assert.equal(reopened.backup('import')!.budgetCap, 5000)
    const restored = reopened.backup('import')!
    assert(reopened.replace(reopened.get().state, restored))
    await reopened.refresh()
    assert.equal(s.read().budgetCap, 5000)
  })
}

test('a stale replacement preview never overwrites a later change or its backup', async t => {
  const s = setup(t), q = s.open()
  await q.refresh()
  const shown = q.get().state
  s.change(6600)
  await q.refresh()
  assert.equal(q.replace(shown, defaultState), false)
  assert.equal(q.get().state.budgetCap, 6600)
  assert.equal(q.backup(), null)
  assert.equal(s.writes.length, 0)
})

function staleMenu() {
  const state = parsePersistedState(defaultState)
  const day = state.week!.days[2]
  day.lunchRecipeId = 'turkey-ptitim-soup'
  day.mainSwaps.pollock = { toId: 'cod', amountRatio: 1 }
  return state
}

test('first read quarantines a superseded soup swap and retains the unmodified original across restart', async t => {
  const s = setup(t)
  Object.assign(s.read(), staleMenu(), { _sync: { clientId: 'first-device', revision: 44 } })
  const original = structuredClone(s.read())
  const q = s.open()
  await q.refresh()
  assert.equal(q.get().status, 'synced')
  assert(q.hasSnapshot())
  assert.equal(s.writes.length, 0)
  assert.deepEqual(q.get().state.week!.days[2].mainSwaps, {})
  assert.deepEqual(q.get().state.leftovers, original.leftovers)
  assert.deepEqual(JSON.parse(q.transferCopy!.raw), original)
  assert(q.transferCopy!.warnings.length)
  assert(q.edit(prev => ({ ...prev, checkedShopping: ['tomato'] })))
  await q.refresh()
  assert.equal(s.writes.length, 1)
  assert.equal(s.writes[0].item, undefined)
  assert.deepEqual(s.read().week!.days[2].mainSwaps, {})
  q.stop()
  const again = s.open()
  await again.refresh()
  assert.deepEqual(JSON.parse(again.transferCopy!.raw), original)
  assert.equal(s.writes.length, 1)
})

test('later corrupt data stays blocked and is not misreported as an unavailable network', async t => {
  const s = setup(t), q = s.open()
  Object.assign(s.read(), staleMenu())
  s.change(4700)
  await q.refresh()
  assert.equal(q.get().status, 'error')
  assert.equal(q.hasSnapshot(), false)
  assert.match(q.get().message, /pollock/)
  assert.equal(s.writes.length, 0)
})

test('conflict resolution stops on disk failure and keeps the import backup', async t => {
  const s = setup(t), q = s.open()
  await q.refresh()
  q.edit(prev => ({ ...prev, budgetCap: 4200 }), { backup: true })
  s.change(6500)
  await q.refresh()
  const put = s.disk.setItem
  s.disk.setItem = () => { throw new Error('Нет места') }
  q.resolve('local')
  assert.equal(q.get().status, 'conflict')
  assert.equal(q.backup()!.budgetCap, 5000)
  assert.equal(s.writes.length, 0)
  s.disk.setItem = put
  q.resolve('remote')
  await q.refresh()
  assert.equal(q.backup()!.budgetCap, 5000)
})
