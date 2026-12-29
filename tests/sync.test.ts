import { strict as assert } from 'node:assert'
import { test, type TestContext } from 'node:test'
import { reconcile } from '../src/lib/reconcile'
import { defaultState, parsePersistedState, type PersistedState } from '../src/lib/storage'
import { SyncQueue, type Transport } from '../src/lib/syncQueue'

const key = 'test:household:account'
type Operation = Parameters<Transport['write']>[0]
const marked = (id: string) => (state: PersistedState) => ({ ...state, checkedShopping: [...state.checkedShopping, id] })

class Disk {
  values = new Map<string, string>()
  full = false
  getItem(id: string) { return this.values.get(id) ?? null }
  setItem(id: string, value: string) {
    if (this.full) throw new Error('Нет места')
    this.values.set(id, value)
  }
  journal() { return JSON.parse(this.getItem(key)!) }
}

// Mirror the two RPCs. A lost response must retry the same operation against
// today's document, not reinstall the document from the day of the receipt.
class Server implements Transport {
  revision = 1
  state = parsePersistedState(defaultState)
  writes: Operation[] = []
  receipts = new Set<string>()
  snapshot() { return { revision: this.revision, state: structuredClone(this.state) } }
  async read() { return this.snapshot() }
  async write(op: Operation) {
    this.writes.push(structuredClone(op))
    if (this.receipts.has(op.id)) return { status: 'duplicate', ...this.snapshot() }
    if (op.revision !== this.revision) return { status: 'conflict', ...this.snapshot() }
    if (op.item) {
      const ids = new Set(this.state.checkedShopping)
      if (op.item.checked) ids.add(op.item.id)
      else ids.delete(op.item.id)
      this.state.checkedShopping = [...ids]
    } else {
      this.state = parsePersistedState(op.target)
    }
    this.revision++
    this.receipts.add(op.id)
    return { status: 'applied', ...this.snapshot() }
  }
}

function phone(t: TestContext, transport: Transport, disk = new Disk()) {
  const queue = new SyncQueue(key, disk, transport)
  t.after(() => queue.stop())
  return queue
}

function gate() {
  let release!: () => void
  const wait = new Promise<void>(resolve => { release = resolve })
  return { wait, release }
}

for (const [early, late] of [['potato', 'daikon'], ['daikon', 'potato']]) {
  test(`both devices write revision 1, ${early} commits first, ${late} rebases`, async t => {
    const server = new Server()
    const sent = gate(), commit = gate()
    const a = phone(t, server)
    const b = phone(t, {
      read: () => server.read(),
      async write(op) {
        sent.release()
        await commit.wait
        return server.write(op)
      },
    })
    await Promise.all([a.refresh(), b.refresh()])
    b.edit(marked(late))
    const pending = b.refresh()
    await sent.wait
    a.edit(marked(early))
    await a.refresh()
    commit.release()
    await pending
    await a.refresh()
    assert.deepEqual(server.writes.map(w => w.revision), [1, 1, 2])
    assert.deepEqual(server.writes.map(w => w.item), [early, late, late].map(id => ({ id, checked: true })))
    assert.equal(server.revision, 3)
    assert.deepEqual(server.state.checkedShopping, [early, late])
    for (const q of [a, b]) {
      assert.equal(q.get().status, 'synced')
      assert.deepEqual(q.get().state, server.state)
    }
  })
}

test('the first delayed read merges an edit already persisted before hydration', async t => {
  const disk = new Disk(), server = new Server(), response = gate()
  server.state = marked('potato')(server.state)
  const q = phone(t, {
    async read() { await response.wait; return server.read() },
    write: op => server.write(op),
  }, disk)
  const pending = q.refresh()
  assert.equal(q.edit(marked('daikon')), true)
  assert.equal(disk.journal().revision, null)
  assert.deepEqual(disk.journal().state.checkedShopping, ['daikon'])
  response.release()
  await pending
  assert.deepEqual(q.get().state.checkedShopping, ['potato', 'daikon'])
  assert.equal(q.get().pending, false)
  assert.equal(server.writes.length, 1)
})

test('empty household bootstrap keeps an edit made before the first response', async t => {
  const server = new Server()
  server.revision = 0
  const q = phone(t, {
    read: async () => ({ revision: 0, state: {} }),
    write: op => server.write(op),
  })
  const pending = q.refresh()
  q.edit(prev => ({ ...prev, leftovers: [] }))
  await pending
  assert.equal(q.get().status, 'synced')
  assert.deepEqual(server.state.leftovers, [])
  assert.equal(server.writes.length, 1)
  assert.equal(server.writes[0].item, undefined)
})

