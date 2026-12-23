import { occursOn, occurrencesOn, editThisDay, skipThisDay, editThisAndLater, deleteThisAndLater } from '../../src/model/recurrence.js'
const work = { id: 'w', title: 'Work', start: 540, end: 1020, repeat: { kind: 'daily', days: [] }, from: '2026-12-01', until: null, updatedAt: 1 }
const doc = (events, exceptions = {}) => ({ version: 1, todos: {}, events: Object.fromEntries(events.map(e => [e.id, e])), exceptions })
test('daily occurs every day from start', () => { expect(occursOn(work, '2026-12-20')).toBe(true); expect(occursOn(work, '2026-11-30')).toBe(false) })
test('weekdays skips Sat/Sun', () => { const e = { ...work, repeat: { kind: 'weekdays', days: [] } }; expect(occursOn(e, '2026-12-19')).toBe(false); expect(occursOn(e, '2026-12-21')).toBe(true) })
test('chosen days', () => { const e = { ...work, repeat: { kind: 'days', days: [1,3,5] } }; expect(occursOn(e, '2026-12-23')).toBe(true); expect(occursOn(e, '2026-12-22')).toBe(false) })
test('none occurs only on from', () => { const e = { ...work, repeat: { kind: 'none', days: [] }, from: '2026-12-20' }; expect(occursOn(e, '2026-12-20')).toBe(true); expect(occursOn(e, '2026-12-21')).toBe(false) })
test('skip removes one day', () => { const x = skipThisDay(work, '2026-12-25', 2); expect(occurrencesOn(doc([work], { [x.id]: x }), '2026-12-25')).toEqual([]) })
test('edit one day overrides time', () => { const x = editThisDay(work, '2026-12-24', { start: 480, end: 720 }, 2); const [o] = occurrencesOn(doc([work], { [x.id]: x }), '2026-12-24'); expect(o).toMatchObject({ start: 480, end: 720, isException: true }) })
test('this day and later keeps the past unchanged', () => {
  const x = editThisDay(work, '2027-01-12', { title: 'Inventory' }, 2)
  const r = editThisAndLater(doc([work], { [x.id]: x }), work, '2027-01-10', { start: 600, end: 1080 }, 3)
  const d = doc([r.oldEvent, r.newEvent], Object.fromEntries(r.exceptions.map(e => [e.id, e])))
  expect(occurrencesOn(d, '2027-01-09')[0]).toMatchObject({ start: 540, end: 1020 })
  expect(occurrencesOn(d, '2027-01-10')[0]).toMatchObject({ start: 600, end: 1080 })
  expect(occurrencesOn(d, '2027-01-12')[0]).toMatchObject({ title: 'Inventory' })
})
test('delete this and later ends the series', () => { const e = deleteThisAndLater(work, '2027-01-01', 2); expect(e.until).toBe('2026-12-31') })

test('this day and later drops an existing change on the split day instead of carrying it over', () => {
  const x = editThisDay(work, '2027-01-10', { start: 480, end: 720 }, 2)
  const r = editThisAndLater(doc([work], { [x.id]: x }), work, '2027-01-10', { title: 'Shift', start: 600, end: 1080 }, 3)
  expect(r.exceptions).toEqual([{ ...x, deleted: true, updatedAt: 3 }])
  const d = doc([r.oldEvent, r.newEvent], Object.fromEntries(r.exceptions.map(e => [e.id, e])))
  expect(occurrencesOn(d, '2027-01-10')[0]).toMatchObject({ title: 'Shift', start: 600, end: 1080, isException: false })
})

test('edit one day stores only the fields that differ from the series', () => {
  const x = editThisDay(work, '2026-12-24', { title: 'Work', start: 480, end: 1020 }, 2)
  expect(x).toEqual({ id: 'w@2026-12-24', eventId: 'w', date: '2026-12-24', skip: false, start: 480, updatedAt: 2 })
  // A later series-wide title change still reaches that day.
  const renamed = { ...work, title: 'Job' }
  expect(occurrencesOn(doc([renamed], { [x.id]: x }), '2026-12-24')[0]).toMatchObject({ title: 'Job', start: 480, end: 1020 })
})

test('edit one day with nothing different tombstones the day change', () => {
  const x = editThisDay(work, '2026-12-24', { title: 'Work', start: 540, end: 1020 }, 2)
  expect(x).toMatchObject({ id: 'w@2026-12-24', deleted: true, updatedAt: 2 })
  expect(occurrencesOn(doc([work], { [x.id]: x }), '2026-12-24')[0]).toMatchObject({ start: 540, isException: false })
})

test('occurrences carry the series kind; old events without kind are ordinary events', () => {
  const focus = { ...work, id: 'f', title: 'Focus time', start: 1080, end: 1200, kind: 'focus' }
  const x = editThisDay(focus, '2026-12-24', { start: 1110 }, 2)
  const d = doc([work, focus], { [x.id]: x })
  const [w, f] = occurrencesOn(d, '2026-12-24')
  expect(w.kind).toBe('event')
  expect(f).toMatchObject({ kind: 'focus', start: 1110, isException: true })
  expect(occurrencesOn(d, '2026-12-23')[1].kind).toBe('focus')
})

test('a day change cannot change the kind; this day and later can', () => {
  const x = editThisDay(work, '2026-12-24', { kind: 'focus' }, 2)
  expect(x.deleted).toBe(true)
  const r = editThisAndLater(doc([work]), work, '2027-01-10', { kind: 'focus' }, 3)
  const d = doc([r.oldEvent, r.newEvent])
  expect(occurrencesOn(d, '2027-01-09')[0].kind).toBe('event')
  expect(occurrencesOn(d, '2027-01-10')[0].kind).toBe('focus')
})

import { displayTitle } from '../../src/model/recurrence.js'
test('displayTitle: Focus time blocks titled blank or the old "To-do time" show as Focus time', () => {
  expect(displayTitle({ kind: 'focus', title: 'To-do time' })).toBe('Focus time')
  expect(displayTitle({ kind: 'focus', title: '' })).toBe('Focus time')
  expect(displayTitle({ kind: 'focus', title: 'Study' })).toBe('Study')
  expect(displayTitle({ kind: 'event', title: 'To-do time' })).toBe('To-do time')
})
