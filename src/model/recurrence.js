import { weekday, addDays } from '../lib/dates.js'

// kind is not here: it belongs to the series.
const OVERRIDE_FIELDS = ['title', 'start', 'end']

export function occursOn(event, dayKey) {
  if (event.deleted) return false
  if (dayKey < event.from) return false
  if (event.until && dayKey > event.until) return false
  const { kind, days } = event.repeat
  switch (kind) {
    case 'none': return dayKey === event.from
    case 'daily': return true
    case 'weekdays': { const w = weekday(dayKey); return w >= 1 && w <= 5 }
    case 'days': return (days || []).includes(weekday(dayKey))
    default: return false
  }
}

export function occurrencesOn(doc, dayKey) {
  const out = []
  for (const event of Object.values(doc.events || {})) {
    if (!occursOn(event, dayKey)) continue
    const ex = doc.exceptions?.[`${event.id}@${dayKey}`]
    const active = ex && !ex.deleted ? ex : null
    if (active?.skip) continue
    out.push({
      eventId: event.id,
      date: dayKey,
      title: active?.title ?? event.title,
      start: active?.start ?? event.start,
      end: active?.end ?? event.end,
      isException: !!active,
      // 'focus' is a Focus time block; anything else (or no kind, in older data) is an event.
      // The kind belongs to the series: a day change cannot alter it.
      kind: event.kind === 'focus' ? 'focus' : 'event',
    })
  }
  return out.sort((a, b) => a.start - b.start || a.end - b.end)
}

export const FOCUS_TITLE = 'Focus time'
// "To-do time" was the old name for Focus time; blocks saved with it (or with no title) show the new name.
const LEGACY_FOCUS_TITLE = 'To-do time'
export function displayTitle({ kind, title }) {
  if (kind === 'focus' && (!title || title === LEGACY_FOCUS_TITLE)) return FOCUS_TITLE
  return title
}

// The title, start and end values that differ from the series event.
function pickOverrides(event, changes) {
  const out = {}
  for (const f of OVERRIDE_FIELDS) if (changes[f] !== undefined && changes[f] !== event[f]) out[f] = changes[f]
  return out
}

// A single-day change keeps only the fields that differ from the series, so later series-wide
// changes still reach that day. With nothing different it is a tombstone (no day change).
export function editThisDay(event, dayKey, changes, now) {
  const overrides = pickOverrides(event, changes)
  const base = { id: `${event.id}@${dayKey}`, eventId: event.id, date: dayKey, skip: false }
  if (Object.keys(overrides).length === 0) return { ...base, deleted: true, updatedAt: now }
  return { ...base, ...overrides, updatedAt: now }
}

export function skipThisDay(event, dayKey, now) {
  return { id: `${event.id}@${dayKey}`, eventId: event.id, date: dayKey, skip: true, updatedAt: now }
}

export function editThisAndLater(doc, event, dayKey, changes, now) {
  const oldEvent = { ...event, repeat: { ...event.repeat, days: [...(event.repeat.days || [])] }, until: addDays(dayKey, -1), updatedAt: now }
  const newEvent = {
    ...event,
    ...changes,
    id: crypto.randomUUID(),
    repeat: changes.repeat ?? { ...event.repeat, days: [...(event.repeat.days || [])] },
    from: dayKey,
    updatedAt: now,
  }
  delete newEvent.deleted
  const exceptions = []
  for (const ex of Object.values(doc.exceptions || {})) {
    if (ex.eventId !== event.id || ex.deleted || ex.date < dayKey) continue
    exceptions.push({ ...ex, deleted: true, updatedAt: now })
    // The split day takes the new values, so its old change is not carried over.
    if (ex.date !== dayKey && occursOn(newEvent, ex.date)) {
      exceptions.push({ ...ex, id: `${newEvent.id}@${ex.date}`, eventId: newEvent.id, updatedAt: now })
    }
  }
  return { oldEvent, newEvent, exceptions }
}

export function deleteThisAndLater(event, dayKey, now) {
  if (dayKey <= event.from) return { ...event, deleted: true, updatedAt: now }
  return { ...event, until: addDays(dayKey, -1), updatedAt: now }
}

// The first day on or after today (or the series' start, if later) that the series falls on,
// by its rule; null when it has no such day left.
export function nextOccurrence(series, today) {
  const first = series.from > today ? series.from : today
  for (let i = 0; i < 7; i++) {
    const d = addDays(first, i)
    if (series.until && d > series.until) return null
    if (occursOn(series, d)) return d
  }
  return null
}