test('offline edits survive restart without a prior server revision', async t => {
  const disk = new Disk(), server = new Server()
  const q = phone(t, {
    read: async () => { throw new Error('Сеть недоступна') },
    write: op => server.write(op),
  }, disk)
  q.edit(marked('daikon'), { slow: true })
  await q.refresh()
  assert.equal(q.get().status, 'pending')
  q.stop()
  const reopened = phone(t, server, disk)
  assert.equal(reopened.get().pending, true)
  assert.deepEqual(reopened.get().state.checkedShopping, ['daikon'])
  server.state = marked('potato')(server.state)
  await reopened.refresh()
  assert.equal(reopened.get().status, 'synced')
  assert.deepEqual(server.state.checkedShopping, ['potato', 'daikon'])
  assert.equal(disk.journal().flight, null)
})

test('lost acknowledgement, newer server state and further edits survive a replay exactly once', async t => {
  const disk = new Disk(), server = new Server(), sent = gate(), disconnect = gate()
  const q = phone(t, {
    read: () => server.read(),
    async write(op) {
      assert.equal(disk.journal().flight.id, op.id)
      await server.write(op)
      sent.release()
      await disconnect.wait
      throw new Error('Нет подтверждения')
    },
  }, disk)
  await q.refresh()
  q.edit(marked('daikon'))
  const pending = q.refresh()
  await sent.wait
  q.edit(marked('potato'))
  assert.deepEqual(disk.journal().flight.target.checkedShopping, ['daikon'])
  assert.deepEqual(disk.journal().state.checkedShopping, ['daikon', 'potato'])
  disconnect.release()
  await pending
  assert.equal(q.get().status, 'pending')
  q.stop()

  // The other phone subsequently unchecks daikon and marks tomato.
  server.state.checkedShopping = ['tomato']
  server.revision++
  const reopened = phone(t, server, disk)
  await reopened.refresh()
  assert.deepEqual(server.writes[0], server.writes[1])
  assert.notEqual(server.writes[2].id, server.writes[0].id)
  assert.equal(server.receipts.size, 2)
  assert.equal(server.revision, 4)
  assert.deepEqual(server.state.checkedShopping, ['tomato', 'potato'])
  assert.deepEqual(reopened.get().state, server.state)
  assert.equal(reopened.get().pending, false)
})

for (const choose of ['local', 'remote'] as const) {
  test(`two amounts for one SKU require a decision and retain other edits (${choose})`, async t => {
    const server = new Server()
    const a = phone(t, server), b = phone(t, server)
    await Promise.all([a.refresh(), b.refresh()])
    a.edit(prev => ({ ...marked('daikon')(prev), buyOverrides: { apple: { amount: 3, unit: 'шт' } } }))
    b.edit(prev => ({ ...marked('potato')(prev), buyOverrides: { apple: { amount: 7, unit: 'шт' } } }))
    await a.refresh()
    await b.refresh()
    assert.equal(b.get().status, 'conflict')
    assert.equal(b.get().conflicts.length, 1)
    assert.equal(b.get().conflicts[0].local, '7 шт')
    assert.equal(b.get().conflicts[0].remote, '3 шт')
    assert.equal(b.edit(marked('tomato')), false)
    assert.equal(server.writes.length, 1)
    b.resolve(choose)
    await b.refresh()
    assert.equal(b.backup()!.buyOverrides.apple.amount, 7)
    assert.equal(server.state.buyOverrides.apple.amount, choose === 'local' ? 7 : 3)
    assert.deepEqual(server.state.checkedShopping, ['daikon', 'potato'])
    assert.deepEqual(b.get().state, server.state)
    assert.equal(b.get().pending, false)
  })
}

test('invalid incoming data cannot replace the local plan or trigger an upload', async t => {
  const disk = new Disk(), server = new Server()
  const q = phone(t, server, disk)
  await q.refresh()
  q.edit(marked('potato'))
  const saved = disk.getItem(key)
  server.state.week!.days[0].recipeId = 'unknown-dinner'
  server.revision++
  await q.refresh()
  assert.match(q.get().message, /unknown-dinner/)
  assert.equal(q.get().pending, true)
  assert.deepEqual(q.get().state.checkedShopping, ['potato'])
  assert.equal(disk.getItem(key), saved)
  assert.equal(server.writes.length, 0)
})

