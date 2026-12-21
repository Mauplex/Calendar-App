import { todayKey } from '../lib/dates.js'

export const emptyDoc = () => ({ version: 1, todos: {}, events: {}, exceptions: {} })

// Roll-forward is derived at read time, never written as an edit.
export function effectivePlanned(todo, today) {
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

  const liveTodo = (id) => {
    const todo = current.todos[id]
    if (!todo || todo.deleted) throw new Error(`todo not found: ${id}`)
    return todo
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
    updateTodo(id, patch, today = todayKey()) {
      const old = liveTodo(id)
      // Store the effective (rolled) values before applying the edit.
      const base = { ...old, planned: effectivePlanned(old, today), start: effectiveStart(old, today) }
      const todo = { ...base, ...patch, id, updatedAt: now() }
      validate(todo)
      put('todos', todo)
      return todo
    },
    deleteTodo(id) {
      const old = current.todos[id]
      if (!old) return
      put('todos', { ...old, deleted: true, updatedAt: now() })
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

    todosFor(dayKey, today) {
      const list = Object.values(current.todos).filter(
        (t) => !t.deleted && effectivePlanned(t, today) === dayKey,
      )
      const placed = list.filter((t) => effectiveStart(t, today) !== null)
        .sort((a, b) => effectiveStart(a, today) - effectiveStart(b, today))
      const unplaced = list.filter((t) => effectiveStart(t, today) === null)
        .sort((a, b) => a.name.localeCompare(b.name))
      return [...placed, ...unplaced]
    },
  }
}
