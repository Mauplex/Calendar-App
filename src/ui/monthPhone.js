import { formatDuration } from '../lib/dates.js'
import { monthGrid, parseKey, formatRange } from '../lib/dates.js'
import { urgency } from '../model/urgency.js'
import { occurrencesOn } from '../model/recurrence.js'
import { chipHtml, escapeHtml } from './chip.js'
import { holidayOn } from '../lib/holidays.js'
import { holidayArt } from './holidayArt.js'

const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MAX_DOTS = 4
const SWIPE_PX = 60

function cellHtml(key, store, today, selectedDay, month0) {
  const open = store.todosFor(key, today).filter((t) => !t.done)
  const dots = open.slice(0, MAX_DOTS)
    .map((t) => `<span class="dot" style="--c:${urgency(t.due, today, false).color}"></span>`).join('')
  const art = holidayArt(holidayOn(key))
  const more = open.length > MAX_DOTS ? `<span class="more">+${open.length - MAX_DOTS}</span>` : ''
  const cls = [
    'pcell',
    key === today ? 'today' : '',
    key === selectedDay ? 'selected' : '',
    Number(key.slice(5, 7)) - 1 !== month0 ? 'other' : '',
    art ? 'holiday' : '',
  ].filter(Boolean).join(' ')
  return (
    `<div class="${cls}" data-day="${key}" role="button"` +
    `${art ? ` style="--hc:${art.color}" title="${escapeHtml(holidayOn(key))}"` : ''}>` +
    `<span class="num">${Number(key.slice(8))}</span>` +
    `<span class="dots">${dots}${more}</span></div>`
  )
}

function selectedHtml(store, day, today) {
  const d = parseKey(day)
  const todos = store.todosFor(day, today)
  const total = todos.reduce((sum, t) => sum + t.hours, 0)
  const holiday = holidayOn(day)
  const events = occurrencesOn(store.getDoc(), day)
    .map((o) => `<div class="evl">${escapeHtml(o.title)} ${formatRange(o.start, o.end)}</div>`).join('')
  return (
    `<div class="sel-head"><h2>${DAY_NAMES[d.getDay()]}, ${MON[d.getMonth()]} ${d.getDate()}</h2>` +
    `${total > 0 ? `<span class="tot">${formatDuration(total)}</span>` : ''}` +
    `<button class="btn" data-act="open-day">Open day</button></div>` +
    (holiday ? `<div class="sel-hol" style="--hc:${holidayArt(holiday).color}">${escapeHtml(holiday)}</div>` : '') +
    `${events}` +
    (todos.length
      ? todos.map((t) => chipHtml(t, day, today)).join('')
      : `<p class="empty">Nothing planned</p>`)
  )
}

// Phone month: a dots grid with the selected day's list below it.
// onSwipe(+1 | -1) is called for a horizontal swipe (next / previous month).
export function renderMonthPhone(
  root,
  { store, year, month0, today, selectedDay, onSelect, onOpenDay, onEditTodo, onToggleDone, onSwipe },
) {
  const keys = monthGrid(year, month0)
  root.innerHTML =
    `<div class="month-phone">` +
    `<div class="pdows">${DOW.map((d) => `<div>${d}</div>`).join('')}</div>` +
    `<div class="pgrid" style="--weeks:${keys.length / 7}">` +
    `${keys.map((k) => cellHtml(k, store, today, selectedDay, month0)).join('')}</div>` +
    `<section class="sel">${selectedHtml(store, selectedDay, today)}</section></div>`

  const grid = root.querySelector('.pgrid')
  let down = null
  let swiped = false
  grid.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; swiped = false })
  grid.addEventListener('pointercancel', () => { down = null })
  grid.addEventListener('pointerup', (e) => {
    if (!down) return
    const dx = e.clientX - down.x
    const dy = e.clientY - down.y
    down = null
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
      swiped = true
      onSwipe?.(dx < 0 ? 1 : -1)
    }
  })
  grid.addEventListener('click', (e) => {
    if (swiped) { swiped = false; return }
    const cell = e.target.closest('.pcell')
    if (!cell) return
    if (cell.dataset.day === selectedDay) onOpenDay?.(selectedDay)
    else onSelect?.(cell.dataset.day)
  })

  const sel = root.querySelector('.sel')
  sel.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="open-day"]')) { onOpenDay?.(selectedDay); return }
    const chip = e.target.closest('.chip')
    if (!chip) return
    if (e.target.closest('.chk')) onToggleDone?.(chip.dataset.id)
    else onEditTodo?.(chip.dataset.id)
  })
}
