import { addDays, formatDuration, parseKey } from '../lib/dates.js'
import { effectivePlanned } from '../model/store.js'
import { escapeHtml, nameHtml, pillFor, tookText } from './chip.js'

const DONE_SHOWN = 50
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const GROUPS = [
  ['overdue', 'Overdue'],
  ['today', 'Today'],
  ['tomorrow', 'Tomorrow'],
  ['week', 'This week'],
  ['later', 'Later'],
  ['done', 'Done'],
]

function groupKey(todo, today) {
  if (todo.done) return 'done'
  if (todo.due < today) return 'overdue'
  if (todo.due === today) return 'today'
  if (todo.due === addDays(today, 1)) return 'tomorrow'
  if (todo.due <= addDays(today, 8)) return 'week'
  return 'later'
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

// Non-deleted to-dos grouped by DUE date: [{ key, title, items, count, hours }].
// Empty groups are left out. Done lists the most recently due first and at most 50 items
// (count and hours still cover all of them).
export function groupTodos(todos, today) {
  const buckets = Object.fromEntries(GROUPS.map(([k]) => [k, []]))
  for (const todo of Object.values(todos)) {
    if (!todo.deleted) buckets[groupKey(todo, today)].push(todo)
  }
  const byPlannedThenName = (a, b) =>
    cmp(effectivePlanned(a, today), effectivePlanned(b, today)) || a.name.localeCompare(b.name)
  return GROUPS.filter(([k]) => buckets[k].length).map(([key, title]) => {
    const all = buckets[key].sort((a, b) =>
      (key === 'done' ? cmp(b.due, a.due) : cmp(a.due, b.due)) || byPlannedThenName(a, b))
    return {
      key,
      title,
      items: key === 'done' ? all.slice(0, DONE_SHOWN) : all,
      count: all.length,
      hours: all.reduce((sum, t) => sum + t.hours, 0),
    }
  })
}

// What the list shows: every to-do, and today's routine days only (other days' are left out).
export function todoListItems(store, today) {
  return [
    ...Object.values(store.getDoc().todos).filter((t) => !t.routineId),
    ...store.todosFor(today, today).filter((t) => t.routineId),
  ]
}

function plannedLabel(key, today) {
  const d = parseKey(key)
  const sameMonth = key.slice(0, 7) === today.slice(0, 7)
  return `${DAY_NAMES[d.getDay()]} ${sameMonth ? '' : `${MON[d.getMonth()]} `}${d.getDate()}`
}

function rowHtml(todo, today) {
  const p = pillFor(todo, today, today)
  const planned = effectivePlanned(todo, today)
  return (
    `<li class="trow chip${todo.done ? ' done' : ''}${todo.routineId ? ' routine' : ''}" data-id="${escapeHtml(todo.id)}" style="--c:${p.color}">` +
    `<input type="checkbox" class="chk" aria-label="Done"${todo.done ? ' checked' : ''}>` +
    `<div class="tmain"><b>${nameHtml(todo)}</b>` +
    `<div class="tmeta"><span class="hrs">${escapeHtml(formatDuration(todo.hours))}</span>` +
    (tookText(todo) ? `<span class="took">${escapeHtml(tookText(todo))}</span>` : '') +
    (p.label ? `<span class="pill" style="--c:${p.color}">${escapeHtml(p.label)}</span>` : '') +
    `<button type="button" class="planned" data-day="${planned}">Planned ${plannedLabel(planned, today)}</button>` +
    `</div></div></li>`
  )
}

function groupHtml(g, today, doneOpen) {
  const head = `${escapeHtml(g.title)} · ${g.count} · ${escapeHtml(formatDuration(g.hours))}`
  const list = `<ul class="tlist">${g.items.map((t) => rowHtml(t, today)).join('')}</ul>`
  if (g.key === 'done') {
    const more = g.count > g.items.length
      ? `<p class="tmore">Showing the ${g.items.length} most recent of ${g.count}.</p>` : ''
    return (
      `<section class="tgroup done-group">` +
      `<button type="button" class="tgh ttoggle" aria-expanded="${doneOpen}">` +
      `<span class="caret">${doneOpen ? '▾' : '▸'}</span> Done (${g.count})</button>` +
      (doneOpen ? list + more : '') + `</section>`
    )
  }
  return `<section class="tgroup g-${g.key}"><h2 class="tgh">${head}</h2>${list}</section>`
}

// The Done group starts collapsed; its open state lasts across re-renders.
let doneOpen = false

// To-dos tab: every to-do grouped by due date.
// top: HTML shown above the groups (the routine card).
export function renderTodoList(root, { store, today, mode, onEditTodo, onToggleDone, onOpenDay, onAddTodo, top = '' }) {
  const groups = groupTodos(todoListItems(store, today), today)
  const body = top + (groups.length
    ? groups.map((g) => groupHtml(g, today, doneOpen)).join('')
    : `<div class="tempty"><p>Nothing to do. Add a to-do to get started.</p>` +
      `<button type="button" class="btn primary" data-act="add-todo">+ To-do</button></div>`)
  root.innerHTML = `<div class="todo-list ${mode === 'phone' ? 'phone' : 'pc'}">${body}</div>`

  root.querySelector('.todo-list').addEventListener('click', (e) => {
    if (e.target.closest('[data-act="add-todo"]')) { onAddTodo?.(); return }
    if (e.target.closest('.ttoggle')) {
      doneOpen = !doneOpen
      renderTodoList(root, { store, today, mode, onEditTodo, onToggleDone, onOpenDay, onAddTodo, top })
      return
    }
    const row = e.target.closest('.trow')
    if (!row) return
    if (e.target.closest('.chk')) { onToggleDone?.(row.dataset.id); return }
    const planned = e.target.closest('.planned')
    if (planned) { onOpenDay?.(planned.dataset.day); return }
    onEditTodo?.(row.dataset.id)
  })
}

// For tests.
export function resetTodoListState() { doneOpen = false }
