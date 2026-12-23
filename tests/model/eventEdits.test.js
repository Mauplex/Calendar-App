import { createStore } from '../../src/model/store.js'
import { occurrencesOn } from '../../src/model/recurrence.js'
import { formValuesFor, saveEventEdit, deleteEventEdit } from '../../src/model/eventEdits.js'

let t = 1000
const now = () => ++t
const daily = { title: 'Work', start: 540, end: 1020, repeat: { kind: 'daily', days: [] }, from: '2026-12-01', until: null }
const setup = (fields = daily) => {
  const store = createStore(undefined, { now })
  const event = store.addEvent(fields)
  return { store, event }
}
const occ = (store, day) => occurrencesOn(store.getDoc(), day)
const form = (v) => ({ ...v, repeat: v.repeat, until: v.until ?? null })

test('formValuesFor prefills title, start and end from that day, not the series', () => {
  const { store, event } = setup()
  saveEventEdit(store, event, { title: 'Late shift', start: 600, end: 1080 }, 'day', '2026-12-24', 5)
  const v = formValuesFor(store.getDoc(), event, '2026-12-24')
  expect(v).toMatchObject({ id: event.id, title: 'Late shift', start: 600, end: 1080, repeat: daily.repeat })
  expect(formValuesFor(store.getDoc(), event, '2026-12-23')).toMatchObject({ title: 'Work', start: 540, end: 1020 })
})

test('saving a changed day again from its prefilled values keeps the day change', () => {
  const { store, event } = setup()
  saveEventEdit(store, event, { title: 'Work', start: 600, end: 1080 }, 'day', '2026-12-24', 5)
  const v = formValuesFor(store.getDoc(), event, '2026-12-24')
  saveEventEdit(store, event, form({ ...v, title: 'Inventory' }), 'day', '2026-12-24', 6)
  expect(occ(store, '2026-12-24')[0]).toMatchObject({ title: 'Inventory', start: 600, end: 1080 })
})

test('saving a day back to the series values removes the day change', () => {
  const { store, event } = setup()
  saveEventEdit(store, event, { title: 'Work', start: 600, end: 1020 }, 'day', '2026-12-24', 5)
  saveEventEdit(store, event, { title: 'Work', start: 540, end: 1020 }, 'day', '2026-12-24', 6)
  expect(occ(store, '2026-12-24')[0]).toMatchObject({ start: 540, isException: false })
})

test('saving an unchanged day with no day change writes nothing', () => {
  const { store, event } = setup()
  saveEventEdit(store, event, { title: 'Work', start: 540, end: 1020 }, 'day', '2026-12-24', 5)
  expect(store.getDoc().exceptions).toEqual({})
})

test('a new event starts on the occurrence date', () => {
  const store = createStore(undefined, { now })
  saveEventEdit(store, null, { ...daily, from: undefined, repeat: { kind: 'none', days: [] } }, undefined, '2026-12-22', 5)
  expect(occ(store, '2026-12-22')).toHaveLength(1)
  expect(occ(store, '2026-12-23')).toHaveLength(0)
})

test('a non-repeating event is edited in place', () => {
  const { store, event } = setup({ ...daily, repeat: { kind: 'none', days: [] }, from: '2026-12-22' })
  saveEventEdit(store, event, { title: 'Dentist', start: 600, end: 660, repeat: { kind: 'none', days: [] }, until: null }, undefined, '2026-12-22', 5)
  expect(store.getDoc().events[event.id]).toMatchObject({ title: 'Dentist', start: 600, from: '2026-12-22' })
})

test('this day and later splits the series; from the first day it replaces it', () => {
  const { store, event } = setup()
  saveEventEdit(store, event, { ...daily, start: 600 }, 'later', '2026-12-24', 5)
  expect(occ(store, '2026-12-23')[0].start).toBe(540)
  expect(occ(store, '2026-12-24')[0].start).toBe(600)
  expect(occ(store, '2026-12-24')).toHaveLength(1)
  const fresh = setup()
  saveEventEdit(fresh.store, fresh.event, { ...daily, start: 600 }, 'later', '2026-12-01', 5)
  expect(fresh.store.getDoc().events[fresh.event.id].deleted).toBe(true)
  expect(occ(fresh.store, '2026-12-01')).toMatchObject([{ start: 600 }])
})

