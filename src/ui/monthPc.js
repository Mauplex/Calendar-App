import { formatDuration } from '../lib/dates.js'
import { monthGrid, formatRange } from '../lib/dates.js'
import { occurrencesOn } from '../model/recurrence.js'
import { chipHtml, escapeHtml } from './chip.js'
import { attachDrag, inRect, lift } from './drag.js'
import { holidayOn } from '../lib/holidays.js'
import { holidayArt } from './holidayArt.js'

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function dayLabel(key) {
  const d = Number(key.slice(8))
  return d === 1 ? `${MON[Number(key.slice(5, 7)) - 1]} 1` : String(d)
}

function cellHtml(key, store, today, month0) {
  const todos = store.todosFor(key, today)
  const total = todos.reduce((sum, t) => sum + t.hours, 0)
  const holiday = holidayOn(key)
  const art = holidayArt(holiday)
  const cls = (key === today ? ' today' : key < today ? ' past' : '') +
    (Number(key.slice(5, 7)) - 1 !== month0 ? ' out' : '') + (art ? ' holiday' : '')
  const events = occurrencesOn(store.getDoc(), key)
    .map((o) => `<div class="evl">${escapeHtml(o.title)} ${formatRange(o.start, o.end)}</div>`)
    .join('')
  const chips = todos.map((t) => chipHtml(t, key, today)).join('')
  return (
    `<div class="day${cls}" data-day="${key}"${art ? ` style="--hc:${art.color}"` : ''}>` +
    (art ? `<div class="art" aria-hidden="true">${art.svg}</div>` : '') +
    `<div class="dh"><span class="num">${dayLabel(key)}</span>` +
    `${total > 0 ? `<span class="tot">${formatDuration(total)}</span>` : ''}</div>` +
    (holiday ? `<div class="hol">${escapeHtml(holiday)}</div>` : '') +
    `${events}${chips}</div>`
  )
}

export function renderMonthPc(
  root,
  { store, year, month0, today, onOpenDay, onEditTodo, onToggleDone, onMoveTodo },
) {
  const keys = monthGrid(year, month0)
  root.innerHTML =
    `<div class="month-pc" style="--weeks:${keys.length / 7}">` +
    `<div class="dows">${DOW.map((d) => `<div class="dow">${d}</div>`).join('')}</div>` +
    `<div class="grid">${keys.map((k) => cellHtml(k, store, today, month0)).join('')}</div></div>`

  // Drag a chip onto another day (immediately after 4 px of movement).
  attachDrag(root.querySelector('.month-pc'), {
    pick(e) {
      if (e.target.closest('.chk')) return null
      const el = e.target.closest('.chip')
      return el ? { el, id: el.dataset.id, from: el.closest('.day').dataset.day } : null
    },
    onStart: (ctx) => { ctx.restore = lift(ctx.el) },
    onMove: (ctx, dx, dy) => { ctx.el.style.transform = `translate(${dx}px, ${dy}px)` },
    onEnd(ctx, e, cancelled) {
      ctx.restore()
      if (cancelled) return
      const cell = [...root.querySelectorAll('.day')].find((d) => inRect(d.getBoundingClientRect(), e.clientX, e.clientY))
      if (cell && cell.dataset.day !== ctx.from) onMoveTodo?.(ctx.id, cell.dataset.day)
    },
  })

  root.querySelector('.grid').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip')
    if (chip) {
      if (e.target.closest('.chk')) onToggleDone?.(chip.dataset.id)
      else onEditTodo?.(chip.dataset.id)
      return
    }
    const day = e.target.closest('.day')
    if (day) onOpenDay?.(day.dataset.day)
  })
}
