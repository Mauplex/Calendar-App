// Schedule tab: the typical week of repeating events and Focus time, and a "Your week" list.
// Edits made here apply from today on (main.js turns onEdit / onRetime into those edits).

import { formatDuration, formatRange, formatTime, parseKey, weekday, daysBetween } from '../lib/dates.js'
import { escapeHtml, REPEAT_GLYPH } from './chip.js'
import { attachDrag } from './drag.js'
import { HOUR_PX, DAY_MINUTES, snap, pxToMinutes, minutesToPx, spanText, focusCapacity, capacityText } from './timeline.js'
import {
  weekTemplate, daysSummary, weeklyMinutes, lanes, scheduleRoutines, routineWeeklyMinutes, routinesForWeekday,
} from './schedule.js'
import { displayTitle } from '../model/recurrence.js'

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const DOW_LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const OPEN_AT_HOUR = 7
const HOLD_MS = 400
const MIN_BLOCK_PX = 22
const TIMELINE_PX = 24 * HOUR_PX

const hours = (minutes) => formatDuration(minutes / 60)
const blockHeight = (minutes) => Math.max(MIN_BLOCK_PX, minutesToPx(minutes, HOUR_PX) - 3)

// "Jan 31", with the year when it is far off.
function shortDate(key, today) {
  const d = parseKey(key)
  const far = daysBetween(today, key) > 300
  return `${MON[d.getMonth()]} ${d.getDate()}${far ? `, ${d.getFullYear()}` : ''}`
}

function hourLines() {
  let out = ''
  for (let h = 0; h < 24; h++) {
    out += `<div class="hr" style="top:${h * HOUR_PX}px"><span>${formatTime(h * 60)}</span></div>`
  }
  return out
}

// placedSpans: the routines placed in this day's Focus time ([{start, end}]), for its capacity line.
function blockHtml(b, { lane }, placedSpans) {
  const cls = b.kind === 'focus' ? 'fo' : 'ev'
  const short = b.end - b.start <= 45 ? ' short' : ''
  // Overlaps cascade: the first block keeps the full width, each later one is indented and on top.
  const side = lane > 0 ? `left:${Math.min(lane * 28, 56)}%;z-index:${lane + 1};` : ''
  // Focus time holding routines: on the PC's narrow columns its head keeps only time and capacity.
  const holds = b.kind === 'focus' && placedSpans.some((p) => p.start < b.end && b.start < p.end) ? ' holds' : ''
  const body = b.kind === 'focus'
    ? focusHead(b, placedSpans)
    : `<span class="sb-label"><b>${escapeHtml(b.title)}</b><span class="when"> · ${formatRange(b.start, b.end)}</span></span>`
  return `<div class="blk sb ${cls}${short}${holds}${lane > 0 ? ' over' : ''}" data-sid="${escapeHtml(b.series.id)}" ` +
    `style="top:${minutesToPx(b.start, HOUR_PX)}px;height:${blockHeight(b.end - b.start)}px;${side}">` +
    `${body}<div class="rz" aria-label="Resize"></div></div>`
}

// Focus time: its label and "30m free" / "Full" on the right, like the day view, so the routines
// placed in it (inset on the left) never cover them.
function focusHead(b, placedSpans) {
  const free = focusCapacity(b, placedSpans)
  const capCls = free < 0 ? ' over' : free === 0 ? ' full' : ''
  return `<div class="fo-head"><span class="fo-title"><b>${escapeHtml(b.title)}</b><span class="fo-sep"> · </span>` +
    `<span class="fo-when">${formatRange(b.start, b.end)}</span></span>` +
    `<span class="fo-cap${capCls}">${capacityText(free)}</span></div>`
}

// A routine placed in Focus time: a compact to-do block (↻, duration, name), no checkbox or due oval.
function routineBlockHtml({ routine, start }) {
  const minutes = Math.min(Math.round(routine.hours * 60), DAY_MINUTES - start)
  const size = (minutes <= 60 ? ' short' : '') + (minutes <= 30 ? ' tiny' : '')
  return `<div class="blk td inset auto sch-rt${size}" data-rid="${escapeHtml(routine.id)}" role="button" tabindex="0" ` +
    `title="${escapeHtml(`${routine.name} · ${formatDuration(routine.hours)}`)}" ` +
    `style="top:${minutesToPx(start, HOUR_PX)}px;height:${blockHeight(minutes)}px">` +
    `<div class="chip routine"><b>${REPEAT_GLYPH}${escapeHtml(routine.name)}</b>` +
    `<span class="hrs">${escapeHtml(formatDuration(routine.hours))}</span></div></div>`
}

