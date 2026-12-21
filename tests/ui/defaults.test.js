import { defaultNewItemDay } from '../../src/ui/defaults.js'

const base = { view: 'month', mode: 'pc', year: 2026, month0: 11, selectedDay: '2026-12-05', dayKey: null, today: '2026-12-20' }

test('PC month: today when today is in the shown month, even if another day was opened before', () => {
  expect(defaultNewItemDay(base)).toBe('2026-12-20')
})

test('PC month: the 1st of the shown month when today is elsewhere', () => {
  expect(defaultNewItemDay({ ...base, month0: 0, year: 2027 })).toBe('2027-01-01')
  expect(defaultNewItemDay({ ...base, month0: 10 })).toBe('2026-11-01')
})

test('phone month: the visible selected day, else today', () => {
  expect(defaultNewItemDay({ ...base, mode: 'phone' })).toBe('2026-12-05')
  expect(defaultNewItemDay({ ...base, mode: 'phone', selectedDay: null })).toBe('2026-12-20')
})

test('day view: the day being shown, on PC and phone', () => {
  for (const mode of ['pc', 'phone']) {
    expect(defaultNewItemDay({ ...base, mode, view: 'day', dayKey: '2027-03-04' })).toBe('2027-03-04')
  }
})

test('To-dos tab: today, on PC and phone', () => {
  for (const mode of ['pc', 'phone']) {
    expect(defaultNewItemDay({ ...base, view: 'todos', mode, month0: 0, year: 2027 })).toBe('2026-12-20')
  }
})
