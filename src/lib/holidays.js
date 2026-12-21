// U.S. federal holidays as { "YYYY-MM-DD": name }. Fixed-date holidays that fall on a
// weekend are also observed on the nearest weekday: Saturday -> Friday before,
// Sunday -> Monday after (marked "<name> (observed)").
// New Year's Eve (Dec 31) is included too; it is not federal and has no observed day.
// When Dec 31 is also the observed New Year's Day, both names are joined with " · "
// (New Year's Eve first).
import { toKey, addDays, weekday } from './dates.js'

const OBSERVED = ' (observed)'
const JOIN = ' · '
const NYE = "New Year's Eve"
const cache = new Map()

const key = (y, m1, d) => toKey(new Date(y, m1 - 1, d))

// nth (1-based) given weekday of a month; n = -1 for the last one.
function nthWeekday(year, m1, dow, n) {
  if (n > 0) {
    const first = key(year, m1, 1)
    return addDays(first, ((dow - weekday(first) + 7) % 7) + (n - 1) * 7)
  }
  const last = key(year, m1 + 1, 0)
  return addDays(last, -((weekday(last) - dow + 7) % 7))
}

const FIXED = [
  [1, 1, "New Year's Day"],
  [6, 19, 'Juneteenth'],
  [7, 4, 'Independence Day'],
  [11, 11, 'Veterans Day'],
  [12, 25, 'Christmas Day'],
]

function observedDay(dateKey) {
  const w = weekday(dateKey)
  if (w === 6) return addDays(dateKey, -1)
  if (w === 0) return addDays(dateKey, 1)
  return null
}

export function holidaysFor(year) {
  if (cache.has(year)) return cache.get(year)
  const out = {}
  for (const [m, d, name] of FIXED) {
    const k = key(year, m, d)
    out[k] = name
    const obs = observedDay(k)
    if (obs && obs.startsWith(`${year}-`)) out[obs] = name + OBSERVED
  }
  // Next year's New Year's Day on a Saturday is observed on Dec 31 of this year.
  const nextNy = key(year + 1, 1, 1)
  const nyObs = observedDay(nextNy)
  const nye = key(year, 12, 31)
  out[nye] = nyObs === nye ? NYE + JOIN + "New Year's Day" + OBSERVED : NYE

  out[nthWeekday(year, 1, 1, 3)] = 'Martin Luther King Jr. Day'
  out[nthWeekday(year, 2, 1, 3)] = "Washington's Birthday"
  out[nthWeekday(year, 5, 1, -1)] = 'Memorial Day'
  out[nthWeekday(year, 9, 1, 1)] = 'Labor Day'
  out[nthWeekday(year, 10, 1, 2)] = 'Columbus Day'
  out[nthWeekday(year, 11, 4, 4)] = 'Thanksgiving Day'

  const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)))
  cache.set(year, sorted)
  return sorted
}

export function holidayOn(dateKey) {
  return holidaysFor(Number(dateKey.slice(0, 4)))[dateKey] ?? null
}

// The name used for color and art: the first of joined names, without " (observed)".
export function baseHolidayName(name) {
  const first = name.split(JOIN)[0]
  return first.endsWith(OBSERVED) ? first.slice(0, -OBSERVED.length) : first
}
