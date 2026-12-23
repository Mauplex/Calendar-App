import { instanceId, parseInstanceId, virtualInstance, routineInstancesOn, instanceFor, splitRoutine } from '../../src/model/routines.js'
import { createStore, effectivePlanned, effectiveStart, emptyDoc } from '../../src/model/store.js'

const daily = { id: 'R', name: 'Review notes', hours: 0.5, repeat: { kind: 'daily', days: [] }, from: '2026-12-20', until: null, auto: true, updatedAt: 1 }
const weekdays = { ...daily, id: 'W', name: 'Practice drills', hours: 0.75, repeat: { kind: 'weekdays', days: [] } }
const doc = (routines, todos = {}) => ({ ...emptyDoc(), routines: Object.fromEntries(routines.map((r) => [r.id, r])), todos })

test('instance ids are deterministic and parse back', () => {
  expect(instanceId('R', '2026-12-22')).toBe('r:R@2026-12-22')
  expect(parseInstanceId('r:R@2026-12-22')).toEqual({ routineId: 'R', date: '2026-12-22' })
  expect(parseInstanceId('plain-uuid')).toBe(null)
})

test('virtual instance is a to-do-like object fixed to its day', () => {
  expect(virtualInstance(daily, '2026-12-22')).toEqual({
    id: 'r:R@2026-12-22', routineId: 'R', date: '2026-12-22', name: 'Review notes', hours: 0.5,
    due: '2026-12-22', planned: '2026-12-22', start: null, done: false, virtual: true,
  })
})

test('instances follow the repeat rule, from and until; deleted routines have none', () => {
  const d = doc([daily, weekdays, { ...daily, id: 'X', deleted: true }, { ...daily, id: 'U', until: '2026-12-21' }])
  expect(routineInstancesOn(d, '2026-12-19').map((i) => i.routineId)).toEqual([]) // before from
  expect(routineInstancesOn(d, '2026-12-20').map((i) => i.routineId).sort()).toEqual(['R', 'U']) // Sunday
  expect(routineInstancesOn(d, '2026-12-22').map((i) => i.routineId).sort()).toEqual(['R', 'W']) // Tuesday, U ended
})

test('an override replaces the virtual instance; a tombstone hides that day only', () => {
  const ov = { ...virtualInstance(daily, '2026-12-22'), done: true, start: 600, updatedAt: 5 }
  delete ov.virtual
  const gone = { id: 'r:R@2026-12-23', routineId: 'R', date: '2026-12-23', deleted: true, updatedAt: 6 }
  const d = doc([daily], { [ov.id]: ov, [gone.id]: gone })
  expect(routineInstancesOn(d, '2026-12-22')).toEqual([ov])
  expect(routineInstancesOn(d, '2026-12-23')).toEqual([])
  expect(routineInstancesOn(d, '2026-12-24')).toHaveLength(1)
  expect(instanceFor(d, 'r:R@2026-12-22')).toEqual(ov)
  expect(instanceFor(d, 'r:R@2026-12-23')).toBe(null)
  expect(instanceFor(d, 'r:R@2026-12-19')).toBe(null) // before from
  expect(instanceFor(d, 'r:R@2026-12-24').virtual).toBe(true)
})

test('old docs without routines have no instances', () => {
  const old = { version: 1, todos: {}, events: {}, exceptions: {} }
  expect(routineInstancesOn(old, '2026-12-22')).toEqual([])
  expect(createStore(old).todosFor('2026-12-22', '2026-12-22')).toEqual([])
})

test('routine instances never roll forward: a missed one stays on its day', () => {
  const inst = virtualInstance(daily, '2026-12-20')
  expect(effectivePlanned(inst, '2026-12-23')).toBe('2026-12-20')
  expect(effectivePlanned({ ...inst, start: 600 }, '2026-12-23')).toBe('2026-12-20')
  expect(effectiveStart({ ...inst, start: 600 }, '2026-12-23')).toBe(600)
  const s = createStore(doc([daily]))
  expect(s.todosFor('2026-12-23', '2026-12-23').map((t) => t.id)).toEqual(['r:R@2026-12-23'])
  expect(s.todosFor('2026-12-21', '2026-12-23').map((t) => t.id)).toEqual(['r:R@2026-12-21'])
})

