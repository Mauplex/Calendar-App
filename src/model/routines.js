// Routines: repeating to-dos. A routine stores its rule; each day's to-do (an "instance") is
// derived from it and is only written when changed. The written copy (an override) is a normal
// to-do record with the instance's deterministic id, so two devices editing the same day agree.

import { addDays } from '../lib/dates.js'
import { occursOn } from './recurrence.js'

export const instanceId = (routineId, day) => `r:${routineId}@${day}`

const INSTANCE_RE = /^r:(.+)@(\d{4}-\d{2}-\d{2})$/
export function parseInstanceId(id) {
  const m = INSTANCE_RE.exec(String(id))
  return m ? { routineId: m[1], date: m[2] } : null
}

export function virtualInstance(routine, day) {
  return {
    id: instanceId(routine.id, day), routineId: routine.id, date: day, name: routine.name, hours: routine.hours,
    due: day, planned: day, start: null, done: false, virtual: true,
  }
}

const liveRoutine = (doc, id) => {
  const r = doc.routines?.[id]
  return r && !r.deleted ? r : null
}

// The instance of routine on day: its override, the virtual one, or null (no such day, or
// deleted for that day).
function instanceOf(doc, routine, day) {
  if (!occursOn(routine, day)) return null
  const stored = doc.todos?.[instanceId(routine.id, day)]
  if (stored) return stored.deleted ? null : stored
  return virtualInstance(routine, day)
}

export function routineInstancesOn(doc, day) {
  const out = []
  for (const routine of Object.values(doc.routines || {})) {
    const inst = instanceOf(doc, routine, day)
    if (inst) out.push(inst)
  }
  return out
}

export function instanceFor(doc, id) {
  const parsed = parseInstanceId(id)
  const routine = parsed && liveRoutine(doc, parsed.routineId)
  return routine ? instanceOf(doc, routine, parsed.date) : null
}

const copyRepeat = (repeat) => ({ ...repeat, days: [...(repeat.days || [])] })

// "This day and later": the routine ends the day before day and a new one with the changes
// starts on day (on or before its first day, the routine is changed in place). Changed days from
// day on follow: kept (done, start) with the new name and hours, or dropped when the new rule
// skips that day. -> { routines: [...], todos: [...] } to write.
export function splitRoutine(doc, routine, day, changes, now) {
  const inPlace = day <= routine.from
  const next = {
    ...routine,
    ...changes,
    repeat: copyRepeat(changes.repeat ?? routine.repeat),
    ...(inPlace ? {} : { id: crypto.randomUUID(), from: day }),
    updatedAt: now,
  }
  delete next.deleted
  const routines = inPlace ? [next] : [{ ...routine, repeat: copyRepeat(routine.repeat), until: addDays(day, -1), updatedAt: now }, next]
  const todos = []
  for (const ov of Object.values(doc.todos || {})) {
    if (ov.routineId !== routine.id || ov.date < day) continue
    const keep = occursOn(next, ov.date)
    if (inPlace) {
      if (ov.deleted) continue
      todos.push(keep ? { ...ov, name: next.name, hours: next.hours, updatedAt: now } : { ...ov, deleted: true, updatedAt: now })
      continue
    }
    if (!ov.deleted) todos.push({ ...ov, deleted: true, updatedAt: now })
    if (!keep) continue
    const id = instanceId(next.id, ov.date)
    todos.push(ov.deleted
      ? { ...ov, id, routineId: next.id, updatedAt: now }
      : { ...ov, id, routineId: next.id, name: next.name, hours: next.hours, updatedAt: now })
  }
  return { routines, todos }
}

// "This day and later" delete: the routine ends the day before (or is deleted when that is on
// or before its first day).
export function endRoutine(routine, day, now) {
  if (day <= routine.from) return { ...routine, deleted: true, updatedAt: now }
  return { ...routine, until: addDays(day, -1), updatedAt: now }
}
