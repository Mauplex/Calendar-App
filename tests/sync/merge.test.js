import { mergeDocs } from '../../src/sync/merge.js'

const d = (todos, extra = {}) => ({ version: 1, todos, events: {}, exceptions: {}, ...extra })

test('newer edit wins per item, other items untouched', () => {
  const a = d({ x: { id: 'x', name: 'A', updatedAt: 5 }, y: { id: 'y', name: 'Y', updatedAt: 1 } })
  const b = d({ x: { id: 'x', name: 'B', updatedAt: 9 }, z: { id: 'z', name: 'Z', updatedAt: 2 } })
  expect(Object.keys(mergeDocs(a, b).todos).sort()).toEqual(['x', 'y', 'z'])
  expect(mergeDocs(a, b).todos.x.name).toBe('B')
})

test('stale device cannot undo a newer done', () => {
  const phone = d({ x: { id: 'x', name: 'Lab', done: true, updatedAt: 200 } })
  const stalePc = d({ x: { id: 'x', name: 'Lab', done: false, updatedAt: 100 } })
  expect(mergeDocs(stalePc, phone).todos.x.done).toBe(true)
})

test('tombstone wins when newer', () => {
  const merged = mergeDocs(d({ x: { id: 'x', updatedAt: 1 } }), d({ x: { id: 'x', deleted: true, updatedAt: 2 } }))
  expect(merged.todos.x.deleted).toBe(true)
})

test('symmetric on equal updatedAt', () => {
  const a = d({ x: { id: 'x', n: 1, updatedAt: 3 } })
  const b = d({ x: { id: 'x', n: 2, updatedAt: 3 } })
  expect(mergeDocs(a, b)).toEqual(mergeDocs(b, a))
})

test('merges events and exceptions collections per item', () => {
  const a = { version: 1, todos: {}, events: { e: { id: 'e', title: 'Old', updatedAt: 1 } }, exceptions: { 'e@2027-01-02': { id: 'e@2027-01-02', skip: true, updatedAt: 4 } } }
  const b = { version: 1, todos: {}, events: { e: { id: 'e', title: 'New', updatedAt: 2 } }, exceptions: {} }
  const m = mergeDocs(a, b)
  expect(m.events.e.title).toBe('New')
  expect(Object.keys(m.exceptions)).toEqual(['e@2027-01-02'])
})

test('missing collection in one input is treated as empty and does not throw', () => {
  const remote = { version: 1, todos: {}, events: {} }
  const local = { version: 1, todos: {}, events: {}, exceptions: { 'e@2027-01-02': { id: 'e@2027-01-02', skip: true, updatedAt: 4 } } }
  expect(() => mergeDocs(remote, local)).not.toThrow()
  expect(mergeDocs(remote, local).exceptions).toEqual(local.exceptions)
  expect(mergeDocs(local, remote).exceptions).toEqual(local.exceptions)
})

test('result is version 1 and does not mutate inputs', () => {
  const a = d({ x: { id: 'x', updatedAt: 1 } })
  const b = d({ y: { id: 'y', updatedAt: 2 } })
  const aCopy = structuredClone(a)
  const bCopy = structuredClone(b)
  const m = mergeDocs(a, b)
  expect(m.version).toBe(1)
  expect(a).toEqual(aCopy)
  expect(b).toEqual(bCopy)
})

test('routines merge per item like the other collections; old docs without them merge cleanly', () => {
  const a = { version: 1, todos: {}, events: {}, exceptions: {}, routines: { r: { id: 'r', name: 'Old', updatedAt: 1 }, s: { id: 's', updatedAt: 1 } } }
  const b = { version: 1, todos: {}, events: {}, exceptions: {}, routines: { r: { id: 'r', name: 'New', updatedAt: 2 } } }
  const m = mergeDocs(a, b)
  expect(m.routines.r.name).toBe('New')
  expect(Object.keys(m.routines).sort()).toEqual(['r', 's'])
  const old = { version: 1, todos: {}, events: {} }
  expect(mergeDocs(old, a).routines).toEqual(a.routines)
  expect(mergeDocs(old, old).routines).toEqual({})
})

test('habits, habitChecks, rewards and ledger merge per item; missing in old docs', () => {
  const col = (id, extra) => ({ [id]: { id, updatedAt: 1, ...extra } })
  const a = { version: 1, todos: {}, events: {}, habits: col('h', { name: 'A' }), habitChecks: col('h@2026-12-23', { done: true }), rewards: col('r', {}), ledger: col('l', { cost: 5 }) }
  const b = { version: 1, todos: {}, events: {}, habits: { h: { id: 'h', name: 'B', updatedAt: 2 } }, ledger: { l: { id: 'l', cost: 5, deleted: true, updatedAt: 3 } } }
  const m = mergeDocs(a, b)
  expect(m.habits.h.name).toBe('B')
  expect(m.habitChecks['h@2026-12-23'].done).toBe(true)
  expect(m.rewards.r).toBeTruthy()
  expect(m.ledger.l.deleted).toBe(true)
  expect(mergeDocs(a, b)).toEqual(mergeDocs(b, a))
  const old = { version: 1, todos: {}, events: {} }
  expect(mergeDocs(old, old)).toMatchObject({ habits: {}, habitChecks: {}, rewards: {}, ledger: {} })
})
