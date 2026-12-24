import { weekTemplate, daysSummary, weeklyMinutes, nextOccurrence } from '../../src/ui/schedule.js'

const TODAY = '2026-12-23' // a Wednesday
const ev = (id, extra) => ({
  id, title: id, start: 540, end: 1020, repeat: { kind: 'weekdays', days: [] }, from: '2026-12-01', until: null, updatedAt: 1, ...extra,
})
const doc = (events, exceptions = {}) => ({ version: 1, todos: {}, events: Object.fromEntries(events.map((e) => [e.id, e])), exceptions })
const ids = (day) => day.map((b) => b.series.id)

describe('daysSummary', () => {
  test('daily, weekdays and the common chosen-day shapes', () => {
    expect(daysSummary({ kind: 'daily', days: [] })).toBe('Every day')
    expect(daysSummary({ kind: 'weekdays', days: [] })).toBe('Weekdays')
    expect(daysSummary({ kind: 'days', days: [1, 2, 3, 4, 5] })).toBe('Mon–Fri')
    expect(daysSummary({ kind: 'days', days: [0, 1, 2, 3, 4, 5, 6] })).toBe('Every day')
    expect(daysSummary({ kind: 'days', days: [5, 1, 3] })).toBe('Mon, Wed, Fri')
    expect(daysSummary({ kind: 'days', days: [6, 0] })).toBe('Sat & Sun')
    expect(daysSummary({ kind: 'days', days: [2, 4] })).toBe('Tue & Thu')
    expect(daysSummary({ kind: 'days', days: [6] })).toBe('Sat')
    expect(daysSummary({ kind: 'days', days: [1, 2, 3, 5] })).toBe('Mon–Wed, Fri')
    expect(daysSummary({ kind: 'days', days: [5, 6, 0] })).toBe('Fri–Sun')
  })
})

describe('weeklyMinutes', () => {
  test('length times the days it repeats on', () => {
    expect(weeklyMinutes(ev('w'))).toBe(5 * 480)
    expect(weeklyMinutes(ev('d', { repeat: { kind: 'daily', days: [] }, start: 600, end: 630 }))).toBe(7 * 30)
    expect(weeklyMinutes(ev('g', { repeat: { kind: 'days', days: [2, 4] }, start: 960, end: 1050 }))).toBe(180)
  })
})

describe('nextOccurrence', () => {
  test('first day on or after today (or the start, if later) it repeats, or null', () => {
    expect(nextOccurrence(ev('w'), TODAY)).toBe('2026-12-23')
    expect(nextOccurrence(ev('s', { repeat: { kind: 'days', days: [6] } }), TODAY)).toBe('2026-12-26')
    expect(nextOccurrence(ev('f', { from: '2027-01-11' }), TODAY)).toBe('2027-01-11')
    expect(nextOccurrence(ev('e', { repeat: { kind: 'days', days: [1] }, until: '2026-12-27' }), TODAY)).toBe(null)
  })
})

