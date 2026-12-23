import { todayKey } from '../lib/dates.js'
import { routineInstancesOn, instanceFor } from './routines.js'
import { PARTS, checkId, habitsOf, reorderHabits } from './habits.js'

export const emptyDoc = () => ({
  version: 1, todos: {}, events: {}, exceptions: {}, routines: {}, habits: {}, habitChecks: {}, rewards: {}, ledger: {},
})

export const LEDGER_KINDS = ['reward', 'freeze', 'pass', 'boost', 'unlock']

// Checking off stamps the day it was done (doneAt); unchecking clears it and the actual time.
function stampDone(old, patch, today) {
  if (patch.done === true && !old.done) {
    return { ...patch, doneAt: patch.doneAt ?? today, actualMinutes: patch.actualMinutes ?? null }
  }
  if (patch.done === false && old.done) return { ...patch, doneAt: null, actualMinutes: null }
  return patch
}

const cleanName = (name) => {
  if (typeof name !== 'string' || name.trim() === '') throw new Error('name required')
  return name.trim()
}
const validCost = (cost) => {
  if (!Number.isInteger(cost) || cost <= 0) throw new Error('cost must be a positive whole number')
  return cost
}

// Roll-forward is derived at read time, never written as an edit.
// A routine's to-do (routineId) belongs to its own day and never rolls forward.
export function effectivePlanned(todo, today) {
  if (todo.routineId) return todo.planned
  return !todo.done && todo.planned < today ? today : todo.planned
}

export function effectiveStart(todo, today) {
  return effectivePlanned(todo, today) !== todo.planned ? null : todo.start
}

function validate({ name, hours }) {
  if (typeof name !== 'string' || name.trim() === '') throw new Error('name required')
  if (typeof hours !== 'number' || !(hours > 0) || !Number.isInteger(hours * 4)) {
    throw new Error('hours must be a positive multiple of 0.25')
  }
}

