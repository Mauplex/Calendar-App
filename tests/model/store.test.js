import { createStore, effectivePlanned, effectiveStart, emptyDoc } from '../../src/model/store.js'
let t = 1000; const now = () => ++t
test('unfinished past to-do rolls to today and loses start (derived)', () => {
  const s = createStore(undefined, { now })
  const td = s.addTodo({ name: 'Lab report', hours: 2, due: '2026-12-21', planned: '2026-12-18', start: 600 })
  expect(effectivePlanned(td, '2026-12-20')).toBe('2026-12-20')
  expect(effectiveStart(td, '2026-12-20')).toBe(null)
  expect(s.todosFor('2026-12-20', '2026-12-20').map(x => x.id)).toEqual([td.id])
  expect(s.getDoc().todos[td.id].planned).toBe('2026-12-18') // nothing written
})
test('done past to-do stays on its day', () => {
  const s = createStore(undefined, { now })
  const td = s.addTodo({ name: 'A', hours: 1, due: '2026-12-19', planned: '2026-12-18' })
  s.updateTodo(td.id, { done: true }, '2026-12-18')
  expect(s.todosFor('2026-12-18', '2026-12-20')).toHaveLength(1)
  expect(s.todosFor('2026-12-20', '2026-12-20')).toHaveLength(0)
})
test('editing a rolled to-do stores the effective planned day', () => {
  const s = createStore(undefined, { now })
  const td = s.addTodo({ name: 'A', hours: 1, due: '2026-12-25', planned: '2026-12-18', start: 600 })
  s.updateTodo(td.id, { name: 'B' }, '2026-12-20')
  expect(s.getDoc().todos[td.id]).toMatchObject({ name: 'B', planned: '2026-12-20', start: null })
})
test('delete leaves tombstone and bumps updatedAt', () => {
  const s = createStore(undefined, { now })
  const td = s.addTodo({ name: 'A', hours: 1, due: '2026-12-25', planned: '2026-12-20' })
  const before = s.getDoc().todos[td.id].updatedAt
  s.deleteTodo(td.id)
  expect(s.getDoc().todos[td.id]).toMatchObject({ deleted: true })
  expect(s.getDoc().todos[td.id].updatedAt).toBeGreaterThan(before)
  expect(s.todosFor('2026-12-20', '2026-12-20')).toHaveLength(0)
})
test('rejects bad hours', () => {
  const s = createStore()
  expect(() => s.addTodo({ name: 'A', hours: 0.3, due: '2026-12-20', planned: '2026-12-20' })).toThrow('hours must be a positive multiple of 0.25')
})
test('subscribe is notified', () => { const s = createStore(); const fn = vi.fn(); s.subscribe(fn); s.addTodo({ name: 'A', hours: 1, due: '2026-12-20', planned: '2026-12-20' }); expect(fn).toHaveBeenCalledTimes(1) })

test('rejects blank name and zero hours; updateTodo validates the merged result', () => {
  const s = createStore(undefined, { now })
  expect(() => s.addTodo({ name: '  ', hours: 1, due: '2026-12-20', planned: '2026-12-20' })).toThrow('name required')
  expect(() => s.addTodo({ name: 'A', hours: 0, due: '2026-12-20', planned: '2026-12-20' })).toThrow('hours must be a positive multiple of 0.25')
  const td = s.addTodo({ name: 'A', hours: 1, due: '2026-12-20', planned: '2026-12-20' })
  expect(() => s.updateTodo(td.id, { name: '' }, '2026-12-20')).toThrow('name required')
  expect(() => s.updateTodo(td.id, { hours: 0.1 }, '2026-12-20')).toThrow('hours must be a positive multiple of 0.25')
  expect(s.getDoc().todos[td.id].name).toBe('A')
})
test('todosFor sorts placed by start, then unplaced by name; skips deleted', () => {
  const s = createStore(undefined, { now })
  const mk = (name, start) => s.addTodo({ name, hours: 1, due: '2026-12-25', planned: '2026-12-22', start })
  mk('Zed', null); mk('Late', 900); mk('Apple', null); mk('Early', 540)
  const gone = mk('Gone', 600); s.deleteTodo(gone.id)
  expect(s.todosFor('2026-12-22', '2026-12-20').map(x => x.name)).toEqual(['Early', 'Late', 'Apple', 'Zed'])
})
test('replaceDoc swaps the doc and notifies; getDoc changes identity per write', () => {
  const s = createStore(undefined, { now }); const fn = vi.fn(); s.subscribe(fn)
  const d0 = s.getDoc()
  s.addTodo({ name: 'A', hours: 1, due: '2026-12-20', planned: '2026-12-20' })
  expect(s.getDoc()).not.toBe(d0)
  s.replaceDoc(emptyDoc())
  expect(Object.keys(s.getDoc().todos)).toHaveLength(0)
  expect(fn).toHaveBeenCalledTimes(2)
})
test('unsubscribe stops notifications; addEvent/putEvent/putException stamp updatedAt', () => {
  const s = createStore(undefined, { now }); const fn = vi.fn(); const off = s.subscribe(fn)
  const ev = s.addEvent({ title: 'Class', start: 540, end: 600, repeat: { kind: 'none', days: [] }, from: '2026-12-21', until: null })
  expect(ev.id).toBeTruthy(); expect(ev.updatedAt).toBeGreaterThan(0)
  const ev2 = { ...ev, title: 'X' }; s.putEvent(ev2)
  expect(s.getDoc().events[ev.id].title).toBe('X')
  expect(s.getDoc().events[ev.id].updatedAt).toBeGreaterThan(ev.updatedAt)
  s.putException({ id: `${ev.id}@2026-12-21`, eventId: ev.id, date: '2026-12-21', skip: true })
  expect(s.getDoc().exceptions[`${ev.id}@2026-12-21`].updatedAt).toBeGreaterThan(0)
  off(); s.addEvent({ title: 'Y', start: 1, end: 2, repeat: { kind: 'none', days: [] }, from: '2026-12-21', until: null })
  expect(fn).toHaveBeenCalledTimes(3)
})
test('updateTodo defaults today to todayKey(); unknown id throws', () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 22, 12, 0))
  try {
    const s = createStore(undefined, { now })
    const td = s.addTodo({ name: 'A', hours: 1, due: '2099-01-01', planned: '2000-01-01', start: 600 })
    s.updateTodo(td.id, { name: 'B' })
    expect(s.getDoc().todos[td.id]).toMatchObject({ planned: '2026-12-22', start: null })
    expect(() => s.updateTodo('nope', {})).toThrow()
  } finally {
    vi.useRealTimers()
  }
})

