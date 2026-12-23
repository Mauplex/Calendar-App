import { formatDuration } from '../lib/dates.js'
import { urgency, COLORS } from '../model/urgency.js'
import { formatDue, formatRange } from '../lib/dates.js'
import { displayTitle } from '../model/recurrence.js'

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// A routine's past day that was not done.
export const isMissed = (todo, today) => !!todo.routineId && !todo.done && todo.date < today

// The due-date oval: label and color. A routine's day is due on the day it is shown on, so it
// has no oval (label null) except a neutral "Missed" on a past day left undone (never "Overdue").
export function pillFor(todo, viewKey, today) {
  if (todo.routineId) return { label: isMissed(todo, today) ? 'Missed' : null, color: todo.done ? COLORS.done : COLORS.gray }
  const u = urgency(todo.due, today, todo.done)
  return { label: u.overdue ? 'Overdue' : formatDue(todo.due, viewKey), color: u.color }
}

export const REPEAT_GLYPH = '<span class="rep" role="img" aria-label="Repeats">↻</span>'
export const nameHtml = (todo) => `${todo.routineId ? REPEAT_GLYPH : ''}${escapeHtml(todo.name)}`

// "took 1h 45m" for a done to-do with its actual time, else null.
export const tookText = (todo) =>
  todo.done && typeof todo.actualMinutes === 'number' ? `took ${formatDuration(todo.actualMinutes / 60)}` : null

// A to-do chip: hours and due-date oval on the top row, the full name below.
// --c (urgency color) is on the chip too, for the Minimal skin's colored bar.
// note: a short line under the name (a routine that could not be placed); auto: placed
// automatically (a small marker); took: a done to-do shows its actual time in place of the estimate.
export function chipHtml(todo, viewKey, today, { note, auto, took = false } = {}) {
  const p = pillFor(todo, viewKey, today)
  const actual = took ? tookText(todo) : null
  const cls = (todo.done ? ' done' : '') + (todo.routineId ? ' routine' : '') + (isMissed(todo, today) ? ' missed' : '')
  return (
    `<div class="chip${cls}" data-id="${escapeHtml(todo.id)}" style="--c:${p.color}">` +
    `<span class="row"><span class="lead">` +
    `<input type="checkbox" class="chk" aria-label="Done"${todo.done ? ' checked' : ''}>` +
    (actual
      ? `<span class="hrs took" title="Planned ${escapeHtml(formatDuration(todo.hours))}">${escapeHtml(actual)}</span></span>`
      : `<span class="hrs">${escapeHtml(formatDuration(todo.hours))}</span></span>`) +
    (auto ? `<span class="auto-tag" title="Placed automatically">Auto</span>` : '') +
    (p.label ? `<span class="pill" style="--c:${p.color}">${escapeHtml(p.label)}</span>` : '') + `</span>` +
    `<b>${nameHtml(todo)}</b>` +
    (note ? `<span class="chip-note">${escapeHtml(note)}</span>` : '') + `</div>`
  )
}

// One line for an event occurrence in a month cell or day list. Focus time gets the fo class.
export function eventLineHtml(o) {
  return `<div class="evl${o.kind === 'focus' ? ' fo' : ''}">${escapeHtml(displayTitle(o))} ${formatRange(o.start, o.end)}</div>`
}
