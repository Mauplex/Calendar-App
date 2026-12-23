import { createStore, emptyDoc } from '../../src/model/store.js'
import { saveRoutineInstanceEdit, deleteRoutineInstance, saveRoutineFromToday, deleteRoutineFromToday } from '../../src/model/routineEdits.js'

const TODAY = '2026-12-23' // Wednesday
const daily = { id: 'R', name: 'Review notes', hours: 0.5, repeat: { kind: 'daily', days: [] }, from: '2026-12-20', until: null, auto: true, updatedAt: 1 }
let t = 100
const now = () => ++t
const mk = (routines = [daily]) => createStore({ ...emptyDoc(), routines: Object.fromEntries(routines.map((r) => [r.id, r])) }, { now })
const live = (s) => Object.values(s.getDoc().routines).filter((r) => !r.deleted)
const names = (s, day) => s.todosFor(day, TODAY).map((x) => x.name)

test('this day only: an override for that day', () => {
  const s = mk()
  const inst = s.getTodo('r:R@2026-12-23')
  expect(saveRoutineInstanceEdit(s, inst, { name: 'Notes', hours: 1, done: true, repeat: daily.repeat, auto: true }, 'day', TODAY, 9)).toBe(true)
  expect(s.getDoc().todos[inst.id]).toMatchObject({ name: 'Notes', hours: 1, done: true })
  expect(names(s, '2026-12-24')).toEqual(['Review notes'])
  expect(live(s)).toHaveLength(1)
})

test('this day only with another planned day moves it out as a standalone to-do', () => {
  const s = mk()
  saveRoutineInstanceEdit(s, s.getTodo('r:R@2026-12-23'), { name: 'Review notes', hours: 0.5, done: false, planned: '2026-12-26' }, 'day', TODAY, 9)
  expect(names(s, '2026-12-23')).toEqual([])
  expect(s.todosFor('2026-12-26', TODAY).filter((x) => !x.routineId).map((x) => x.name)).toEqual(['Review notes'])
})

test('this day and later splits the routine; earlier days keep the old values', () => {
  const s = mk()
  saveRoutineInstanceEdit(s, s.getTodo('r:R@2026-12-23'), { name: 'Notes', hours: 1, repeat: { kind: 'weekdays', days: [] }, auto: false }, 'later', TODAY, 9)
  expect(live(s)).toHaveLength(2)
  expect(names(s, '2026-12-22')).toEqual(['Review notes'])
  expect(s.todosFor('2026-12-23', TODAY)[0]).toMatchObject({ name: 'Notes', hours: 1 })
  expect(names(s, '2026-12-26')).toEqual([]) // Saturday: weekdays now
  expect(s.routineFor(s.todosFor('2026-12-23', TODAY)[0].routineId).auto).toBe(false)
})

test('this day and later with nothing changed writes nothing', () => {
  const s = mk()
  const before = s.getDoc()
  saveRoutineInstanceEdit(s, s.getTodo('r:R@2026-12-23'), { name: 'Review notes', hours: 0.5, repeat: { kind: 'daily', days: [] }, auto: true }, 'later', TODAY, 9)
  expect(s.getDoc()).toBe(before)
})

test('delete this day only, or this day and later', () => {
  const s = mk()
  deleteRoutineInstance(s, s.getTodo('r:R@2026-12-23'), 'day', 9)
  expect(names(s, '2026-12-23')).toEqual([])
  expect(names(s, '2026-12-24')).toEqual(['Review notes'])
  deleteRoutineInstance(s, s.getTodo('r:R@2026-12-25'), 'later', 9)
  expect(names(s, '2026-12-24')).toEqual(['Review notes'])
  expect(names(s, '2026-12-25')).toEqual([])
  expect(s.routineFor('R').until).toBe('2026-12-24')
  deleteRoutineInstance(s, s.getTodo('r:R@2026-12-20'), 'later', 9) // its first day: the whole routine goes
  expect(s.routineFor('R')).toBe(null)
})

test('a deleted routine or instance reports false and writes nothing', () => {
  const s = mk()
  const inst = s.getTodo('r:R@2026-12-23')
  s.deleteRoutine('R')
  const before = s.getDoc()
  expect(saveRoutineInstanceEdit(s, inst, { name: 'X', hours: 1 }, 'day', TODAY, 9)).toBe(false)
  expect(deleteRoutineInstance(s, inst, 'later', 9)).toBe(false)
  expect(s.getDoc()).toBe(before)
})

test('schedule edits apply from today on; a routine that has not started is changed in place', () => {
  const s = mk([daily, { ...daily, id: 'F', name: 'Future', from: '2027-01-04' }])
  saveRoutineFromToday(s, s.routineFor('R'), { name: 'Notes', hours: 0.5, repeat: daily.repeat, auto: true }, TODAY, 9)
  expect(names(s, '2026-12-22')).toContain('Review notes')
  expect(names(s, TODAY)).toContain('Notes')
  saveRoutineFromToday(s, s.routineFor('F'), { name: 'Later', hours: 1, repeat: daily.repeat, auto: true }, TODAY, 9)
  expect(s.routineFor('F')).toMatchObject({ name: 'Later', hours: 1, from: '2027-01-04' })
  deleteRoutineFromToday(s, s.routineFor('F'), TODAY, 9)
  expect(s.routineFor('F')).toBe(null)
  const current = live(s).find((r) => r.name === 'Notes')
  deleteRoutineFromToday(s, current, TODAY, 9)
  expect(s.routineFor(current.id)).toBe(null) // it started today
  expect(names(s, TODAY)).toEqual([])
  expect(names(s, '2026-12-22')).toEqual(['Review notes'])
})
