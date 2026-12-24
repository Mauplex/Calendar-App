// The typical week: every repeating series that still has days to come, laid out Sun..Sat.
// Pure helpers; renderSchedule (scheduleView.js) draws them.

import { addDays, weekday } from '../lib/dates.js'
import { displayTitle, nextOccurrence } from '../model/recurrence.js'
import { autoPlaceRoutines } from './timeline.js'

export { nextOccurrence }

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
// Listed Monday first, so a weekend reads "Sat & Sun" and runs like "Fri–Sun" stay together.
const MON_FIRST = [1, 2, 3, 4, 5, 6, 0]

// The weekdays (0 = Sun) a repeat rule falls on, by its rule alone.
function ruleDays(repeat) {
  switch (repeat?.kind) {
    case 'daily': return [0, 1, 2, 3, 4, 5, 6]
    case 'weekdays': return [1, 2, 3, 4, 5]
    case 'days': return [...new Set(repeat.days || [])].sort((a, b) => a - b)
    default: return []
  }
}

// "Every day", "Weekdays", "Mon–Fri", "Mon, Wed, Fri", "Sat & Sun", "Mon–Wed, Fri".
export function daysSummary(repeat) {
  if (repeat?.kind === 'daily') return 'Every day'
  if (repeat?.kind === 'weekdays') return 'Weekdays'
  const set = new Set(ruleDays(repeat))
  if (set.size === 7) return 'Every day'
  // Runs of consecutive days in Mon..Sun order.
  const runs = []
  for (const d of MON_FIRST) {
    if (!set.has(d)) continue
    const last = runs[runs.length - 1]
    if (last && MON_FIRST.indexOf(last[last.length - 1]) === MON_FIRST.indexOf(d) - 1) last.push(d)
    else runs.push([d])
  }
  if (set.size === 2) {
    const [a, b] = runs.flat()
    return `${DAY_SHORT[a]} & ${DAY_SHORT[b]}`
  }
  return runs.map((r) => (r.length >= 3
    ? `${DAY_SHORT[r[0]]}–${DAY_SHORT[r[r.length - 1]]}`
    : r.map((d) => DAY_SHORT[d]).join(', '))).join(', ')
}

// Minutes a series takes up in a week, by its rule.
export function weeklyMinutes(series) {
  return (series.end - series.start) * ruleDays(series.repeat).length
}

const isRepeating = (e) => !e.deleted && e.repeat && e.repeat.kind !== 'none'

// The next date, on or after today and on or after the series' start, that falls on weekday w
// and that the series covers; null if none.
function nextOnWeekday(series, w, today) {
  if (!ruleDays(series.repeat).includes(w)) return null
  const first = series.from > today ? series.from : today
  const d = addDays(first, (w - weekday(first) + 7) % 7)
  return series.until && d > series.until ? null : d
}

// -> { days: [[{ series, start, end, kind, title, date }] x7 (Sun..Sat)], series: [...],
//      totals: { event, focus } (minutes per week) }
// Single-day changes are ignored. Series sharing a kind and title on a weekday (one series split
// by "this day and later") show only the part(s) on the earliest next date of that weekday.
export function weekTemplate(doc, today) {
  const all = Object.values(doc.events || {}).filter(isRepeating)
  const days = []
  const shown = new Set()
  const totals = { event: 0, focus: 0 }
  for (let w = 0; w < 7; w++) {
    const groups = new Map()
    for (const series of all) {
      const date = nextOnWeekday(series, w, today)
      if (!date) continue
      const kind = series.kind === 'focus' ? 'focus' : 'event'
      const title = displayTitle({ kind, title: series.title })
      const key = `${kind}\u0000${title}`
      const block = { series, start: series.start, end: series.end, kind, title, date }
      const g = groups.get(key)
      if (!g || date < g[0].date) groups.set(key, [block])
      else if (date === g[0].date) g.push(block)
    }
    const day = [...groups.values()].flat()
      .sort((a, b) => a.start - b.start || a.end - b.end || a.title.localeCompare(b.title))
    for (const b of day) {
      shown.add(b.series)
      totals[b.kind] += b.end - b.start
    }
    days.push(day)
  }
  // Events first, then Focus time; each by time of day.
  const isFocus = (e) => (e.kind === 'focus' ? 1 : 0)
  const series = [...shown].sort((a, b) =>
    isFocus(a) - isFocus(b) || a.start - b.start || a.end - b.end || String(a.title).localeCompare(String(b.title)))
  return { days, series, totals }
}

// Lanes for one day's blocks (sorted by start): blocks that overlap, directly or
// through others, get different lanes (the view cascades them). -> [{ lane, of }] in order.
export function lanes(blocks) {
  const out = []
  let cluster = []
  let clusterEnd = -1
  const close = () => {
    const of = Math.max(0, ...cluster.map((i) => out[i].lane)) + 1
    for (const i of cluster) out[i].of = of
    cluster = []
  }
  blocks.forEach((b, i) => {
    if (cluster.length && b.start >= clusterEnd) close()
    // The first lane whose last block has ended.
    const busy = new Set(cluster.filter((j) => blocks[j].end > b.start).map((j) => out[j].lane))
    let lane = 0
    while (busy.has(lane)) lane++
    out[i] = { lane, of: 1 }
    cluster.push(i)
    clusterEnd = Math.max(clusterEnd, b.end)
  })
  if (cluster.length) close()
  return out
}

// Minutes a routine takes up in a week, by its rule.
export function routineWeeklyMinutes(routine) {
  return Math.round(routine.hours * 60) * ruleDays(routine.repeat).length
}

// Routines that still have days to come (today on), by name.
export function scheduleRoutines(doc, today) {
  return Object.values(doc.routines || {})
    .filter((r) => !r.deleted && nextOccurrence(r, today) !== null)
    .sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1))
}

const byName = (a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1)

// The routines on weekday w of the typical week, and where they land. Each counts on the next
// date of w it covers (as weekTemplate does for series); a routine split "from a day on" shows
// only the part(s) on the earliest such date. Auto routines are placed in w's Focus time the way
// the day view places them (templateOccurrences: [{start, end, kind}], no other to-dos).
// -> { placed: [{routine, start}] by start, unplaced: [{routine, reason}] by name },
//    reason: 'manual' (not auto), 'no-room' (Focus time is full), 'no-focus' (none that day).
export function routinesForWeekday(doc, w, today, templateOccurrences) {
  const groups = new Map()
  for (const routine of Object.values(doc.routines || {})) {
    if (routine.deleted) continue
    const date = nextOnWeekday(routine, w, today)
    if (!date) continue
    const g = groups.get(routine.name)
    if (!g || date < g.date) groups.set(routine.name, { date, list: [routine] })
    else if (date === g.date) g.list.push(routine)
  }
  const routines = [...groups.values()].flatMap((g) => g.list)
  const autos = routines.filter((r) => r.auto)
  const starts = autoPlaceRoutines(templateOccurrences, [],
    autos.map((r) => ({ id: r.id, hours: r.hours, order: r.updatedAt })))
  const hasFocus = templateOccurrences.some((o) => o.kind === 'focus')
  const placed = autos.filter((r) => starts.has(r.id)).map((routine) => ({ routine, start: starts.get(routine.id) }))
    .sort((a, b) => a.start - b.start)
  const unplaced = routines.filter((r) => !starts.has(r.id)).sort(byName)
    .map((routine) => ({ routine, reason: !routine.auto ? 'manual' : hasFocus ? 'no-room' : 'no-focus' }))
  return { placed, unplaced }
}
