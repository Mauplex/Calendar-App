import { fitCell } from '../../src/print/fit.js'
test('largest size that fits', () => { expect(fitCell(pt => pt * 10, 80)).toEqual({ pt: 8, grow: false }) })
test('max when roomy', () => { expect(fitCell(pt => pt, 1000)).toEqual({ pt: 9, grow: false }) })
test('grows at minimum, never drops content', () => { expect(fitCell(pt => pt * 100, 80)).toEqual({ pt: 7, grow: true }) })
test('exact fit at minimum does not grow', () => { expect(fitCell(pt => pt * 10, 70)).toEqual({ pt: 7, grow: false }) })

import { allocateRows, shrinkStep } from '../../src/print/fit.js'
test('rows by need fill the page', () => {
  const r = allocateRows([100, 100, 100, 100, 400], 1000)
  expect(r.fits).toBe(true)
  expect(r.heights.reduce((a, b) => a + b, 0)).toBeCloseTo(1000)
  r.heights.forEach((h, i) => expect(h).toBeGreaterThanOrEqual([100, 100, 100, 100, 400][i]))
})
test('needs that do not fit are flagged and keep their needs', () => {
  const r = allocateRows([300, 300, 300, 300, 300], 1000)
  expect(r.fits).toBe(false)
  r.heights.forEach((h) => expect(h).toBeGreaterThanOrEqual(300))
})
test('tolerance counts toward fit', () => {
  expect(allocateRows([499, 498], 1000).fits).toBe(false)
  expect(allocateRows([499, 497], 1000).fits).toBe(true)
})
test('shrinkStep lowers the neediest row first, never below min', () => {
  expect(shrinkStep([100, 400], [9, 9])).toEqual([9, 8.5])
  expect(shrinkStep([100, 400], [9, 7])).toEqual([8.5, 7])
  expect(shrinkStep([100, 400], [7, 7])).toBeNull()
})