test('a throwing subscriber is logged and does not stop the others', () => {
  const store = createStore()
  const err = vi.spyOn(console, 'error').mockImplementation(() => {})
  const seen = []
  store.subscribe(() => { throw new Error('bad subscriber') })
  store.subscribe((d) => seen.push(d))
  expect(() => store.replaceDoc({ version: 1, todos: {}, events: {}, exceptions: {} })).not.toThrow()
  expect(seen.length).toBe(1)
  expect(err).toHaveBeenCalled()
  err.mockRestore()
})

describe('doneAt, actual time, and the progress collections', () => {
  test('checking off stamps doneAt (today) and keeps actualMinutes; unchecking clears both', () => {
    const s = createStore(undefined, { now })
    const td = s.addTodo({ name: 'A', hours: 1, due: '2026-12-25', planned: '2026-12-20' })
    s.updateTodo(td.id, { done: true, actualMinutes: 75 }, '2026-12-22')
    expect(s.getDoc().todos[td.id]).toMatchObject({ done: true, doneAt: '2026-12-22', actualMinutes: 75, planned: '2026-12-22' })
    // A later edit of a done to-do keeps its doneAt.
    s.updateTodo(td.id, { name: 'B' }, '2026-12-24')
    expect(s.getDoc().todos[td.id].doneAt).toBe('2026-12-22')
    s.updateTodo(td.id, { done: false }, '2026-12-24')
    expect(s.getDoc().todos[td.id]).toMatchObject({ done: false, doneAt: null, actualMinutes: null })
  })

  test('done from the form (no actual time): doneAt set, actualMinutes null', () => {
    const s = createStore(undefined, { now })
    const td = s.addTodo({ name: 'A', hours: 1, due: '2026-12-25', planned: '2026-12-23' })
    s.updateTodo(td.id, { done: true }, '2026-12-23')
    expect(s.getDoc().todos[td.id]).toMatchObject({ doneAt: '2026-12-23', actualMinutes: null })
  })

  test('a routine instance checked off carries doneAt and actualMinutes', () => {
    const s = createStore(undefined, { now })
    const r = s.addRoutine({ name: 'Read', hours: 0.5, repeat: { kind: 'daily', days: [] }, from: '2026-12-20' })
    const id = `r:${r.id}@2026-12-21`
    s.updateTodo(id, { done: true, actualMinutes: 30 }, '2026-12-23')
    expect(s.getDoc().todos[id]).toMatchObject({ done: true, doneAt: '2026-12-23', actualMinutes: 30, routineId: r.id })
  })

  test('emptyDoc has the new collections; an old doc without them still works', () => {
    expect(emptyDoc()).toMatchObject({ habits: {}, habitChecks: {}, rewards: {}, ledger: {} })
    const s = createStore({ version: 1, todos: {}, events: {} }, { now })
    const rw = s.addReward({ name: ' Movie night ', cost: 120 })
    expect(rw).toMatchObject({ name: 'Movie night', cost: 120 })
    expect(() => s.addReward({ name: 'x', cost: 0 })).toThrow()
    s.putReward({ ...rw, name: 'Pizza' })
    expect(s.getDoc().rewards[rw.id].name).toBe('Pizza')
    const l = s.addLedger({ kind: 'reward', cost: 120, at: '2026-12-23', ref: rw.id, label: 'Pizza' })
    expect(s.getDoc().ledger[l.id]).toMatchObject({ kind: 'reward', cost: 120, at: '2026-12-23', ref: rw.id })
    expect(() => s.addLedger({ kind: 'nope', cost: 1, at: '2026-12-23' })).toThrow()
    s.deleteLedger(l.id)
    expect(s.getDoc().ledger[l.id].deleted).toBe(true)
    s.deleteReward(rw.id)
    expect(s.getDoc().rewards[rw.id].deleted).toBe(true)
  })
})
