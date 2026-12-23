import { splitRoutine, endRoutine } from './routines.js'
import { nextOccurrence } from './recurrence.js'

// Applies to-do form edits for routines to the store, like eventEdits.js does for events.
// scope is 'day' (this day only) or 'later' (this day and later). The latest copy in the store
// is used; false (nothing written) when the routine or that day's instance is gone.

const ROUTINE_FIELDS = ['name', 'hours', 'repeat', 'auto']
const sameDays = (a, b) => [...(a || [])].sort().join() === [...(b || [])].sort().join()

function routineChanges(routine, fields) {
  const out = {}
  for (const f of ROUTINE_FIELDS) {
    if (fields[f] === undefined) continue
    const same = f === 'repeat'
      ? fields.repeat.kind === routine.repeat.kind && sameDays(fields.repeat.days, routine.repeat.days)
      : fields[f] === routine[f]
    if (!same) out[f] = fields[f]
  }
  return out
}

function applySplit(store, routine, day, changes, now) {
  if (Object.keys(changes).length === 0) return
  const { routines, todos } = splitRoutine(store.getDoc(), routine, day, changes, now)
  for (const r of routines) store.putRoutine(r)
  for (const t of todos) store.putTodo(t)
}

export function saveRoutineInstanceEdit(store, instance, fields, scope, today, now) {
  const current = store.getTodo(instance.id)
  const routine = store.routineFor(instance.routineId)
  if (!current || !routine) return false
  if (scope === 'day') {
    const patch = {}
    for (const f of ['name', 'hours', 'done', 'planned']) if (fields[f] !== undefined) patch[f] = fields[f]
    store.updateTodo(current.id, patch, today)
  } else {
    applySplit(store, routine, current.date, routineChanges(routine, fields), now)
  }
  return true
}

export function deleteRoutineInstance(store, instance, scope, now) {
  const current = store.getTodo(instance.id)
  const routine = store.routineFor(instance.routineId)
  if (!current || !routine) return false
  if (scope === 'day') store.deleteTodo(current.id)
  else store.putRoutine(endRoutine(routine, current.date, now))
  return true
}

// Schedule tab: from today on. A routine that has started is split at its next day on or after
// today; one that starts later is changed in place.
const splitDay = (routine, today) => nextOccurrence(routine, today) ?? today

export function saveRoutineFromToday(store, routine, fields, today, now) {
  const current = store.routineFor(routine.id)
  if (!current) return false
  const day = current.from >= today ? current.from : splitDay(current, today)
  applySplit(store, current, day, routineChanges(current, fields), now)
  return true
}

export function deleteRoutineFromToday(store, routine, today, now) {
  const current = store.routineFor(routine.id)
  if (!current) return false
  store.putRoutine(endRoutine(current, current.from >= today ? current.from : splitDay(current, today), now))
  return true
}
