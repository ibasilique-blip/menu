import { strict as assert } from 'node:assert'
import { test, type TestContext } from 'node:test'
import { defaultState, parsePersistedState, STORAGE_KEY } from '../src/lib/storage'
import { inspectLegacy, finishLegacy } from '../src/lib/legacy'
import { SyncQueue } from '../src/lib/syncQueue'

function setup(t: TestContext) {
  const shared = parsePersistedState(defaultState)
  shared.checkedShopping = ['tomato']
  const prior = JSON.stringify({ ...shared, checkedShopping: ['potato', 'daikon', 'apple'], budgetCap: 4200, leftovers: [] })
  const items = new Map([[STORAGE_KEY, prior]])
  const disk = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem(key: string, value: string) {
      assert.notEqual(key, STORAGE_KEY)
      items.set(key, value)
    },
  }
  const server = { online: true, revision: 1, writes: 0, state: structuredClone(shared) }
  const queue = new SyncQueue('profile:1', disk, {
    async read() {
      if (!server.online) throw new Error('offline')
      return { state: structuredClone(server.state), revision: server.revision }
    },
    async write(op) {
      assert.equal(op.revision, server.revision)
      server.writes++
      server.state = structuredClone(op.target)
      return { state: structuredClone(server.state), status: 'applied', revision: ++server.revision }
    },
  })
  t.after(() => queue.stop())
  return { disk, queue, items, shared, prior, server }
}

test('legacy check only reads after successful sync and ignores invalid or identical copies', async t => {
  const { disk, queue, items, server } = setup(t)
  assert.equal(await inspectLegacy(queue, disk), null)
  server.online = false
  await queue.refresh()
  assert.equal(await inspectLegacy(queue, disk), null)
  server.online = true
  await queue.refresh()
  items.set(STORAGE_KEY, '{}')
  assert.equal(await inspectLegacy(queue, disk), null)
  items.set(STORAGE_KEY, JSON.stringify(server.state))
  assert.equal(await inspectLegacy(queue, disk), null)
  server.state.budgetCap = 7700
  server.revision++
  await queue.refresh()
  assert.equal(await inspectLegacy(queue, disk), null)
  assert.equal(server.writes, 0)
})

test('a stale swap still prompts review when everything else matches, leaving the original available', async t => {
  const { disk, queue, items, server } = setup(t)
  server.state.week!.days[2].lunchRecipeId = 'turkey-ptitim-soup'
  await queue.refresh()
  const prior = structuredClone(server.state)
  prior.week!.days[2].mainSwaps.pollock = { toId: 'cod', amountRatio: 1 }
  const raw = JSON.stringify(prior)
  items.set(STORAGE_KEY, raw)
  const review = await inspectLegacy(queue, disk)
  assert.ok(review)
  assert.deepEqual(review.changes, [])
  assert.match(review.warnings[0], /День 3.*Минтай/)
  assert.equal(review.raw, raw)
  await finishLegacy(review, [], queue, disk)
  assert.equal(await inspectLegacy(queue, disk), null)
  assert.equal(items.get(STORAGE_KEY), raw)
  assert.equal(server.writes, 0)
})

test('unreadable browser copies are downloadable without allowing a transfer or blocking the menu', async t => {
  const { disk, queue, items, server } = setup(t)
  await queue.refresh()
  for (const raw of ['{broken', '{}', '']) {
    items.set(STORAGE_KEY, raw)
    const review = await inspectLegacy(queue, disk, { includeUnreadable: true })
    assert.ok(review?.error)
    assert.equal(review.raw, raw)
    assert.deepEqual(review.additions, [])
    await assert.rejects(finishLegacy(review, ['potato'], queue, disk))
    await finishLegacy(review, [], queue, disk)
    assert.equal(await inspectLegacy(queue, disk, { includeUnreadable: true }), null)
    assert.equal(items.get(STORAGE_KEY), raw)
  }
  assert.equal(server.writes, 0)
  assert.equal(queue.get().status, 'synced')
})

test('only selected missing marks for current shopping lines are added, leaving the original file untouched', async t => {
  const { disk, queue, items, server, prior, shared } = setup(t)
  await queue.refresh()
  const review = await inspectLegacy(queue, disk)
  assert.ok(review)
  assert.equal(review.raw, prior)
  assert.ok(review.changes.some(change => change.label === 'Бюджет'))
  assert.deepEqual(review.additions.map(line => line.ingredientId).sort(), ['daikon', 'potato'])
  await assert.rejects(finishLegacy(review, ['apple'], queue, disk))
  assert.equal(server.writes, 0)
  await finishLegacy(review, ['potato'], queue, disk)
  await queue.refresh()
  assert.deepEqual(server.state, { ...shared, checkedShopping: ['tomato', 'potato'] })
  assert.equal(server.writes, 1)
  assert.equal(items.get(STORAGE_KEY), prior)
  assert.equal(await inspectLegacy(queue, disk), null)
  await assert.rejects(finishLegacy(review, ['daikon'], queue, disk))
  assert.equal(server.writes, 1)
})

test('leaving the household unchanged dismisses just this local snapshot', async t => {
  const { disk, queue, items, prior, server } = setup(t)
  await queue.refresh()
  const review = await inspectLegacy(queue, disk)
  assert.ok(review)
  await finishLegacy(review, [], queue, disk)
  assert.equal(await inspectLegacy(queue, disk), null)
  assert.equal(items.get(STORAGE_KEY), prior)
  items.set(STORAGE_KEY, JSON.stringify({ ...JSON.parse(prior), budgetCap: 4900 }))
  assert.ok(await inspectLegacy(queue, disk))
  assert.equal(server.writes, 0)
})

test('stale source, changed household and failed preflight stop a transfer', async t => {
  const { disk, queue, items, server, prior } = setup(t)
  await queue.refresh()
  const review = await inspectLegacy(queue, disk)
  assert.ok(review)
  items.set(STORAGE_KEY, '{}')
  await assert.rejects(finishLegacy(review, ['potato'], queue, disk), /изменились/)
  items.set(STORAGE_KEY, prior)
  server.online = false
  await assert.rejects(finishLegacy(review, ['potato'], queue, disk), /синхронизации/)
  server.online = true
  server.revision++
  server.state.budgetCap = 6800
  await assert.rejects(finishLegacy(review, ['potato'], queue, disk), /изменились/)
  assert.equal(server.writes, 0)
  assert.equal(items.get(STORAGE_KEY), prior)
  assert.ok(await inspectLegacy(queue, disk))
})