let t = 100
const now = () => ++t

test('store: addRoutine, putRoutine, deleteRoutine, routineFor', () => {
  const s = createStore(undefined, { now })
  const r = s.addRoutine({ name: 'Review notes', hours: 0.5, repeat: { kind: 'daily', days: [] }, from: '2026-12-20', auto: true })
  expect(r).toMatchObject({ name: 'Review notes', until: null, auto: true })
  expect(s.routineFor(r.id)).toEqual(r)
  expect(() => s.addRoutine({ name: '', hours: 1, repeat: { kind: 'daily', days: [] }, from: '2026-12-20' })).toThrow('name required')
  s.putRoutine({ ...r, name: 'Notes' })
  expect(s.routineFor(r.id).name).toBe('Notes')
  expect(s.routineFor(r.id).updatedAt).toBeGreaterThan(r.updatedAt)
  s.deleteRoutine(r.id)
  expect(s.routineFor(r.id)).toBe(null)
  expect(s.getDoc().routines[r.id].deleted).toBe(true)
  expect(s.todosFor('2026-12-22', '2026-12-22')).toEqual([])
})

test('store: todosFor mixes real to-dos and that day\'s instances, placed first', () => {
  const s = createStore(doc([daily]), { now })
  const a = s.addTodo({ name: 'Apple', hours: 1, due: '2026-12-25', planned: '2026-12-22', start: 900 })
  s.updateTodo('r:R@2026-12-22', { start: 540 }, '2026-12-22')
  expect(s.todosFor('2026-12-22', '2026-12-22').map((x) => x.id)).toEqual(['r:R@2026-12-22', a.id])
})

test('store: changing an instance writes an override with the same id; only that day changes', () => {
  const s = createStore(doc([daily]), { now })
  expect(s.getTodo('r:R@2026-12-22').virtual).toBe(true)
  s.updateTodo('r:R@2026-12-22', { done: true }, '2026-12-22')
  const ov = s.getDoc().todos['r:R@2026-12-22']
  expect(ov).toMatchObject({ id: 'r:R@2026-12-22', routineId: 'R', date: '2026-12-22', done: true, planned: '2026-12-22' })
  expect(ov.virtual).toBeUndefined()
  expect(s.getTodo('r:R@2026-12-23').done).toBe(false)
  // A past instance keeps its day (no roll forward) when edited later.
  s.updateTodo('r:R@2026-12-20', { name: 'Old notes' }, '2026-12-23')
  expect(s.getDoc().todos['r:R@2026-12-20']).toMatchObject({ planned: '2026-12-20', name: 'Old notes' })
  expect(() => s.updateTodo('r:R@2026-12-19', { done: true }, '2026-12-23')).toThrow()
})

test('store: deleting an instance tombstones that day only, even when it was virtual', () => {
  const s = createStore(doc([daily]), { now })
  s.deleteTodo('r:R@2026-12-22')
  expect(s.getDoc().todos['r:R@2026-12-22']).toMatchObject({ deleted: true, routineId: 'R', date: '2026-12-22' })
  expect(s.todosFor('2026-12-22', '2026-12-22')).toEqual([])
  expect(s.todosFor('2026-12-23', '2026-12-22')).toHaveLength(1)
  expect(() => s.updateTodo('r:R@2026-12-22', { done: true }, '2026-12-22')).toThrow()
})

