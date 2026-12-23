import { formatDuration } from '../lib/dates.js'
import { occurrencesOn, displayTitle } from '../model/recurrence.js'
import { effectiveStart } from '../model/store.js'
import { formatRange, formatTime, todayKey } from '../lib/dates.js'
import { chipHtml, escapeHtml, isMissed } from './chip.js'
import { holidayOn } from '../lib/holidays.js'
import { holidayArt } from './holidayArt.js'
import { attachDrag, inRect, lift } from './drag.js'
import {
  HOUR_PX, DAY_MINUTES, snap, pxToMinutes, minutesToPx, overlaps, spanText, daySummary, focusCapacity, capacityText, fillFocusBlock,
  autoPlaceRoutines,
} from './timeline.js'

const OPEN_AT_HOUR = 7
const MIN_HOURS = 0.25
const HOLD_MS = 400
const MIN_BLOCK_PX = 22 // keeps a 15-minute block grabbable
const GRAB_OFFSET_MAX = 20 // when grabbing a panel chip, how far below the pointer its top sits
const TIMELINE_PX = 24 * HOUR_PX
const nowMinutes = () => {
  const n = new Date()
  return n.getHours() * 60 + n.getMinutes()
}

const blockHeight = (minutes) => Math.max(MIN_BLOCK_PX, minutesToPx(minutes, HOUR_PX) - 3)

const hoursText = (h) => formatDuration(h)

function summaryText(s) {
  const focus = s.focusHours > 0
    ? ` · Focus time ${hoursText(s.focusHours)} (${hoursText(s.focusFreeHours)} free)` : ''
  const base = `Events ${hoursText(s.eventHours)}${focus} · To-dos ${hoursText(s.todoHours)} (${hoursText(s.placedHours)} placed)`
  return s.freeAfter === null ? base : `${base} · Free after ${formatTime(s.freeAfter)}`
}

function hourLines() {
  let out = ''
  for (let h = 0; h < 24; h++) {
    out += `<div class="hr" style="top:${h * HOUR_PX}px"><span>${formatTime(h * 60)}</span></div>`
  }
  return out
}

