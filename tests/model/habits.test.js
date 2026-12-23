import { habitsOf, habitsOn, checkId, isChecked, routineStatus, routineComplete, reorderHabits, routinePartAt } from '../../src/model/habits.js'
import { createStore, emptyDoc } from '../../src/model/store.js'

const D = '2026-12-23'
let t = 100
const now = () => ++t
const h = (id, part, order, over = {}) => ({ id, name: id.toUpperCase(), part, order, updatedAt: 1, ...over })
const doc = (habits, checks = []) => ({
  ...emptyDoc(),
  habits: Object.fromEntries(habits.map((x) => [x.id, x])),
  habitChecks: Object.fromEntries(checks.map((c) => [c.id, c])),
})

test('habitsOf: live habits of a part by order (id breaks ties); old docs have none', () => {
  const d = doc([h('b', 'morning', 1), h('a', 'morning', 1), h('c', 'morning', 0), h('n', 'night', 0), h('x', 'morning', 0, { deleted: true })])
  expect(habitsOf(d, 'morning').map((x) => x.id)).toEqual(['c', 'a', 'b'])
  expect(habitsOf(d, 'night').map((x) => x.id)).toEqual(['n'])
  expect(habitsOf({ version: 1, todos: {}, events: {} }, 'morning')).toEqual([])
})

test('habitsOn leaves out habits added after that day', () => {
  const d = doc([h('a', 'morning', 0), h('b', 'morning', 1, { since: D })])
  expect(habitsOn(d, 'morning', '2026-12-22').map((x) => x.id)).toEqual(['a'])
  expect(habitsOn(d, 'morning', D).map((x) => x.id)).toEqual(['a', 'b'])
})

test('checks: deterministic id, done flag, tombstones', () => {
  expect(checkId('a', D)).toBe(`a@${D}`)
  const d = doc([h('a', 'morning', 0), h('b', 'morning', 1)], [
    { id: checkId('a', D), habitId: 'a', date: D, done: true, updatedAt: 1 },
    { id: checkId('b', D), habitId: 'b', date: D, done: false, updatedAt: 1 },
  ])
  expect(isChecked(d, 'a', D)).toBe(true)
  expect(isChecked(d, 'b', D)).toBe(false)
  expect(isChecked(d, 'a', '2026-12-22')).toBe(false)
  expect(routineStatus(d, 'morning', D)).toMatchObject({ done: 1, total: 2, complete: false })
  expect(routineComplete(d, 'morning', D)).toBe(false)
  expect(routineStatus(d, 'night', D)).toMatchObject({ done: 0, total: 0, complete: false })
})

test('reorderHabits renumbers the part and returns only changed habits', () => {
  const list = [h('a', 'morning', 0), h('b', 'morning', 0), h('c', 'morning', 5)]
  expect(reorderHabits(list, 'c', -1)).toEqual([{ id: 'c', order: 1 }, { id: 'b', order: 2 }])
  expect(reorderHabits(list, 'a', -1)).toEqual([{ id: 'b', order: 1 }, { id: 'c', order: 2 }])
  expect(reorderHabits(list, 'c', 1)).toEqual([{ id: 'b', order: 1 }, { id: 'c', order: 2 }])
})

test('routinePartAt: Morning before noon, Night from 6 PM, else none', () => {
  expect(routinePartAt(0)).toBe('morning')
  expect(routinePartAt(11 * 60 + 59)).toBe('morning')
  expect(routinePartAt(12 * 60)).toBe(null)
  expect(routinePartAt(18 * 60)).toBe('night')
})

test('store: add, rename, move, delete habits; check and uncheck a day', () => {
  const s = createStore({ version: 1, todos: {}, events: {} }, { now })
  const a = s.addHabit({ name: ' Stretch ', part: 'morning' }, D)
  const b = s.addHabit({ name: 'Water', part: 'morning' }, D)
  expect(a).toMatchObject({ name: 'Stretch', part: 'morning', order: 0, since: D })
  expect(b.order).toBe(1)
  expect(() => s.addHabit({ name: ' ', part: 'morning' }, D)).toThrow()
  expect(() => s.addHabit({ name: 'x', part: 'noon' }, D)).toThrow()
  s.renameHabit(a.id, 'Stretch 10 min')
  s.moveHabit(b.id, -1)
  expect(habitsOf(s.getDoc(), 'morning').map((x) => x.name)).toEqual(['Water', 'Stretch 10 min'])
  s.setHabitCheck(a.id, D, true)
  expect(s.getDoc().habitChecks[checkId(a.id, D)]).toMatchObject({ habitId: a.id, date: D, done: true })
  s.setHabitCheck(a.id, D, false)
  expect(isChecked(s.getDoc(), a.id, D)).toBe(false)
  s.deleteHabit(b.id)
  expect(s.getDoc().habits[b.id].deleted).toBe(true)
  expect(habitsOf(s.getDoc(), 'morning').map((x) => x.id)).toEqual([a.id])
})
