import { urgency, COLORS } from '../../src/model/urgency.js'
const T = '2026-12-20'
test.each([
  ['2026-12-20','red'], ['2026-12-21','red'], ['2026-12-22','orange'], ['2026-12-23','orange'],
  ['2026-12-24','yellow'], ['2026-12-27','yellow'], ['2026-12-28','gray'],
])('due %s → %s', (due, level) => {
  const u = urgency(due, T, false)
  expect(u.level).toBe(level)
  expect(u.color).toBe(COLORS[level])
  expect(u.overdue).toBe(false)
})
test('the level colors are the spec colors, plus the neutral done fill', () => {
  expect(COLORS).toEqual({ red: '#e5484d', orange: '#f08c2e', yellow: '#e2b714', gray: '#9aa5ad', done: '#3a4249' })
})
test('past due not done is overdue red', () => { const u = urgency('2026-12-19', T, false); expect(u.level).toBe('overdue'); expect(u.overdue).toBe(true); expect(u.color).toBe(COLORS.red) })
test('done is neutral even if past due', () => { expect(urgency('2026-12-19', T, true)).toEqual({ level: 'done', color: COLORS.done, overdue: false }) })