export function renderDayView(root, {
  store, dayKey, today, mode,
  onEditTodo, onEditEvent, onToggleDone, onAddFocus,
  scrollTop = OPEN_AT_HOUR * HOUR_PX,
  routineHtml = '', // today's routine card, at the top of the panel
}) {
  const doc = store.getDoc()
  const occurrences = occurrencesOn(doc, dayKey)
  const todos = store.todosFor(dayKey, today).map((t) => ({ todo: t, start: effectiveStart(t, today), auto: false }))
  const phone = mode === 'phone'

  const toMinutes = (t) => Math.min(t.todo.hours * 60, DAY_MINUTES - t.start)
  const spanOf = (t) => ({ start: t.start, end: t.start + toMinutes(t) })
  // Focus time blocks are containers for to-dos: a to-do over one is not a clash.
  const events = occurrences.filter((o) => o.kind !== 'focus')
  const focusBlocks = occurrences.filter((o) => o.kind === 'focus')

  // Routines set to auto-schedule, with no time of their own, take a time in Focus time
  // (worked out here, never written; dragging one gives it a real time).
  const autoRoutine = (t) => {
    const routine = t.start === null && t.todo.routineId ? store.routineFor(t.todo.routineId) : null
    return routine?.auto ? routine : null
  }
  const autoWanted = todos.filter(autoRoutine)
  const autoStarts = autoPlaceRoutines(
    occurrences,
    todos.filter((t) => t.start !== null).map(spanOf),
    autoWanted.map((t) => ({ id: t.todo.id, hours: t.todo.hours, order: autoRoutine(t).updatedAt })),
  )
  for (const t of autoWanted) {
    if (autoStarts.has(t.todo.id)) Object.assign(t, { start: autoStarts.get(t.todo.id), auto: true })
  }
  const noRoom = focusBlocks.length ? 'No room in Focus time' : 'No Focus time today'
  const notes = new Map(autoWanted.filter((t) => !t.auto).map((t) => [t.todo.id, noRoom]))
  todos.sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity))
  const placed = todos.filter((t) => t.start !== null)
  const loose = todos.filter((t) => t.start === null)
  const clashing = overlaps([
    ...events.map((o) => ({ id: `ev:${o.eventId}`, start: o.start, end: o.end })),
    ...placed.map((t) => ({ id: t.todo.id, ...spanOf(t) })),
  ])
  const placedSpans = placed.map(spanOf)
  const inFocus = (span) => focusBlocks.some((f) => span.start < f.end && f.start < span.end)
  // Fill avoids placed to-dos and ordinary events, so it never makes a clash.
  const waiting = loose.filter((t) => !notes.has(t.todo.id)).map((t) => t.todo)
  const fills = new Map(focusBlocks.map((f) =>
    [f, fillFocusBlock(f, [...placedSpans, ...events], waiting, today)]))

  const foHtml = focusBlocks.map((f) => {
    const free = focusCapacity(f, placedSpans)
    const capCls = free < 0 ? ' over' : free === 0 ? ' full' : ''
    return `<div class="blk fo" data-event-id="${escapeHtml(f.eventId)}" data-date="${escapeHtml(f.date)}" ` +
      `style="top:${minutesToPx(f.start, HOUR_PX)}px;height:${minutesToPx(f.end - f.start, HOUR_PX) - 3}px">` +
      `<div class="fo-head"><span class="fo-title">${escapeHtml(displayTitle(f))}<span class="fo-sep"> · </span>` +
      `<span class="fo-when">${spanText(f.start, f.end)}</span></span>` +
      `<span class="fo-cap${capCls}">${capacityText(free)}</span>` +
      (fills.get(f).length ? `<button type="button" class="fo-fill" title="Place waiting to-dos in this time">Fill</button>` : '') +
      `</div></div>`
  }).join('')
  const evHtml = events.map((o) =>
    `<div class="blk ev" data-event-id="${escapeHtml(o.eventId)}" data-date="${escapeHtml(o.date)}" ` +
    `style="top:${minutesToPx(o.start, HOUR_PX)}px;height:${minutesToPx(o.end - o.start, HOUR_PX) - 3}px">` +
    `<b>${escapeHtml(displayTitle(o))}</b> <span class="when">${formatRange(o.start, o.end)}</span></div>`).join('')
  const tdHtml = placed.map((t) =>
    `<div class="blk td${inFocus(spanOf(t)) ? ' inset' : ''}${clashing.has(t.todo.id) ? ' clash' : ''}${toMinutes(t) <= 60 ? ' short' : ''}${toMinutes(t) <= 30 ? ' tiny' : ''}` +
    `${t.auto ? ' auto' : ''}${isMissed(t.todo, today) ? ' missed' : ''}" data-id="${escapeHtml(t.todo.id)}" ` +
    `style="top:${minutesToPx(t.start, HOUR_PX)}px;height:${blockHeight(toMinutes(t))}px">` +
    `${chipHtml(t.todo, dayKey, today, { auto: t.auto, took: true })}<div class="rz" aria-label="Resize"></div></div>`).join('')
  const nowHtml = dayKey === today
    ? `<div class="now" style="top:${minutesToPx(nowMinutes(), HOUR_PX)}px"></div>` : ''

  const summary = summaryText(daySummary(occurrences, todos.map((t) => ({ hours: t.todo.hours, start: t.start }))))
  const chips = loose.map((t) => chipHtml(t.todo, dayKey, today, { note: notes.get(t.todo.id), took: true })).join('')
  const panel = phone
    ? `<div class="tray strip">${routineHtml}<div class="strip-row">${chips || '<span class="empty">Nothing waiting to be placed</span>'}</div>` +
      `<div class="strip-foot"><div class="sum">${escapeHtml(summary)}</div>` +
      (onAddFocus ? `<button type="button" class="btn fo-add">+ Focus time</button>` : '') + `</div></div>`
    : `<aside class="tray">${routineHtml}<h3>Not on the timeline yet</h3>` +
      `<p>Drag onto the timeline to give it a time.</p>${chips}<div class="sum">${escapeHtml(summary)}</div></aside>`
  const timeline =
    `<div class="tlwrap"><div class="tl" style="height:${TIMELINE_PX}px">${hourLines()}${foHtml}${evHtml}${tdHtml}${nowHtml}</div></div>`

  const holiday = holidayOn(dayKey)
  const holidayHtml = holiday
    ? `<div class="dv-hol" style="--hc:${holidayArt(holiday).color}">${escapeHtml(holiday)}</div>` : ''
  root.innerHTML =
    `<div class="dv ${phone ? 'phone' : 'pc'}">${holidayHtml}${phone ? panel : ''}` +
    `<div class="dvb">${timeline}${phone ? '' : panel}</div></div>`

  const dv = root.querySelector('.dv')
  const wrap = root.querySelector('.tlwrap')
  const tl = root.querySelector('.tl')
  const tray = root.querySelector('.tray')
  wrap.scrollTop = scrollTop
  const todoById = new Map(todos.map((t) => [t.todo.id, t]))

  // Drag and resize. Everything is computed from the pointer and element rects, then the store is called once.
  const update = (id, patch) => store.updateTodo(id, patch, todayKey())
  // Never longer than the time left before 24:00, never shorter than 15 minutes.
  const resizedDuration = (ctx, dy) =>
    Math.max(MIN_HOURS * 60, Math.min(DAY_MINUTES - ctx.start, snap(ctx.hours * 60 + pxToMinutes(dy, HOUR_PX))))

  attachDrag(dv, {
    holdMs: HOLD_MS,
    pick(e) {
      const handle = e.target.closest('.rz')
      if (handle) {
        const block = handle.closest('.blk.td')
        const info = todoById.get(block.dataset.id)
        return { kind: 'resize', el: handle, block, id: block.dataset.id, hours: info.todo.hours, start: info.start, auto: info.auto, dy: 0, origHeight: block.style.height }
      }
      if (e.target.closest('.chk')) return null
      const el = e.target.closest('.blk.td, .tray .chip')
      const info = el && todoById.get(el.dataset.id)
      if (!info) return null
      const grab = e.clientY - el.getBoundingClientRect().top
      return { kind: 'move', el, id: info.todo.id, hold: phone, start: info.start, auto: info.auto, grab: el.matches('.blk.td') ? grab : Math.min(Math.max(grab, 0), GRAB_OFFSET_MAX) }
    },
    onStart(ctx) {
      if (ctx.kind === 'move') ctx.restore = lift(ctx.el)
      else ctx.el.style.touchAction = 'none'
    },
    onMove(ctx, dx, dy) {
      ctx.dy = dy
      if (ctx.kind === 'move') ctx.el.style.transform = `translate(${dx}px, ${dy}px)`
      else ctx.block.style.height = `${blockHeight(resizedDuration(ctx, dy))}px`
    },
    onEnd(ctx, e, cancelled) {
      if (ctx.kind === 'resize') {
        const hours = resizedDuration(ctx, ctx.dy) / 60
        ctx.el.style.touchAction = ''
        // An auto-placed routine keeps the time it showed at once it is resized.
        if (!cancelled && hours !== ctx.hours) update(ctx.id, ctx.auto ? { hours, start: ctx.start } : { hours })
        else ctx.block.style.height = ctx.origHeight
        return
      }
      // Move: put the element back first; a successful drop re-renders from the store.
      ctx.restore()
      if (cancelled) return
      if (inRect(tl.getBoundingClientRect(), e.clientX, e.clientY) && inRect(wrap.getBoundingClientRect(), e.clientX, e.clientY)) {
        const top = e.clientY - tl.getBoundingClientRect().top - ctx.grab
        const start = Math.min(Math.max(snap(pxToMinutes(top, HOUR_PX)), 0), DAY_MINUTES - 15)
        if (start !== ctx.start || ctx.auto) update(ctx.id, { start })
      } else if (inRect(tray.getBoundingClientRect(), e.clientX, e.clientY)) {
        // An auto-placed routine would only place itself again.
        if (ctx.start !== null && !ctx.auto) update(ctx.id, { start: null })
      }
    },
  })

  dv.addEventListener('click', (e) => {
    if (e.target.closest('.rz')) return
    if (e.target.closest('.fo-add')) { onAddFocus?.(); return }
    const fill = e.target.closest('.fo-fill')
    if (fill) {
      const block = focusBlocks[[...tl.querySelectorAll('.blk.fo')].indexOf(fill.closest('.blk.fo'))]
      // Worked out before the first write: each write re-renders the view.
      for (const { id, start } of fills.get(block) ?? []) update(id, { start })
      return
    }
    const item = e.target.closest('.blk.td, .chip')
    if (item) {
      if (e.target.closest('.chk')) onToggleDone?.(item.dataset.id)
      else onEditTodo?.(item.dataset.id)
      return
    }
    const ev = e.target.closest('.blk.ev, .blk.fo')
    if (ev) onEditEvent?.(ev.dataset.eventId, ev.dataset.date)
  })
}