test('storage write failure does not lose state or start a network mutation', async t => {
  const disk = new Disk(), server = new Server()
  const q = phone(t, server, disk)
  await q.refresh()
  const saved = disk.getItem(key)
  disk.full = true
  assert.equal(q.edit(marked('potato')), false)
  assert.equal(q.get().status, 'error')
  assert.equal(disk.getItem(key), saved)
  assert.deepEqual(q.get().state, server.state)
  assert.equal(server.writes.length, 0)
})

test('bad local snapshot or altered queued SKU cannot be used to write to the household', async t => {
  const disk = new Disk(), server = new Server()
  const q = phone(t, {
    read: () => server.read(),
    async write() { throw new Error('offline') },
  }, disk)
  await q.refresh()
  q.edit(marked('daikon'))
  await q.refresh()
  q.stop()
  const journal = disk.journal()
  for (const raw of ['{', '{}', JSON.stringify({ ...journal, state: { week: {} } }),
    JSON.stringify({ ...journal, flight: { ...journal.flight, item: { id: 'potato', checked: true } } })]) {
    disk.setItem(key, raw)
    assert.throws(() => new SyncQueue(key, disk, server))
    assert.equal(disk.getItem(key), raw)
  }
  assert.equal(server.writes.length, 0)
})

test('a malformed acknowledgement retains the immutable operation until a valid receipt', async t => {
  const disk = new Disk(), server = new Server()
  const q = phone(t, {
    read: () => server.read(),
    async write(op) {
      const response = await server.write(op)
      if (server.writes.length === 1) return { ...response, state: { week: {} } }
      if (server.writes.length === 2) return { ...response, revision: op.revision }
      return response
    },
  }, disk)
  await q.refresh()
  q.edit(marked('daikon'))
  for (let i = 0; i < 2; i++) {
    await q.refresh()
    assert.equal(q.get().pending, true)
    assert.equal(disk.journal().flight.id, server.writes[0].id)
    assert.equal(disk.journal().revision, 1)
    assert.deepEqual(q.get().state.checkedShopping, ['daikon'])
  }
  await q.refresh()
  assert.equal(q.get().pending, false)
  assert.equal(disk.journal().revision, 2)
  assert.equal(server.receipts.size, 1)
  assert.equal(server.writes.length, 3)
  assert.ok(server.writes.every(write => write.id === server.writes[0].id))
})

test('a stopped queue ignores a late read from a previous session', async t => {
  const disk = new Disk(), server = new Server(), response = gate()
  const q = phone(t, {
    async read() { await response.wait; return server.read() },
    write: op => server.write(op),
  }, disk)
  const pending = q.refresh()
  q.edit(marked('tomato'))
  const saved = disk.getItem(key)
  q.stop()
  response.release()
  await pending
  assert.equal(disk.getItem(key), saved)
  assert.equal(server.writes.length, 0)
})

test('a stale tab cannot overwrite a more recent import or its backup', async t => {
  const disk = new Disk(), server = new Server()
  const a = phone(t, server, disk)
  await a.refresh()
  const b = phone(t, server, disk)
  assert.equal(a.edit(marked('tomato')), true)
  assert.equal(a.edit(marked('potato'), { backup: true }), true)
  const current = disk.getItem(key)
  assert.equal(b.edit(marked('daikon'), { backup: true }), false)
  assert.equal(b.get().status, 'error')
  assert.equal(disk.getItem(key), current)
  assert.deepEqual(a.backup()?.checkedShopping, ['tomato'])
})

test('clearing a checked item offline replays an absolute removal after another phone edits the list', async t => {
  const disk = new Disk(), server = new Server()
  server.state.checkedShopping = ['potato']
  const a = phone(t, server, disk)
  await a.refresh()
  a.edit(prev => ({ ...prev, checkedShopping: [] }))
  a.stop()
  server.state.checkedShopping.push('tomato')
  server.revision++
  const reopened = phone(t, server, disk)
  assert.deepEqual(reopened.get().state.checkedShopping, [])
  await reopened.refresh()
  assert.deepEqual(server.writes.map(op => op.item), [{ id: 'potato', checked: false }])
  assert.deepEqual(server.state.checkedShopping, ['tomato'])
})