test('delete: one-off, this day only, this day and later', () => {
  const one = setup({ ...daily, repeat: { kind: 'none', days: [] }, from: '2026-12-22' })
  deleteEventEdit(one.store, one.event, undefined, '2026-12-22', 5)
  expect(occ(one.store, '2026-12-22')).toEqual([])
  const { store, event } = setup()
  deleteEventEdit(store, event, 'day', '2026-12-24', 5)
  expect(occ(store, '2026-12-24')).toEqual([])
  expect(occ(store, '2026-12-25')).toHaveLength(1)
  deleteEventEdit(store, event, 'later', '2026-12-26', 6)
  expect(occ(store, '2026-12-25')).toHaveLength(1)
  expect(occ(store, '2026-12-26')).toEqual([])
})

test('saving or deleting an event that was deleted elsewhere returns false and writes nothing', () => {
  const { store, event } = setup()
  store.putEvent({ ...event, deleted: true })
  const before = store.getDoc()
  expect(saveEventEdit(store, event, { ...daily, start: 600 }, 'day', '2026-12-24', 5)).toBe(false)
  expect(deleteEventEdit(store, event, 'day', '2026-12-24', 5)).toBe(false)
  expect(store.getDoc()).toBe(before)
  expect(saveEventEdit(store, event, daily, undefined, '2026-12-24', 5)).toBe(false)
})

test('edits use the latest copy of the event, not the one the form opened with', () => {
  const { store, event } = setup({ ...daily, repeat: { kind: 'none', days: [] }, from: '2026-12-22' })
  store.putEvent({ ...store.getDoc().events[event.id], from: '2026-12-23' }) // synced from another device
  expect(saveEventEdit(store, event, { title: 'Job', start: 540, end: 1020, repeat: { kind: 'none', days: [] }, until: null }, undefined, '2026-12-22', 5)).toBe(true)
  expect(store.getDoc().events[event.id]).toMatchObject({ title: 'Job', from: '2026-12-23' })
})

// Schedule tab: changes apply from today on.
import { saveFromToday, deleteFromToday } from '../../src/model/eventEdits.js'
const TODAY = '2026-12-23'
const weekdays = { ...daily, repeat: { kind: 'weekdays', days: [] } }

test('saveFromToday splits at the next occurrence on or after today; the past is unchanged', () => {
  const { store, event } = setup({ ...weekdays, repeat: { kind: 'days', days: [6] } })
  expect(saveFromToday(store, event, { start: 600, end: 1080 }, TODAY, 5)).toBe(true)
  expect(occ(store, '2026-12-19')[0]).toMatchObject({ start: 540 })
  expect(occ(store, '2026-12-26')[0]).toMatchObject({ start: 600, end: 1080 })
  const live = Object.values(store.getDoc().events).filter((e) => !e.deleted)
  expect(live.map((e) => [e.from, e.until])).toEqual([['2026-12-01', '2026-12-25'], ['2026-12-26', null]])
})

test('saveFromToday edits a series that starts in the future in place', () => {
  const { store, event } = setup({ ...weekdays, from: '2027-01-11' })
  saveFromToday(store, event, { title: 'Spring classes' }, TODAY, 5)
  const live = Object.values(store.getDoc().events).filter((e) => !e.deleted)
  expect(live).toHaveLength(1)
  expect(live[0]).toMatchObject({ id: event.id, title: 'Spring classes', from: '2027-01-11' })
})

test('deleteFromToday ends the series before its next occurrence, or deletes a future one', () => {
  const { store, event } = setup(weekdays)
  deleteFromToday(store, event, TODAY, 5)
  expect(occ(store, '2026-12-22')).toHaveLength(1)
  expect(occ(store, TODAY)).toHaveLength(0)
  const f = setup({ ...weekdays, from: '2027-01-11' })
  deleteFromToday(f.store, f.event, TODAY, 5)
  expect(f.store.getDoc().events[f.event.id].deleted).toBe(true)
})

test('from-today edits return false when the series is gone', () => {
  const { store, event } = setup(weekdays)
  store.putEvent({ ...store.getDoc().events[event.id], deleted: true })
  expect(saveFromToday(store, event, { start: 600 }, TODAY, 5)).toBe(false)
  expect(deleteFromToday(store, event, TODAY, 5)).toBe(false)
})

test('saveFromToday with nothing changed writes nothing', () => {
  const { store, event } = setup(weekdays)
  const before = store.getDoc()
  expect(saveFromToday(store, event, { kind: undefined, title: 'Work', start: 540, end: 1020, repeat: { kind: 'weekdays', days: [] }, until: null }, TODAY, 5)).toBe(true)
  expect(store.getDoc()).toBe(before)
})
