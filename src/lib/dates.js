// Dates are local calendar dates stored as "YYYY-MM-DD" strings.
// Never use toISOString() for "today": it converts to UTC.

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const pad = (n) => String(n).padStart(2, '0')

export function toKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function todayKey(now = new Date()) {
  return toKey(now)
}

function splitKey(key) {
  const [y, m, d] = key.split('-').map(Number)
  return [y, m - 1, d]
}

export function parseKey(key) {
  const [y, m, d] = splitKey(key)
  return new Date(y, m, d)
}

export function addDays(key, n) {
  const [y, m, d] = splitKey(key)
  // Date normalizes overflow and is built from local Y/M/D, so DST does not matter.
  return toKey(new Date(y, m, d + n))
}

export function daysBetween(fromKey, toKey_) {
  const [fy, fm, fd] = splitKey(fromKey)
  const [ty, tm, td] = splitKey(toKey_)
  return Math.round((Date.UTC(ty, tm, td) - Date.UTC(fy, fm, fd)) / 86400000)
}

export function weekday(key) {
  const [y, m, d] = splitKey(key)
  return new Date(Date.UTC(y, m, d)).getUTCDay()
}

export function monthGrid(year, month0) {
  const first = toKey(new Date(year, month0, 1))
  const last = toKey(new Date(year, month0 + 1, 0))
  const start = addDays(first, -weekday(first))
  const end = addDays(last, 6 - weekday(last))
  const keys = []
  for (let k = start; k <= end; k = addDays(k, 1)) keys.push(k)
  return keys
}

export function formatDue(dueKey, viewKey) {
  const [dy, dm, dd] = splitKey(dueKey)
  const [vy, vm] = splitKey(viewKey)
  if (dy === vy && dm === vm) return `${DAY_NAMES[weekday(dueKey)]} ${dd}`
  return `${MONTH_NAMES[dm]} ${dd}`
}

function clock(minutes) {
  const h24 = Math.floor(minutes / 60) % 24
  const min = minutes % 60
  const h = h24 % 12 === 0 ? 12 : h24 % 12
  return { h, min, suffix: h24 < 12 ? 'AM' : 'PM' }
}

export function formatTime(minutes) {
  const { h, min, suffix } = clock(minutes)
  return min === 0 ? `${h} ${suffix}` : `${h}:${pad(min)} ${suffix}`
}

export function formatRange(start, end) {
  const a = clock(start)
  const b = clock(end)
  const part = (c) => (c.min === 0 ? `${c.h}` : `${c.h}:${pad(c.min)}`)
  return `${part(a)}–${part(b)}`
}

// 1.75 -> "1h 45m", 0.25 -> "15m", 2 -> "2h"
export function formatDuration(hours) {
  const total = Math.round(Number(hours) * 60)
  const h = Math.floor(total / 60), m = total % 60
  if (h && m) return `${h}h ${m}m`
  return h ? `${h}h` : `${m}m`
}