const NOTE = { 'no-room': 'no room', 'no-focus': 'no Focus time' }
// A routine with no place in the grid: "↻ Review notes · 30m", with a hint when auto couldn't place it.
function routineChipHtml({ routine, reason }) {
  const note = NOTE[reason]
  return `<button type="button" class="sch-rchip sch-rt${note ? ' unfit' : ''}" data-rid="${escapeHtml(routine.id)}">` +
    `${REPEAT_GLYPH}<span class="sch-rname">${escapeHtml(routine.name)}</span>` +
    `<span class="sch-rdur"> · ${escapeHtml(formatDuration(routine.hours))}</span>` +
    (note ? `<span class="sch-rnote">${note}</span>` : '') + `</button>`
}

const chipsHtml = (unplaced, extra = '') => (unplaced.length
  ? `<div class="sch-chips${extra}">${unplaced.map(routineChipHtml).join('')}</div>` : '')

function columnHtml(day, w, rt) {
  const ls = lanes(day)
  const spans = rt.placed.map((p) => ({ start: p.start, end: p.start + Math.round(p.routine.hours * 60) }))
  return `<div class="sch-col" data-w="${w}">${day.map((b, i) => blockHtml(b, ls[i], spans)).join('')}` +
    `${rt.placed.map(routineBlockHtml).join('')}</div>`
}

function rowHtml(series, today) {
  const kind = series.kind === 'focus' ? 'fo' : 'ev'
  const meta = [daysSummary(series.repeat), spanText(series.start, series.end)]
  if (series.from > today) meta.push(`from ${shortDate(series.from, today)}`)
  if (series.until) meta.push(`until ${shortDate(series.until, today)}`)
  return `<button type="button" class="sch-row" data-sid="${escapeHtml(series.id)}">` +
    `<span class="sch-dot ${kind}" aria-hidden="true"></span>` +
    `<span class="sch-main"><span class="sch-name">${escapeHtml(displayTitle(series))}</span>` +
    `<span class="sch-meta">${meta.map(escapeHtml).join('<span class="sep"> · </span>')}</span></span>` +
    `<span class="sch-hrs">${hours(weeklyMinutes(series))}/week</span></button>`
}

// A repeating to-do: "Review notes · Every day · 30m · 3h 30m/week".
function routineRowHtml(routine, today) {
  const meta = [daysSummary(routine.repeat), formatDuration(routine.hours)]
  if (routine.from > today) meta.push(`from ${shortDate(routine.from, today)}`)
  if (routine.until) meta.push(`until ${shortDate(routine.until, today)}`)
  return `<button type="button" class="sch-row rt" data-rid="${escapeHtml(routine.id)}">` +
    `<span class="sch-rep" role="img" aria-label="Repeats">↻</span>` +
    `<span class="sch-main"><span class="sch-name">${escapeHtml(routine.name)}</span>` +
    `<span class="sch-meta">${meta.map(escapeHtml).join('<span class="sep"> · </span>')}</span></span>` +
    `<span class="sch-hrs">${hours(routineWeeklyMinutes(routine))}/week</span></button>`
}

function footText(totals) {
  const parts = [`Events ${hours(totals.event)}`]
  if (totals.focus > 0) parts.push(`Focus time ${hours(totals.focus)}`)
  if (totals.routines > 0) parts.push(`Routines ${hours(totals.routines)}`)
  return `${parts.join(' · ')} per week`
}

