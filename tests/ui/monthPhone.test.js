import { renderMonthPhone } from '../../src/ui/monthPhone.js'
import { createStore } from '../../src/model/store.js'

const TODAY = '2026-12-20'

function setup(extra = {}) {
  const s = createStore()
  const ids = []
  for (let i = 0; i < 6; i++) {
    ids.push(s.addTodo({ name: `Task ${i}`, hours: 1, due: i === 0 ? '2026-12-21' : '2026-12-30', planned: TODAY }).id)
  }
  const d = s.addTodo({ name: 'Finished', hours: 0.5, due: '2026-12-21', planned: TODAY })
  s.updateTodo(d.id, { done: true }, TODAY)
  s.addEvent({ title: 'Work', start: 540, end: 1020, repeat: { kind: 'none', days: [] }, from: TODAY, until: null })
  const calls = []
  const root = document.createElement('div')
  renderMonthPhone(root, {
    store: s, year: 2026, month0: 11, today: TODAY, selectedDay: TODAY,
    onSelect: (k) => calls.push(['select', k]),
    onOpenDay: (k) => calls.push(['open', k]),
    onToggleDone: (id) => calls.push(['done', id]),
    onEditTodo: (id) => calls.push(['edit', id]),
    onSwipe: (n) => calls.push(['swipe', n]),
    ...extra,
  })
  return { root, calls, s, d }
}

test('cell shows max 4 dots plus +N, done to-dos get none', () => {
  const { root } = setup()
  const cell = root.querySelector('[data-day="2026-12-20"]')
  expect(cell.querySelectorAll('.dot')).toHaveLength(4)
  expect(cell.querySelector('.more').textContent).toBe('+2')
  expect(root.querySelector('[data-day="2026-12-21"] .dot')).toBeNull()
})

test('dot colors follow urgency', () => {
  const { root } = setup()
  const dots = root.querySelectorAll('[data-day="2026-12-20"] .dot')
  expect(dots[0].style.getPropertyValue('--c')).toBe('#e5484d')
  expect(dots[1].style.getPropertyValue('--c')).toBe('#9aa5ad')
})

test('today and selected markers', () => {
  const { root } = setup()
  const cell = root.querySelector('[data-day="2026-12-20"]')
  expect(cell.classList.contains('today')).toBe(true)
  expect(cell.classList.contains('selected')).toBe(true)
  expect(root.querySelector('[data-day="2026-12-22"]').classList.contains('selected')).toBe(false)
})

test('selected-day list: header, hours, event, 7 chips incl. done', () => {
  const { root } = setup()
  expect(root.querySelector('.sel-head h2').textContent).toBe('Sun, Dec 20')
  expect(root.querySelector('.sel-head .tot').textContent).toBe('6h 30m')
  expect(root.querySelector('.sel .evl').textContent).toBe('Work 9–5')
  expect(root.querySelectorAll('.sel .chip')).toHaveLength(7)
  expect(root.querySelectorAll('.sel .chip.done')).toHaveLength(1)
})

test('tapping other day selects, selected day opens, Open day button opens', () => {
  const { root, calls } = setup()
  root.querySelector('[data-day="2026-12-22"]').click()
  root.querySelector('[data-day="2026-12-20"]').click()
  root.querySelector('[data-act="open-day"]').click()
  expect(calls).toEqual([['select', '2026-12-22'], ['open', '2026-12-20'], ['open', '2026-12-20']])
})

test('chip checkbox toggles, chip body edits', () => {
  const { root, calls } = setup()
  const chip = root.querySelector('.sel .chip')
  chip.querySelector('.chk').click()
  chip.querySelector('b').click()
  expect(calls).toEqual([['done', chip.dataset.id], ['edit', chip.dataset.id]])
})

function swipe(el, dx, dy) {
  const ev = (type, x, y) => {
    const e = new Event(type, { bubbles: true })
    Object.assign(e, { clientX: x, clientY: y, pointerId: 1 })
    el.dispatchEvent(e)
  }
  ev('pointerdown', 200, 200)
  ev('pointerup', 200 + dx, 200 + dy)
}

test('horizontal swipe over 60px changes month; short or vertical does not', () => {
  const { root, calls } = setup()
  const grid = root.querySelector('.pgrid')
  swipe(grid, -80, 10)
  swipe(grid, 80, 0)
  swipe(grid, -40, 0)
  swipe(grid, -90, 120)
  expect(calls).toEqual([['swipe', 1], ['swipe', -1]])
})

test('holiday dates are marked in the grid and named in the selected-day header', () => {
  const { root } = setup({ selectedDay: '2026-12-25' })
  const cell = root.querySelector('[data-day="2026-12-25"]')
  expect(cell.classList.contains('holiday')).toBe(true)
  expect(cell.style.getPropertyValue('--hc')).toBe('#3ccf7a')
  expect(root.querySelector('[data-day="2026-12-24"]').classList.contains('holiday')).toBe(false)
  expect(root.querySelector('.sel-hol').textContent).toBe('Christmas Day')
})
test('no holiday line on an ordinary day', () => {
  const { root } = setup()
  expect(root.querySelector('.sel-hol')).toBeNull()
})

test('selected-day list shows Focus time with its own line style', () => {
  const s = createStore()
  s.addEvent({ kind: 'focus', title: 'Focus time', start: 1080, end: 1200, repeat: { kind: 'weekdays', days: [] }, from: '2026-12-01', until: null })
  const root = document.createElement('div')
  renderMonthPhone(root, { store: s, year: 2026, month0: 11, today: '2026-12-20', selectedDay: '2026-12-21' })
  const line = root.querySelector('.sel .evl')
  expect(line.className).toBe('evl fo')
  expect(line.textContent).toBe('Focus time 6–8')
})

test('routine days count as neutral dots and list in the selected day with ↻', () => {
  const s = createStore()
  s.addRoutine({ name: 'Review notes', hours: 0.5, repeat: { kind: 'daily', days: [] }, from: '2026-12-18', auto: true })
  const root = document.createElement('div')
  renderMonthPhone(root, { store: s, year: 2026, month0: 11, today: TODAY, selectedDay: TODAY })
  expect(root.querySelectorAll('[data-day="2026-12-17"] .dot')).toHaveLength(0)
  expect(root.querySelector('[data-day="2026-12-18"] .dot').style.getPropertyValue('--c')).toBe('#9aa5ad') // missed: neutral
  expect(root.querySelectorAll('[data-day="2026-12-31"] .dot')).toHaveLength(1)
  expect(root.querySelector('.sel .chip .rep')).not.toBeNull()
})
