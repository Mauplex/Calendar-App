import { monthGrid, formatRange } from '../lib/dates.js'
import { occurrencesOn } from '../model/recurrence.js'
import { chipHtml, escapeHtml } from '../ui/chip.js'
import { allocateRows, shrinkStep } from './fit.js'
import { holidayOn } from '../lib/holidays.js'

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_TITLES = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function dayLabel(key) {
  const d = Number(key.slice(8))
  return d === 1 ? `${MON[Number(key.slice(5, 7)) - 1]} 1` : String(d)
}

function cellHtml(key, store, today, inMonth) {
  if (!inMonth) {
    return `<div class="pday outside" data-day="${key}"><div class="dh"><span class="num">${dayLabel(key)}</span></div></div>`
  }
  const events = occurrencesOn(store.getDoc(), key)
    .map((o) => `<div class="evl">${escapeHtml(o.title)} ${formatRange(o.start, o.end)}</div>`)
    .join('')
  const chips = store.todosFor(key, today).map((t) => chipHtml(t, key, today)).join('')
  const holiday = holidayOn(key)
  return (
    `<div class="pday" data-day="${key}"><div class="dh"><span class="num">${dayLabel(key)}</span></div>` +
    (holiday ? `<div class="phol">${escapeHtml(holiday)}</div>` : '') +
    `${events}${chips}</div>`
  )
}

// Builds the light-theme month page: title, weekday header, 7-column grid.
// Days outside the month stay in the grid but list nothing.
export function buildPrintMonth(store, year, month0, today) {
  const keys = monthGrid(year, month0)
  const prefix = `${year}-${String(month0 + 1).padStart(2, '0')}-`
  const weeks = []
  for (let i = 0; i < keys.length; i += 7) {
    weeks.push(`<div class="pweek">${keys.slice(i, i + 7).map((k) => cellHtml(k, store, today, k.startsWith(prefix))).join('')}</div>`)
  }
  const el = document.createElement('div')
  el.className = 'print-month'
  el.innerHTML =
    `<h1 class="ptitle">${MONTH_TITLES[month0]} ${year}</h1>` +
    `<div class="pdows">${DOW.map((d) => `<div class="dow">${d}</div>`).join('')}</div>` +
    `<div class="pgrid">${weeks.join('')}</div>`
  return el
}

// Rows share the page height by need. If the needs don't fit, the neediest rows
// shrink (down to 7 pt); only if that still isn't enough do rows keep their
// needed height and flow onto more pages. Each week is its own block, never split.
function fitGrid(root) {
  const grid = root.querySelector('.pgrid')
  const weeks = [...grid.children]
  const available = grid.clientHeight
  let pts = weeks.map(() => 9)
  const measure = () => {
    weeks.forEach((w, i) => { w.style.height = 'auto'; w.style.fontSize = `${pts[i]}pt` })
    return weeks.map((w) => w.getBoundingClientRect().height)
  }
  let needs = measure()
  let result = allocateRows(needs, available)
  while (!result.fits) {
    const next = shrinkStep(needs, pts)
    if (!next) break
    pts = next
    needs = measure()
    result = allocateRows(needs, available)
  }
  weeks.forEach((w, i) => { w.style.height = `${result.heights[i]}px` })
  if (!result.fits) root.classList.add('multipage')
}

export function printMonth(store, year, month0, today) {
  document.getElementById('print-root')?.remove()
  const root = document.createElement('div')
  root.id = 'print-root'
  root.appendChild(buildPrintMonth(store, year, month0, today))
  document.body.appendChild(root)

  const cleanup = () => {
    window.removeEventListener('afterprint', cleanup)
    root.remove()
  }
  window.addEventListener('afterprint', cleanup)
  try {
    // Measure at the real page size while hidden from view.
    root.classList.add('measuring')
    fitGrid(root)
    root.classList.remove('measuring')
    window.print()
  } catch (err) {
    console.error('Printing failed', err)
    cleanup()
  }
}
