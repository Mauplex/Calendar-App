import { holidaysFor, holidayOn, baseHolidayName } from '../../src/lib/holidays.js'

test('2026 full list', () => {
  expect(holidaysFor(2026)).toEqual({
    '2026-01-01': "New Year's Day",
    '2026-01-19': 'Martin Luther King Jr. Day',
    '2026-02-16': "Washington's Birthday",
    '2026-05-25': 'Memorial Day',
    '2026-06-19': 'Juneteenth',
    '2026-07-03': 'Independence Day (observed)',
    '2026-07-04': 'Independence Day',
    '2026-09-07': 'Labor Day',
    '2026-10-12': 'Columbus Day',
    '2026-11-11': 'Veterans Day',
    '2026-11-26': 'Thanksgiving Day',
    '2026-12-25': 'Christmas Day',
    '2026-12-31': "New Year's Eve",
  })
})

test('2027 full list, including New Year 2028 observed on Dec 31', () => {
  expect(holidaysFor(2027)).toEqual({
    '2027-01-01': "New Year's Day",
    '2027-01-18': 'Martin Luther King Jr. Day',
    '2027-02-15': "Washington's Birthday",
    '2027-05-31': 'Memorial Day',
    '2027-06-18': 'Juneteenth (observed)',
    '2027-06-19': 'Juneteenth',
    '2027-07-04': 'Independence Day',
    '2027-07-05': 'Independence Day (observed)',
    '2027-09-06': 'Labor Day',
    '2027-10-11': 'Columbus Day',
    '2027-11-11': 'Veterans Day',
    '2027-11-25': 'Thanksgiving Day',
    '2027-12-24': 'Christmas Day (observed)',
    '2027-12-25': 'Christmas Day',
    '2027-12-31': "New Year's Eve · New Year's Day (observed)",
  })
})

test('2028 list does not include its own Jan 1 observance on the prior year', () => {
  const h = holidaysFor(2028)
  expect(h['2028-01-01']).toBe("New Year's Day")
  expect(Object.keys(h).every((k) => k.startsWith('2028-'))).toBe(true)
})

test('holidayOn looks up any date', () => {
  expect(holidayOn('2026-11-26')).toBe('Thanksgiving Day')
  expect(holidayOn('2026-12-31')).toBe("New Year's Eve")
  expect(holidayOn('2027-12-31')).toBe("New Year's Eve · New Year's Day (observed)")
  expect(holidayOn('2026-12-24')).toBeNull()
  expect(holidaysFor(2026)).toBe(holidaysFor(2026))
})

test('baseHolidayName strips (observed)', () => {
  expect(baseHolidayName('Christmas Day (observed)')).toBe('Christmas Day')
  expect(baseHolidayName('Labor Day')).toBe('Labor Day')
  expect(baseHolidayName("New Year's Eve · New Year's Day (observed)")).toBe("New Year's Eve")
})

test("New Year's Eve has no observed day, even on a weekend", () => {
  // 2028-12-31 is a Sunday.
  expect(holidayOn('2028-12-31')).toBe("New Year's Eve")
  expect(holidayOn('2029-01-01')).toBe("New Year's Day")
  expect(holidayOn('2028-12-29')).toBeNull()
})