test('store: moving an instance to another day makes a standalone to-do and tombstones the instance', () => {
  const s = createStore(doc([daily]), { now })
  s.updateTodo('r:R@2026-12-22', { done: false, start: 600 }, '2026-12-22')
  const moved = s.updateTodo('r:R@2026-12-22', { planned: '2026-12-24', start: null }, '2026-12-22')
  expect(moved.id).not.toBe('r:R@2026-12-22')
  expect(moved).toMatchObject({ name: 'Review notes', hours: 0.5, planned: '2026-12-24', due: '2026-12-24', start: null, done: false })
  expect(moved.routineId).toBeUndefined()
  expect(moved.date).toBeUndefined()
  expect(s.getDoc().todos['r:R@2026-12-22'].deleted).toBe(true)
  expect(s.todosFor('2026-12-22', '2026-12-22')).toEqual([])
  expect(s.todosFor('2026-12-24', '2026-12-22').map((x) => x.id).sort()).toEqual([moved.id, 'r:R@2026-12-24'].sort())
})

test('two devices making the same change to a virtual instance agree (same id)', () => {
  const a = createStore(doc([daily]), { now })
  const b = createStore(doc([daily]), { now })
  a.updateTodo('r:R@2026-12-22', { done: true }, '2026-12-22')
  b.updateTodo('r:R@2026-12-22', { start: 600 }, '2026-12-22')
  expect(Object.keys(a.getDoc().todos)).toEqual(Object.keys(b.getDoc().todos))
})

// Splitting "this day and later"
const ov = (routine, date, extra) => {
  const v = { ...virtualInstance(routine, date), ...extra, updatedAt: 3 }
  delete v.virtual
  return v
}

test('split: old routine ends the day before; new one starts that day with the changes', () => {
  const done = ov(daily, '2026-12-21', { done: true })
  const later = ov(daily, '2026-12-24', { done: true, start: 600 })
  const skipped = { id: 'r:R@2026-12-25', routineId: 'R', date: '2026-12-25', deleted: true, updatedAt: 3 }
  const d = doc([daily], { [done.id]: done, [later.id]: later, [skipped.id]: skipped })
  const r = splitRoutine(d, daily, '2026-12-22', { name: 'Review', hours: 1 }, 9)
  const [oldR, newR] = r.routines
  expect(oldR).toMatchObject({ id: 'R', until: '2026-12-21', name: 'Review notes', updatedAt: 9 })
  expect(newR).toMatchObject({ name: 'Review', hours: 1, from: '2026-12-22', until: null, auto: true, updatedAt: 9 })
  expect(newR.id).not.toBe('R')
  const out = Object.fromEntries(r.todos.map((x) => [x.id, x]))
  // The past keeps its override; later ones move to the new routine with its name and hours.
  expect(out[done.id]).toBeUndefined()
  expect(out[later.id]).toMatchObject({ deleted: true })
  expect(out[skipped.id]).toBeUndefined() // already a tombstone
  expect(out[`r:${newR.id}@2026-12-24`]).toMatchObject({ routineId: newR.id, date: '2026-12-24', done: true, start: 600, name: 'Review', hours: 1 })
  expect(out[`r:${newR.id}@2026-12-25`]).toMatchObject({ deleted: true, routineId: newR.id })
  const after = doc(r.routines, { ...d.todos, ...out })
  expect(routineInstancesOn(after, '2026-12-21')[0]).toMatchObject({ name: 'Review notes', done: true })
  expect(routineInstancesOn(after, '2026-12-23')[0]).toMatchObject({ name: 'Review', hours: 1, routineId: newR.id })
  expect(routineInstancesOn(after, '2026-12-25')).toEqual([])
})

test('split on or before the first day edits the routine in place and updates its overrides', () => {
  const first = ov(daily, '2026-12-20', { done: true })
  const sat = ov(daily, '2026-12-26', { done: true })
  const d = doc([daily], { [first.id]: first, [sat.id]: sat })
  const r = splitRoutine(d, daily, '2026-12-20', { name: 'Notes', repeat: { kind: 'weekdays', days: [] } }, 9)
  expect(r.routines).toEqual([{ ...daily, name: 'Notes', repeat: { kind: 'weekdays', days: [] }, updatedAt: 9 }])
  const out = Object.fromEntries(r.todos.map((x) => [x.id, x]))
  expect(out[first.id]).toMatchObject({ deleted: true }) // Sunday is no longer a day of the routine
  expect(out[sat.id]).toMatchObject({ deleted: true })
})
