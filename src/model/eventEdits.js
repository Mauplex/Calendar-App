import { occurrencesOn, editThisDay, skipThisDay, editThisAndLater, deleteThisAndLater, nextOccurrence } from './recurrence.js'

// Applies event-form edits to the store. scope is 'day' (this day only) or 'later'
// (this day and later) for a repeating event, and undefined otherwise.
// The latest copy of the event in the store is used, not the one the form opened with.
// Returns false, writing nothing, when the event was deleted (for example by a sync).

const liveEvent = (store, event) => {
  const current = store.getDoc().events[event.id]
  return current && !current.deleted ? current : null
}

// The values the edit form starts from: the series, with title, start and end from that day.
export function formValuesFor(doc, event, occurrenceDate) {
  const occ = occurrencesOn(doc, occurrenceDate).find((o) => o.eventId === event.id)
  return occ ? { ...event, title: occ.title, start: occ.start, end: occ.end } : event
}

// A new event (event null) starts on occurrenceDate.
export function saveEventEdit(store, event, fields, scope, occurrenceDate, now) {
  if (!event) {
    store.addEvent({ ...fields, from: occurrenceDate })
    return true
  }
  const current = liveEvent(store, event)
  if (!current) return false
  if (current.repeat.kind === 'none') {
    store.putEvent({ ...current, ...fields })
  } else if (scope === 'day') {
    const ex = editThisDay(current, occurrenceDate, fields, now)
    const existing = store.getDoc().exceptions[ex.id]
    // A tombstone is only needed when there is a day change to remove.
    if (!ex.deleted || (existing && !existing.deleted)) store.putException(ex)
  } else {
    const { oldEvent, newEvent, exceptions } = editThisAndLater(store.getDoc(), current, occurrenceDate, fields, now)
    store.putEvent(occurrenceDate <= current.from ? { ...oldEvent, deleted: true } : oldEvent)
    store.putEvent(newEvent)
    for (const ex of exceptions) store.putException(ex)
  }
  return true
}

export function deleteEventEdit(store, event, scope, occurrenceDate, now) {
  const current = liveEvent(store, event)
  if (!current) return false
  if (current.repeat.kind === 'none') store.putEvent({ ...current, deleted: true })
  else if (scope === 'day') store.putException(skipThisDay(current, occurrenceDate, now))
  else store.putEvent(deleteThisAndLater(current, occurrenceDate, now))
  return true
}

// Schedule tab edits apply from today on: a series that has started is split at its next day on
// or after today ("this day and later"); one that starts later is changed in place.
const splitDay = (series, today) => nextOccurrence(series, today) ?? today

const sameDays = (a, b) => [...(a || [])].sort().join() === [...(b || [])].sort().join()
// Whether fields would change the series (a kind-less series is an event).
function changesSeries(series, fields) {
  const kindOf = (k) => (k === 'focus' ? 'focus' : 'event')
  if ('kind' in fields && kindOf(fields.kind) !== kindOf(series.kind)) return true
  for (const f of ['title', 'start', 'end']) if (f in fields && fields[f] !== series[f]) return true
  if ('until' in fields && (fields.until ?? null) !== (series.until ?? null)) return true
  if (fields.repeat && (fields.repeat.kind !== series.repeat.kind || !sameDays(fields.repeat.days, series.repeat.days))) return true
  return false
}

export function saveFromToday(store, series, fields, today, now) {
  const current = liveEvent(store, series)
  if (!current) return false
  if (!changesSeries(current, fields)) return true
  if (current.from >= today) {
    store.putEvent({ ...current, ...fields, updatedAt: now })
    return true
  }
  return saveEventEdit(store, current, fields, 'later', splitDay(current, today), now)
}

export function deleteFromToday(store, series, today, now) {
  const current = liveEvent(store, series)
  if (!current) return false
  if (current.from >= today) store.putEvent({ ...current, deleted: true, updatedAt: now })
  else store.putEvent(deleteThisAndLater(current, splitDay(current, today), now))
  return true
}