// weekday: the day shown on the phone (defaults to today's). scrollTop keeps the grid's place
// across re-renders; without it the grid opens an hour before the earliest block.
export function renderSchedule(root, {
  store, today, mode, weekday: shownDay = weekday(today), scrollTop,
  onEdit, onEditRoutine, onRetime, onAdd, onSelectDay,
}) {
  const phone = mode === 'phone'
  const t = weekTemplate(store.getDoc(), today)
  const routines = scheduleRoutines(store.getDoc(), today)
  const totals = { ...t.totals, routines: routines.reduce((sum, r) => sum + routineWeeklyMinutes(r), 0) }
  const todayW = weekday(today)
  const doc = store.getDoc()
  const rts = t.days.map((day, w) => routinesForWeekday(doc, w, today, day))

  if (t.series.length === 0 && routines.length === 0) {
    root.innerHTML = `<div class="sch ${phone ? 'phone' : 'pc'}"><div class="sch-empty">` +
      `<p>Nothing in your schedule yet. Add your work shifts, classes and focus time.</p>` +
      `<button type="button" class="btn primary" data-act="sched-add">+ Add</button></div></div>`
    root.querySelector('[data-act="sched-add"]').addEventListener('click', () => onAdd?.())
    return
  }

  const shown = phone ? [shownDay] : [0, 1, 2, 3, 4, 5, 6]
  const head = phone
    ? `<div class="sch-days" role="group" aria-label="Day">` + DOW_LETTER.map((l, w) =>
      `<button type="button" class="sch-day${w === todayW ? ' today' : ''}" data-w="${w}" aria-label="${DOW_LONG[w]}" ` +
      `aria-pressed="${w === shownDay}">${l}</button>`).join('') + `</div>`
    : ''
  const dows = phone ? ''
    : `<div class="sch-dows">${DOW.map((d, w) => `<div class="sch-dh"><span class="sch-dow${w === todayW ? ' today' : ''}">${d}</span>` +
      `${chipsHtml(rts[w].unplaced)}</div>`).join('')}</div>`
  const dayChips = phone ? chipsHtml(rts[shownDay].unplaced, ' sch-chips-day') : ''
  const grid = `<div class="sch-wrap">${dows}<div class="sch-tl" style="height:${TIMELINE_PX}px">${hourLines()}` +
    `<div class="sch-cols" style="--cols:${shown.length}">${shown.map((w) => columnHtml(t.days[w], w, rts[w])).join('')}</div></div></div>`
  const list = `<section class="sch-week"><h3>Your week</h3><div class="sch-list">` +
    t.series.map((s) => rowHtml(s, today)).join('') + routines.map((r) => routineRowHtml(r, today)).join('') +
    `</div><p class="sch-foot">${escapeHtml(footText(totals))}</p></section>`

  root.innerHTML = `<div class="sch ${phone ? 'phone' : 'pc'}">${head}${dayChips}${grid}${list}</div>`

  const sch = root.querySelector('.sch')
  const wrap = root.querySelector('.sch-wrap')
  const earliest = Math.min(...t.days.flat().map((b) => b.start))
  wrap.scrollTop = scrollTop ?? Math.max(0, (Number.isFinite(earliest) ? Math.floor(earliest / 60) - 1 : OPEN_AT_HOUR)) * HOUR_PX

  const seriesById = new Map(t.series.map((s) => [s.id, s]))
  const twins = (id) => sch.querySelectorAll(`.sb[data-sid="${CSS.escape(id)}"]`)

  // Move (whole block) or resize (bottom edge); every day's copy of the series follows along.
  attachDrag(sch, {
    holdMs: HOLD_MS,
    pick(e) {
      const block = e.target.closest('.sb')
      const series = block && seriesById.get(block.dataset.sid)
      if (!series) return null
      const kind = e.target.closest('.rz') ? 'resize' : 'move'
      return { kind, el: block, series, hold: phone, dy: 0 }
    },
    onStart(ctx) {
      ctx.els = [...twins(ctx.series.id)]
      ctx.saved = ctx.els.map((el) => el.style.cssText)
      for (const el of ctx.els) { el.classList.add('dragging'); el.style.touchAction = 'none' }
    },
    onMove(ctx, _dx, dy) {
      ctx.dy = dy
      const { start, end } = changed(ctx)
      for (const el of ctx.els) {
        el.style.top = `${minutesToPx(start, HOUR_PX)}px`
        el.style.height = `${blockHeight(end - start)}px`
        showWhen(el, start, end)
      }
    },
    onEnd(ctx, _e, cancelled) {
      const { start, end } = changed(ctx)
      ctx.els.forEach((el, i) => { el.style.cssText = ctx.saved[i]; el.classList.remove('dragging') })
      for (const el of ctx.els) showWhen(el, ctx.series.start, ctx.series.end)
      if (cancelled || (start === ctx.series.start && end === ctx.series.end)) return
      onRetime?.(ctx.series.id, { start, end })
    },
  })

  function showWhen(el, start, end) {
    const when = el.querySelector('.when')
    if (when) when.textContent = ` · ${formatRange(start, end)}`
    const foWhen = el.querySelector('.fo-when')
    if (foWhen) foWhen.textContent = formatRange(start, end)
  }

  // The new start and end for the pointer's travel, snapped to 15 minutes and kept in the day.
  function changed(ctx) {
    const { start, end } = ctx.series
    const delta = pxToMinutes(ctx.dy, HOUR_PX)
    if (ctx.kind === 'resize') {
      return { start, end: Math.min(DAY_MINUTES, Math.max(start + 15, snap(end + delta))) }
    }
    const len = end - start
    const s = Math.min(DAY_MINUTES - len, Math.max(0, snap(start + delta)))
    return { start: s, end: s + len }
  }

  // Routine blocks are role=button: Enter / Space open them too.
  sch.addEventListener('keydown', (e) => {
    const rt = (e.key === 'Enter' || e.key === ' ') && e.target.closest('.blk.sch-rt')
    if (rt) { e.preventDefault(); onEditRoutine?.(rt.dataset.rid) }
  })

  sch.addEventListener('click', (e) => {
    const day = e.target.closest('.sch-day')
    if (day) { onSelectDay?.(Number(day.dataset.w)); return }
    const rt = e.target.closest('.sch-row.rt, .sch-rt')
    if (rt) { onEditRoutine?.(rt.dataset.rid); return }
    const item = e.target.closest('.sb, .sch-row')
    if (item && !e.target.closest('.rz')) onEdit?.(item.dataset.sid)
  })
}
