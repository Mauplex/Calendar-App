import { formatDuration } from '../lib/dates.js'
import { urgency } from '../model/urgency.js'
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

// A to-do chip: hours and due-date oval on the top row, the full name below.
// --c (urgency color) is on the chip too, for the Minimal skin's colored bar.
export function chipHtml(todo, viewKey, today) {
  const u = urgency(todo.due, today, todo.done)
  const label = u.overdue ? 'Overdue' : formatDue(todo.due, viewKey)
  return (
    `<div class="chip${todo.done ? ' done' : ''}" data-id="${escapeHtml(todo.id)}" style="--c:${u.color}">` +
    `<span class="row"><span class="lead">` +
    `<input type="checkbox" class="chk" aria-label="Done"${todo.done ? ' checked' : ''}>` +
    `<span class="hrs">${escapeHtml(formatDuration(todo.hours))}</span></span>` +
    `<span class="pill" style="--c:${u.color}">${escapeHtml(label)}</span></span>` +
    `<b>${escapeHtml(todo.name)}</b></div>`
  )
}

// One line for an event occurrence in a month cell or day list. Focus time gets the fo class.
export function eventLineHtml(o) {
  return `<div class="evl${o.kind === 'focus' ? ' fo' : ''}">${escapeHtml(displayTitle(o))} ${formatRange(o.start, o.end)}</div>`
}
