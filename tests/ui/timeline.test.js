import { snap, pxToMinutes, minutesToPx, overlaps, daySummary, focusCapacity, capacityText, fillFocusBlock } from '../../src/ui/timeline.js'

test('snap', () => { expect(snap(1052)).toBe(1050); expect(snap(1058)).toBe(1065) })
test('px and minutes convert at 44 px per hour', () => {
  expect(minutesToPx(1080, 44)).toBe(792)
  expect(pxToMinutes(792, 44)).toBe(1080)
})
test('overlap flags clashing blocks, touching blocks do not overlap', () => {
  const ids = overlaps([{ id: 'ev', start: 540, end: 1020 }, { id: 't', start: 960, end: 1080 }, { id: 'u', start: 1080, end: 1140 }])
  expect([...ids].sort()).toEqual(['ev', 't'])
})
test('summary', () => {
  const s = daySummary([{ start: 540, end: 1020 }], [{ hours: 1, start: 1050 }, { hours: 3, start: 1140 }, { hours: 1.5, start: null }])
  expect(s).toEqual({ eventHours: 8, focusHours: 0, focusFreeHours: 0, todoHours: 5.5, placedHours: 4, freeAfter: 1320 })
})
test('summary of an empty day has no free-after', () => {
  expect(daySummary([], [{ hours: 2, start: null }])).toEqual({ eventHours: 0, focusHours: 0, focusFreeHours: 0, todoHours: 2, placedHours: 0, freeAfter: null })
})

// Focus time blocks
const block = { start: 1080, end: 1200 } // 6-8 PM
const T = '2026-12-20'

test('summary: Focus time is counted apart from events, with its free time; it counts for Free after', () => {
  const s = daySummary(
    [{ start: 540, end: 1020, kind: 'event' }, { start: 1080, end: 1200, kind: 'focus' }],
    [{ hours: 0.75, start: 1080 }, { hours: 2, start: null }],
  )
  expect(s).toEqual({ eventHours: 8, focusHours: 2, focusFreeHours: 1.25, todoHours: 2.75, placedHours: 0.75, freeAfter: 1200 })
})

test('capacity: overlapping to-dos count in full; free, Full and over', () => {
  expect(focusCapacity(block, [{ start: 1080, end: 1125 }, { start: 600, end: 660 }])).toBe(75)
  expect(focusCapacity(block, [{ start: 1080, end: 1200 }])).toBe(0)
  expect(focusCapacity(block, [{ start: 1170, end: 1230 }, { start: 1080, end: 1170 }])).toBe(-30)
  expect(focusCapacity(block, [{ start: 1200, end: 1260 }])).toBe(120) // only touches the end
  expect(capacityText(75)).toBe('1h 15m free')
  expect(capacityText(0)).toBe('Full')
  expect(capacityText(-30)).toBe('30m over')
})

const todo = (id, hours, due, extra = {}) => ({ id, name: id, hours, due, ...extra })

test('fill: most urgent due first, then shortest first, packed from the block start', () => {
  const out = fillFocusBlock(block, [], [
    todo('later', 0.5, '2026-12-30'),
    todo('soon-long', 1, '2026-12-21'),
    todo('soon-short', 0.25, '2026-12-21'),
  ], T)
  expect(out).toEqual([
    { id: 'soon-short', start: 1080 },
    { id: 'soon-long', start: 1095 },
    { id: 'later', start: 1155 },
  ])
})

test('fill: works around placed to-dos, never overlaps them, never runs past the block end', () => {
  const placed = [{ start: 1110, end: 1140 }] // 6:30-7:00 taken
  const out = fillFocusBlock(block, placed, [
    todo('a', 1, '2026-12-21'), // only fits after 7:00
    todo('b', 0.5, '2026-12-22'), // 6:00-6:30 gap
    todo('c', 0.5, '2026-12-23'), // nothing left
  ], T)
  expect(out).toEqual([{ id: 'a', start: 1140 }, { id: 'b', start: 1080 }])
})

test('fill: starts on 15-minute boundaries and skips what does not fit, trying smaller ones after', () => {
  const odd = { start: 1085, end: 1200 }
  const out = fillFocusBlock(odd, [], [todo('big', 2, '2026-12-21'), todo('small', 0.5, '2026-12-25')], T)
  expect(out).toEqual([{ id: 'small', start: 1095 }])
})

test('fill: done to-dos are left alone, and nothing fitting gives []', () => {
  expect(fillFocusBlock(block, [], [todo('d', 0.5, '2026-12-21', { done: true })], T)).toEqual([])
  expect(fillFocusBlock(block, [{ start: 1080, end: 1200 }], [todo('x', 0.25, '2026-12-21')], T)).toEqual([])
  expect(fillFocusBlock(block, [], [todo('x', 3, '2026-12-21')], T)).toEqual([])
})

// Auto-scheduling routine instances into Focus time
import { autoPlaceRoutines } from '../../src/ui/timeline.js'
const focus = (start, end) => ({ start, end, kind: 'focus' })
const event = (start, end) => ({ start, end, kind: 'event' })
const inst = (id, hours, order) => ({ id, hours, order })

test('auto: routines go into Focus time by routine order, then shortest, packed from the start', () => {
  const m = autoPlaceRoutines([focus(1080, 1200)], [], [inst('b', 0.75, 2), inst('a', 0.5, 1), inst('c', 0.25, 2)])
  expect([...m]).toEqual([['a', 1080], ['c', 1110], ['b', 1125]])
})

test('auto: works around manually placed to-dos and ordinary events, and never overlaps them', () => {
  const m = autoPlaceRoutines(
    [focus(1080, 1200), event(1140, 1170)],
    [{ start: 1080, end: 1110 }],
    [inst('a', 0.5, 1), inst('b', 0.5, 2)],
  )
  expect([...m]).toEqual([['a', 1110], ['b', 1170]])
})

test('auto: uses later Focus blocks when the first is full; what does not fit is left out', () => {
  const m = autoPlaceRoutines([focus(1200, 1260), focus(480, 510)], [], [inst('a', 0.5, 1), inst('b', 1, 2), inst('c', 2, 3)])
  expect([...m]).toEqual([['a', 480], ['b', 1200]])
  expect(autoPlaceRoutines([event(540, 1020)], [], [inst('a', 0.5, 1)]).size).toBe(0)
})

test('auto: starts on 15-minute boundaries', () => {
  const m = autoPlaceRoutines([focus(1085, 1200)], [], [inst('a', 0.5, 1)])
  expect(m.get('a')).toBe(1095)
})