test('individual ratings on the same recipe merge independently', async t => {
  const server = new Server(), a = phone(t, server), b = phone(t, server)
  await Promise.all([a.refresh(), b.refresh()])
  a.edit(prev => ({ ...prev, ratings: { 'squid-wok': { dmitriy: 'love' } } }))
  b.edit(prev => ({ ...prev, ratings: { 'squid-wok': { girlfriend: 'ok' } } }))
  await a.refresh()
  await b.refresh()
  assert.equal(b.get().status, 'synced')
  assert.deepEqual(server.state.ratings['squid-wok'], { dmitriy: 'love', girlfriend: 'ok' })
})

test('a batch of offline shopping marks drains one item and one operation ID at a time', async t => {
  const server = new Server(), disk = new Disk()
  server.state.checkedShopping = ['apple']
  const q = phone(t, server, disk)
  await q.refresh()
  q.edit(prev => ({ ...prev, checkedShopping: ['tomato', 'daikon'] }))
  q.stop()
  const reopened = phone(t, server, disk)
  await reopened.refresh()
  assert.deepEqual(server.writes.map(item => item.item), [
    { id: 'apple', checked: false }, { id: 'tomato', checked: true }, { id: 'daikon', checked: true },
  ])
  assert.equal(server.receipts.size, 3)
  assert.deepEqual(server.state.checkedShopping, ['tomato', 'daikon'])
  assert.equal(reopened.get().status, 'synced')
})

test('a legacy row is normalized on the first change without overwriting it on initial read', async t => {
  const server = new Server()
  const q = phone(t, {
    read: async () => server.revision === 1 ? {
      revision: 1, state: { ...server.state, _sync: { clientId: 'old', revision: 45 } },
    } : server.snapshot(),
    write: op => server.write(op),
  })
  await q.refresh()
  assert.equal(server.writes.length, 0)
  q.edit(marked('potato'))
  await q.refresh()
  assert.equal(server.writes[0].item, undefined)
  q.edit(marked('tomato'))
  await q.refresh()
  assert.deepEqual(server.writes[1].item, { id: 'tomato', checked: true })
  assert.deepEqual(server.state.checkedShopping, ['potato', 'tomato'])
})

function rebuild(prev: PersistedState): PersistedState {
  return {
    ...prev, week: { ...prev.week!, generatedAt: '2027-01-03T00:00:00.000Z' },
    assembleCount: prev.assembleCount + 1, checkedShopping: [], buyOverrides: {},
  }
}

for (const first of ['rebuild', 'mark']) {
  for (const keep of ['new', 'old']) {
    test(`offline tomato check and a new week require review (${first} first, keep ${keep})`, async t => {
      const server = new Server()
      const a = phone(t, server), b = phone(t, server)
      await Promise.all([a.refresh(), b.refresh()])
      a.edit(marked('tomato'))
      b.edit(rebuild)
      const [early, late] = first === 'rebuild' ? [b, a] : [a, b]
      await early.refresh()
      await late.refresh()
      assert.equal(late.get().status, 'conflict')
      assert.equal(server.writes.length, 1)
      const rows = late.get().conflicts
      assert.ok(rows.some(row => row.label === 'Номер сборки'))
      const tomato = rows.find(row => row.label === 'Покупки · Помидоры')
      assert.equal(tomato?.[late === a ? 'local' : 'remote'], 'Куплено')

      const selected = keep === 'new' ? b : a
      late.resolve(late === selected ? 'local' : 'remote')
      await late.refresh()
      await early.refresh()
      assert.equal(server.state.assembleCount, keep === 'new' ? 1 : 0)
      assert.deepEqual(server.state.checkedShopping, keep === 'new' ? [] : ['tomato'])
      for (const q of [a, b]) {
        assert.equal(q.get().status, 'synced')
        assert.deepEqual(q.get().state, server.state)
      }
    })
  }
}

test('an override alone can conflict with a rebuild and each week keeps its own purchases', () => {
  const base = parsePersistedState(defaultState)
  base.checkedShopping = ['potato']
  base.buyOverrides.potato = { amount: 250, unit: 'г' }
  const old = parsePersistedState(base)
  old.buyOverrides.tomato = { amount: 500, unit: 'г' }
  old.budgetCap = 4500
  const fresh = marked('daikon')(rebuild(base))
  fresh.buyOverrides.daikon = { amount: 200, unit: 'г' }
  fresh.ratings = { 'squid-wok': { dmitriy: 'love' } }

  for (const [local, remote] of [[old, fresh], [fresh, old]]) {
    const { conflicts, shoppingConflict } = reconcile(base, local, remote)
    assert.equal(shoppingConflict, true)
    assert.ok(conflicts.some(row => row.label === 'Фасовка · Помидоры'))
    assert.ok(conflicts.some(row => row.label === 'Покупки · Дайкон'))
    assert.ok(conflicts.some(row => row.label === 'Фасовка · Картофель'))
    for (const choice of ['local', 'remote'] as const) {
      const { state } = reconcile(base, local, remote, choice)
      const selected = choice === 'local' ? local : remote
      assert.deepEqual(state, { ...selected, ratings: fresh.ratings, budgetCap: old.budgetCap })
    }
  }
})

