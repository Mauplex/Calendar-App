import { escapeHtml } from './chip.js'
import { SUN_SVG } from './routineCard.js'

// Phone layout on a narrow screen, and on a phone turned to landscape.
// Keep in step with the @media rule in styles/phone.css.
export const PHONE_MEDIA_QUERIES = ['(max-width: 640px)', '(pointer: coarse) and (max-height: 500px)']

export function layoutModeFrom(matchMediaFn) {
  if (typeof matchMediaFn !== 'function') return 'pc'
  return PHONE_MEDIA_QUERIES.some((q) => matchMediaFn(q).matches) ? 'phone' : 'pc'
}

const GEAR_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
  'stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/>' +
  '<path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>'

const PRINT_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ' +
  'aria-hidden="true"><path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/></svg>'

function statusElement(text, fullLabel, onClick) {
  const el = document.createElement(onClick ? 'button' : 'span')
  el.className = 'status'
  if (onClick) {
    el.type = 'button'
    el.addEventListener('click', onClick)
  }
  el.textContent = text
  if (fullLabel) el.title = fullLabel
  return el
}

// Replaces the status slot in place (no re-render). With onClick the slot is a button.
// The phone header shows shortLabel (when given); the full label is always the title.
export function setStatus(root, label, onClick, shortLabel) {
  const phone = !!root.querySelector('.app.phone')
  const text = phone ? (shortLabel ?? label) : label
  for (const old of root.querySelectorAll('.top .status')) old.replaceWith(statusElement(text, label, onClick))
}

// Builds the toolbar and returns the element the current view renders into.
export function renderLayout(
  root,
  {
    mode, title, onPrev, onNext, onToday, onAddTodo, onAddEvent, onAddFocus, onPrint, onBack,
    status = '', statusShort, onStatusClick, view = 'month', onView, onAppearance, onAddSchedule, onRoutines,
    rankHtml = '', onProgress,
  },
) {
  const phone = mode === 'phone'
  // Prev / Today / Next only where there is something to step through (not the To-dos tab).
  const stepButtons = onPrev
    ? `<button class="btn" data-act="prev" aria-label="Previous">‹</button>` +
      `<button class="btn" data-act="today">Today</button>` +
      `<button class="btn" data-act="next" aria-label="Next">›</button>`
    : ''
  // The Schedule tab has one + Add (a repeating event or Focus time) in place of + To-do / + Event.
  const navButtons = onAddSchedule
    ? `<button class="btn primary" data-act="sched-add">+ Add</button>`
    : stepButtons +
      `<button class="btn" data-act="todo">+ To-do</button>` +
      `<button class="btn" data-act="event">+ Event</button>`
  // + Focus time only fits the PC toolbar; the phone day view has its own button.
  const focusButton = onAddFocus && !phone && !onAddSchedule ? `<button class="btn" data-act="focus">+ Focus time</button>` : ''
  const back = onBack ? `<button class="btn" data-act="back">‹ Month</button>` : ''
  const statusHtml = '<span class="status"></span>'
  // Calendar | To-dos | Schedule switch. The day view counts as Calendar.
  const segBtn = (v, label, on) =>
    `<button type="button" class="seg-btn" data-view="${v}" aria-pressed="${on}">${label}</button>`
  const seg = onView
    ? `<span class="seg" role="group" aria-label="View">` +
      segBtn('month', 'Calendar', view === 'month' || view === 'day') + segBtn('todos', 'To-dos', view === 'todos') +
      segBtn('schedule', 'Schedule', view === 'schedule') + `</span>`
    : ''
  // Gear: opens the Appearance sheet (color scheme and skin).
  const gear = onAppearance
    ? `<button type="button" class="btn gear" data-act="appearance" aria-label="Appearance" title="Appearance">${GEAR_SVG}</button>`
    : ''
  // Routines (Morning / Night): an icon button beside the gear.
  const routinesBtn = onRoutines
    ? `<button type="button" class="btn icon-btn routines-btn" data-act="routines" aria-label="Routines" title="Morning and Night routines">${SUN_SVG}</button>`
    : ''
  const ym = /^(.*\S)\s+(\d{4})$/.exec(title)
  const titleHtml = ym
    ? `<strong class="title">${escapeHtml(ym[1])} <span class="yr">${ym[2]}</span></strong>`
    : `<strong class="title">${escapeHtml(title)}</strong>`

  // Phone: title and status on top, every button in a bottom bar (no Print).
  root.innerHTML = phone
    ? `<div class="app phone"><header class="top"><div class="top-row">${back}${titleHtml}${rankHtml}${statusHtml}${routinesBtn}</div>${gear}${seg}</header>` +
      `<main class="content"></main><nav class="bottom${onAddSchedule ? ' one' : onPrev ? '' : ' two'}">${navButtons}</nav></div>`
    : `<div class="app ${mode}">` +
      `<header class="top"><span class="lhs">${seg}${back}${titleHtml}</span>` +
      `<span class="bar">${rankHtml}${statusHtml}${navButtons}${focusButton}` +
      (onPrint ? `<button class="btn icon-btn" data-act="print" aria-label="Print month" title="Print month">${PRINT_SVG}</button>` : '') +
      `${routinesBtn}${gear}</span></header><main class="content"></main></div>`

  setStatus(root, status, onStatusClick, statusShort)

  const actions = {
    prev: onPrev, next: onNext, today: onToday,
    todo: onAddTodo, event: onAddEvent, focus: onAddFocus, print: onPrint, back: onBack, appearance: onAppearance,
    'sched-add': onAddSchedule, routines: onRoutines, progress: onProgress,
  }
  root.querySelector('.app').addEventListener('click', (e) => {
    const segBtn = e.target.closest('.top .seg [data-view]')
    if (segBtn) { onView?.(segBtn.dataset.view); return }
    const btn = e.target.closest('.top [data-act], .bottom [data-act]')
    if (btn) actions[btn.dataset.act]?.()
  })
  return root.querySelector('.content')
}
