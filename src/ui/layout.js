import { escapeHtml } from './chip.js'

// Phone layout on a narrow screen, and on a phone turned to landscape.
// Keep in step with the @media rule in styles/phone.css.
export const PHONE_MEDIA_QUERIES = ['(max-width: 640px)', '(pointer: coarse) and (max-height: 500px)']

export function layoutModeFrom(matchMediaFn) {
  if (typeof matchMediaFn !== 'function') return 'pc'
  return PHONE_MEDIA_QUERIES.some((q) => matchMediaFn(q).matches) ? 'phone' : 'pc'
}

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
    mode, title, onPrev, onNext, onToday, onAddTodo, onAddEvent, onPrint, onBack,
    status = '', statusShort, onStatusClick, view = 'month', onView,
  },
) {
  const phone = mode === 'phone'
  // Prev / Today / Next only where there is something to step through (not the To-dos tab).
  const stepButtons = onPrev
    ? `<button class="btn" data-act="prev" aria-label="Previous">‹</button>` +
      `<button class="btn" data-act="today">Today</button>` +
      `<button class="btn" data-act="next" aria-label="Next">›</button>`
    : ''
  const navButtons =
    stepButtons +
    `<button class="btn" data-act="todo">+ To-do</button>` +
    `<button class="btn" data-act="event">+ Event</button>`
  const back = onBack ? `<button class="btn" data-act="back">‹ Month</button>` : ''
  const statusHtml = '<span class="status"></span>'
  // Calendar | To-dos switch. The day view counts as Calendar.
  const segBtn = (v, label, on) =>
    `<button type="button" class="seg-btn" data-view="${v}" aria-pressed="${on}">${label}</button>`
  const seg = onView
    ? `<span class="seg" role="group" aria-label="View">` +
      segBtn('month', 'Calendar', view !== 'todos') + segBtn('todos', 'To-dos', view === 'todos') + `</span>`
    : ''
  const ym = /^(.*\S)\s+(\d{4})$/.exec(title)
  const titleHtml = ym
    ? `<strong class="title">${escapeHtml(ym[1])} <span class="yr">${ym[2]}</span></strong>`
    : `<strong class="title">${escapeHtml(title)}</strong>`

  // Phone: title and status on top, every button in a bottom bar (no Print).
  root.innerHTML = phone
    ? `<div class="app phone"><header class="top">${back}${titleHtml}${statusHtml}${seg}</header>` +
      `<main class="content"></main><nav class="bottom${onPrev ? '' : ' two'}">${navButtons}</nav></div>`
    : `<div class="app ${mode}">` +
      `<header class="top"><span class="lhs">${seg}${back}${titleHtml}</span>` +
      `<span class="bar">${statusHtml}${navButtons}` +
      (onPrint ? `<button class="btn" data-act="print">Print month</button>` : '') +
      `</span></header><main class="content"></main></div>`

  setStatus(root, status, onStatusClick, statusShort)

  const actions = {
    prev: onPrev, next: onNext, today: onToday,
    todo: onAddTodo, event: onAddEvent, print: onPrint, back: onBack,
  }
  root.querySelector('.app').addEventListener('click', (e) => {
    const segBtn = e.target.closest('.top .seg [data-view]')
    if (segBtn) { onView?.(segBtn.dataset.view); return }
    const btn = e.target.closest('.top [data-act], .bottom [data-act]')
    if (btn) actions[btn.dataset.act]?.()
  })
  return root.querySelector('.content')
}