test('a salad swap changes tomato demand but unrelated purchases still merge', () => {
  const base = parsePersistedState(defaultState)
  const local = { ...base, checkedShopping: ['tomato', 'potato'] }
  const remote = parsePersistedState(base)
  remote.week!.days[0].saladId = 'salad-iron-spinach'
  remote.buyOverrides.daikon = { amount: 200, unit: 'г' }
  const { conflicts } = reconcile(base, local, remote)
  assert.ok(conflicts.some(row => row.label === 'Покупки · Помидоры'))
  assert.ok(conflicts.some(row => row.label === 'День 1 · Салат'))
  assert.equal(conflicts.length, 2)
  for (const choice of ['local', 'remote'] as const) {
    const { state } = reconcile(base, local, remote, choice)
    assert.deepEqual(state.week, choice === 'local' ? local.week : remote.week)
    assert.deepEqual(state.checkedShopping, choice === 'local' ? ['tomato', 'potato'] : ['potato'])
    assert.deepEqual(state.buyOverrides, remote.buyOverrides)
  }
  const unaffected = reconcile(base, marked('potato')(base), remote)
  assert.deepEqual(unaffected.conflicts, [])
  assert.deepEqual(unaffected.state, marked('potato')(remote))
})

test('acknowledged marks need no review and do not undo a new shopping list', () => {
  const base = marked('tomato')(parsePersistedState(defaultState))
  base.buyOverrides.tomato = { amount: 500, unit: 'г' }
  const local = { ...base, budgetCap: 4500 }
  const fresh = marked('daikon')(rebuild(base))
  for (const [left, right] of [[local, fresh], [fresh, local]]) {
    const { state, conflicts } = reconcile(base, left, right)
    assert.deepEqual(conflicts, [])
    assert.deepEqual(state, { ...fresh, budgetCap: 4500 })
  }
})

test('a purchase made on a shared new week survives even if the old week had the same check', () => {
  const base = marked('tomato')(parsePersistedState(defaultState))
  const local = marked('tomato')(rebuild(base))
  const remote = marked('daikon')(rebuild(base))
  const { state, conflicts } = reconcile(base, local, remote)
  assert.deepEqual(conflicts, [])
  assert.deepEqual(state.checkedShopping, ['daikon', 'tomato'])
})

test('a duplicate receipt after a rebuild confirms the old purchase without checking the new week', async t => {
  const disk = new Disk(), server = new Server()
  const q = phone(t, {
    read: () => server.read(),
    async write(op) {
      await server.write(op)
      throw new Error('Нет подтверждения')
    },
  }, disk)
  await q.refresh()
  q.edit(marked('tomato'))
  await q.refresh()
  q.stop()
  assert.equal(q.get().pending, true)
  assert.deepEqual(server.state.checkedShopping, ['tomato'])

  server.state = marked('daikon')(rebuild(server.state))
  server.revision++
  const reopened = phone(t, server, disk)
  await reopened.refresh()
  assert.equal(reopened.get().status, 'synced')
  assert.deepEqual(reopened.get().state, server.state)
  assert.deepEqual(server.state.checkedShopping, ['daikon'])
  assert.deepEqual(server.writes.map(op => op.id), [server.writes[0].id, server.writes[0].id])
})

test('both build counter and generation time identify a week independently', () => {
  const base = parsePersistedState(defaultState)
  const local = marked('tomato')(base)
  const dated = parsePersistedState(base)
  dated.week!.generatedAt = new Date(Date.parse(base.week!.generatedAt) + 1).toISOString()
  const counted = { ...base, assembleCount: base.assembleCount + 1 }
  for (const remote of [dated, counted]) {
    const { conflicts, shoppingConflict } = reconcile(base, local, remote)
    assert.equal(shoppingConflict, true)
    assert.ok(conflicts.some(row => row.label === (remote === dated ? 'Создано' : 'Номер сборки')))
  }
})
