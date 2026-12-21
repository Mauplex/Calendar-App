import { snap, pxToMinutes, minutesToPx, overlaps, daySummary } from '../../src/ui/timeline.js'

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
  expect(s).toEqual({ eventHours: 8, todoHours: 5.5, placedHours: 4, freeAfter: 1320 })
})
test('summary of an empty day has no free-after', () => {
  expect(daySummary([], [{ hours: 2, start: null }])).toEqual({ eventHours: 0, todoHours: 2, placedHours: 0, freeAfter: null })
})