export function createStore(doc = emptyDoc(), { now = () => Date.now() } = {}) {
  let current = doc
  const listeners = new Set()

  const commit = (next) => {
    current = next
    for (const fn of [...listeners]) {
      try { fn(current) } catch (err) { console.error('Store subscriber failed', err) }
    }
  }
  const put = (key, item) =>
    commit({ ...current, [key]: { ...current[key], [item.id]: item } })

  // A live to-do: a stored one, or a routine's instance for a day (virtual or overridden).
  const getTodo = (id) => {
    const stored = current.todos[id]
    if (stored && !stored.routineId) return stored.deleted ? null : stored
    return instanceFor(current, id)
  }
  const liveTodo = (id) => {
    const todo = getTodo(id)
    if (!todo) throw new Error(`todo not found: ${id}`)
    return todo
  }
  // What is stored for a routine's instance: no virtual marker.
  const record = ({ virtual: _v, ...rest }) => rest
  const liveRoutine = (id) => {
    const r = current.routines?.[id]
    return r && !r.deleted ? r : null
  }

  return {
    getDoc: () => current,
    replaceDoc: (next) => commit(next),
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },

    addTodo({ name, hours, due, planned, start = null }) {
      validate({ name, hours })
      const todo = { id: crypto.randomUUID(), name, hours, due, planned, start, done: false, updatedAt: now() }
      put('todos', todo)
      return todo
    },
    getTodo,
    updateTodo(id, rawPatch, today = todayKey()) {
      const old = liveTodo(id)
      const patch = stampDone(old, rawPatch, today)
      if (old.routineId && patch.planned !== undefined && patch.planned !== old.date) {
        // Moved to another day: it becomes a standalone to-do there, and that day's instance goes.
        const { id: _id, routineId: _r, date: _d, virtual: _v, ...rest } = { ...old, ...patch }
        const planned = patch.planned
        const todo = {
          ...rest, id: crypto.randomUUID(), planned, start: patch.start ?? null,
          due: patch.due ?? (old.due > planned ? old.due : planned), updatedAt: now(),
        }
        validate(todo)
        put('todos', todo)
        put('todos', { ...record(old), deleted: true, updatedAt: now() })
        return todo
      }
      // Store the effective (rolled) values before applying the edit.
      const base = { ...record(old), planned: effectivePlanned(old, today), start: effectiveStart(old, today) }
      const todo = { ...base, ...patch, id, updatedAt: now() }
      validate(todo)
      put('todos', todo)
      return todo
    },
    // A routine instance's delete is a tombstone for that day alone.
    deleteTodo(id) {
      const old = current.todos[id] ?? instanceFor(current, id)
      if (!old) return
      put('todos', { ...record(old), deleted: true, updatedAt: now() })
    },
    // Writes a whole to-do record as given (routine splits), stamping updatedAt.
    putTodo(todo) {
      put('todos', { ...todo, updatedAt: now() })
    },

    addRoutine({ name, hours, repeat, from, until = null, auto = true }) {
      validate({ name, hours })
      const routine = {
        id: crypto.randomUUID(), name, hours, repeat: { kind: repeat.kind, days: [...(repeat.days || [])] },
        from, until, auto: !!auto, updatedAt: now(),
      }
      put('routines', routine)
      return routine
    },
    putRoutine(routine) {
      if (!routine.deleted) validate(routine)
      put('routines', { ...routine, updatedAt: now() })
    },
    deleteRoutine(id) {
      const old = current.routines?.[id]
      if (old) put('routines', { ...old, deleted: true, updatedAt: now() })
    },
    routineFor: liveRoutine,

    // Morning / Night routine habits and their per-day checks.
    addHabit({ name, part }, today = todayKey()) {
      if (!PARTS.includes(part)) throw new Error('part must be morning or night')
      const list = habitsOf(current, part)
      const order = list.length ? Math.max(...list.map((h) => h.order ?? 0)) + 1 : 0
      const habit = { id: crypto.randomUUID(), name: cleanName(name), part, order, since: today, updatedAt: now() }
      put('habits', habit)
      return habit
    },
    renameHabit(id, name) {
      const old = current.habits?.[id]
      if (old && !old.deleted) put('habits', { ...old, name: cleanName(name), updatedAt: now() })
    },
    moveHabit(id, dir) {
      const old = current.habits?.[id]
      if (!old || old.deleted) return
      for (const { id: hid, order } of reorderHabits(habitsOf(current, old.part), id, dir)) {
        put('habits', { ...current.habits[hid], order, updatedAt: now() })
      }
    },
    deleteHabit(id) {
      const old = current.habits?.[id]
      if (old) put('habits', { ...old, deleted: true, updatedAt: now() })
    },
    setHabitCheck(habitId, date, done) {
      put('habitChecks', { id: checkId(habitId, date), habitId, date, done: !!done, updatedAt: now() })
    },

    // The reward shop and the Commitment Points ledger (spending is derived from it).
    addReward({ name, cost }) {
      const reward = { id: crypto.randomUUID(), name: cleanName(name), cost: validCost(cost), updatedAt: now() }
      put('rewards', reward)
      return reward
    },
    putReward(reward) {
      put('rewards', { ...reward, name: cleanName(reward.name), cost: validCost(reward.cost), updatedAt: now() })
    },
    deleteReward(id) {
      const old = current.rewards?.[id]
      if (old) put('rewards', { ...old, deleted: true, updatedAt: now() })
    },
    addLedger({ kind, cost, at, ref, label }) {
      if (!LEDGER_KINDS.includes(kind)) throw new Error(`unknown ledger kind: ${kind}`)
      const entry = { id: crypto.randomUUID(), kind, cost: validCost(cost), at, updatedAt: now() }
      if (ref !== undefined) entry.ref = ref
      if (label !== undefined) entry.label = label
      put('ledger', entry)
      return entry
    },
    deleteLedger(id) {
      const old = current.ledger?.[id]
      if (old) put('ledger', { ...old, deleted: true, updatedAt: now() })
    },

    addEvent(fields) {
      const event = { ...fields, id: crypto.randomUUID(), updatedAt: now() }
      put('events', event)
      return event
    },
    putEvent(event) {
      put('events', { ...event, updatedAt: now() })
    },
    putException(exc) {
      put('exceptions', { ...exc, updatedAt: now() })
    },

    // That day's to-dos, with its routine instances.
    todosFor(dayKey, today) {
      const list = Object.values(current.todos).filter(
        (t) => !t.deleted && !t.routineId && effectivePlanned(t, today) === dayKey,
      ).concat(routineInstancesOn(current, dayKey))
      const placed = list.filter((t) => effectiveStart(t, today) !== null)
        .sort((a, b) => effectiveStart(a, today) - effectiveStart(b, today))
      const unplaced = list.filter((t) => effectiveStart(t, today) === null)
        .sort((a, b) => a.name.localeCompare(b.name))
      return [...placed, ...unplaced]
    },
  }
}