describe('weekTemplate', () => {
  test('places each series on the weekdays its rule gives, sorted by start, Sun..Sat', () => {
    const work = ev('Work')
    const focus = ev('fo', { kind: 'focus', title: 'To-do time', start: 1080, end: 1200 })
    const gym = ev('Gym', { repeat: { kind: 'days', days: [2, 4] }, start: 960, end: 1050 })
    const t = weekTemplate(doc([focus, gym, work]), TODAY)
    expect(t.days).toHaveLength(7)
    expect(ids(t.days[0])).toEqual([])
    expect(ids(t.days[1])).toEqual(['Work', 'fo'])
    expect(ids(t.days[2])).toEqual(['Work', 'Gym', 'fo'])
    expect(t.days[2][2]).toMatchObject({ start: 1080, end: 1200, kind: 'focus', title: 'Focus time' })
    expect(t.days[2][0]).toMatchObject({ kind: 'event', title: 'Work', date: '2026-12-29' })
    expect(t.series.map((s) => s.id)).toEqual(['Work', 'Gym', 'fo'])
    expect(t.totals).toEqual({ event: 5 * 480 + 180, focus: 5 * 120 })
  })

  test('single events, deleted and ended series are left out; future series are in', () => {
    const t = weekTemplate(doc([
      ev('once', { repeat: { kind: 'none', days: [] }, from: TODAY }),
      ev('gone', { deleted: true }),
      ev('ended', { until: '2026-12-22' }),
      ev('future', { from: '2027-02-01', repeat: { kind: 'days', days: [6] } }),
    ]), TODAY)
    expect(t.series.map((s) => s.id)).toEqual(['future'])
    expect(t.days[6][0].date).toBe('2027-02-06')
  })

  test('single-day changes are ignored', () => {
    const work = ev('Work')
    const ex = { id: 'Work@2026-12-24', eventId: 'Work', date: '2026-12-24', skip: true, updatedAt: 2 }
    const t = weekTemplate(doc([work], { [ex.id]: ex }), TODAY)
    expect(ids(t.days[4])).toEqual(['Work'])
  })

  test('a series split by "this day and later" shows the part active on each weekday\'s next date', () => {
    // Split on Mon Jan 4: the old part covers this week, the new part starts later.
    const old = ev('old', { title: 'Work', until: '2027-01-03' })
    const neu = ev('new', { title: 'Work', from: '2027-01-04', start: 600 })
    const t = weekTemplate(doc([old, neu]), TODAY)
    for (const d of [1, 2, 3, 4, 5]) expect(ids(t.days[d])).toEqual(['old'])
    expect(t.series.map((s) => s.id)).toEqual(['old'])
    // Split today: the new part only.
    const old2 = ev('old', { title: 'Work', until: '2026-12-22' })
    const neu2 = ev('new', { title: 'Work', from: TODAY, start: 600 })
    expect(ids(weekTemplate(doc([old2, neu2]), TODAY).days[1])).toEqual(['new'])
  })

  test('two different series that share a name on the same day both show', () => {
    const a = ev('a', { title: 'Work', start: 480, end: 720 })
    const b = ev('b', { title: 'Work', start: 960, end: 1200 })
    expect(ids(weekTemplate(doc([a, b]), TODAY).days[3])).toEqual(['a', 'b'])
  })
})

import { lanes } from '../../src/ui/schedule.js'
describe('lanes', () => {
  test('overlapping blocks in a day sit side by side; others take the full width', () => {
    const day = [{ start: 540, end: 1020 }, { start: 600, end: 660 }, { start: 1080, end: 1200 }]
    expect(lanes(day)).toEqual([{ lane: 0, of: 2 }, { lane: 1, of: 2 }, { lane: 0, of: 1 }])
    expect(lanes([{ start: 540, end: 600 }, { start: 600, end: 660 }])).toEqual([{ lane: 0, of: 1 }, { lane: 0, of: 1 }])
  })
})

import { scheduleRoutines, routineWeeklyMinutes } from '../../src/ui/schedule.js'
test('routines in the week: ones with days to come, by name; weekly minutes by rule', () => {
  const r = (id, name, extra) => ({ id, name, hours: 0.5, repeat: { kind: 'daily', days: [] }, from: '2026-12-01', until: null, auto: true, updatedAt: 1, ...extra })
  const doc = { version: 1, todos: {}, events: {}, routines: {
    a: r('a', 'Review notes'),
    b: r('b', 'Practice drills', { hours: 0.75, repeat: { kind: 'weekdays', days: [] } }),
    c: r('c', 'Gone', { deleted: true }),
    d: r('d', 'Ended', { until: '2026-12-22' }),
    e: r('e', 'Weekend only, ends Sunday', { repeat: { kind: 'days', days: [0, 6] }, until: '2026-12-25' }), // no weekend day left
    f: r('f', 'Starts later', { from: '2027-01-04' }),
  } }
  expect(scheduleRoutines(doc, '2026-12-23').map((x) => x.id)).toEqual(['b', 'a', 'f'])
  expect(scheduleRoutines({ version: 1, todos: {}, events: {} }, '2026-12-23')).toEqual([])
  expect(routineWeeklyMinutes(doc.routines.a)).toBe(210)
  expect(routineWeeklyMinutes(doc.routines.b)).toBe(225)
})

import { routinesForWeekday } from '../../src/ui/schedule.js'
import { autoPlaceRoutines } from '../../src/ui/timeline.js'
describe('routinesForWeekday', () => {
  const r = (id, name, extra) => ({ id, name, hours: 0.5, repeat: { kind: 'daily', days: [] }, from: '2026-12-01', until: null, auto: true, updatedAt: 1, ...extra })
  const docOf = (...rs) => ({ version: 1, todos: {}, events: {}, routines: Object.fromEntries(rs.map((x) => [x.id, x])) })
  const focus = { start: 1080, end: 1200, kind: 'focus' } // 6–8 PM
  const work = { start: 540, end: 1020, kind: 'event' }
  const names = (list) => list.map((p) => p.routine.name)

  test('only routines whose rule has a next date on that weekday; deleted, ended and not-yet-started handled', () => {
    const d = docOf(
      r('a', 'Daily'),
      r('b', 'Weekdays', { repeat: { kind: 'weekdays', days: [] } }),
      r('c', 'Sun', { repeat: { kind: 'days', days: [0] }, auto: false }),
      r('g', 'Gone', { deleted: true }),
      r('e', 'Ended', { until: '2026-12-22' }),
      r('m', 'Mon until Sun', { repeat: { kind: 'days', days: [1] }, until: '2026-12-27' }), // next Monday is the 28th
      r('f', 'From Jan', { from: '2027-01-04' }),
    )
    const sun = routinesForWeekday(d, 0, TODAY, [])
    expect(names([...sun.placed, ...sun.unplaced]).sort()).toEqual(['Daily', 'From Jan', 'Sun'])
    const mon = routinesForWeekday(d, 1, TODAY, [])
    expect(names([...mon.placed, ...mon.unplaced]).sort()).toEqual(['Daily', 'From Jan', 'Weekdays'])
    expect(routinesForWeekday({ version: 1, todos: {}, events: {} }, 3, TODAY, [focus])).toEqual({ placed: [], unplaced: [] })
  })

  test('a routine split "from a day on" shows once per weekday: the part on the earliest next date', () => {
    const d = docOf(
      r('old', 'Read', { until: '2026-12-25' }), // through Friday
      r('new', 'Read', { from: '2026-12-26', hours: 1 }),
    )
    expect(routinesForWeekday(d, 4, TODAY, []).unplaced.map((u) => u.routine.id)).toEqual(['old']) // Thu 24th
    expect(routinesForWeekday(d, 1, TODAY, []).unplaced.map((u) => u.routine.id)).toEqual(['new']) // Mon 28th
  })

  test('auto routines go in Focus time exactly as the day view places them; overflow and manual ones are unplaced', () => {
    const d = docOf(
      r('n', 'Review notes', { hours: 0.5, updatedAt: 1 }),
      r('p', 'Practice drills', { hours: 0.75, repeat: { kind: 'weekdays', days: [] }, updatedAt: 2 }),
      r('l', 'Laundry', { hours: 1, auto: false, updatedAt: 3 }),
      r('rd', 'Read', { hours: 1.5, updatedAt: 4 }),
    )
    const occ = [work, focus]
    const out = routinesForWeekday(d, 3, TODAY, occ)
    const expected = autoPlaceRoutines(occ, [], [
      { id: 'n', hours: 0.5, order: 1 }, { id: 'p', hours: 0.75, order: 2 }, { id: 'rd', hours: 1.5, order: 4 }])
    expect(out.placed.map((p) => [p.routine.id, p.start])).toEqual([...expected].sort((a, b) => a[1] - b[1]))
    expect(out.placed.map((p) => [p.routine.id, p.start])).toEqual([['n', 1080], ['p', 1110]])
    expect(out.unplaced.map((u) => [u.routine.id, u.reason])).toEqual([['l', 'manual'], ['rd', 'no-room']])
  })

  test('with no Focus time that weekday, auto routines are unplaced as no-focus', () => {
    const d = docOf(r('n', 'Review notes'), r('l', 'Laundry', { auto: false }))
    const out = routinesForWeekday(d, 0, TODAY, [work])
    expect(out.placed).toEqual([])
    expect(out.unplaced.map((u) => [u.routine.id, u.reason])).toEqual([['l', 'manual'], ['n', 'no-focus']])
  })
})
