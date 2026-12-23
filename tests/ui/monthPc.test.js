import { chipHtml, escapeHtml } from '../../src/ui/chip.js'
import { renderMonthPc } from '../../src/ui/monthPc.js'
import { createStore } from '../../src/model/store.js'

test('chip shows hours, due oval and full name', () => {
  const el = document.createElement('div')
  el.innerHTML = chipHtml({ id:'a', name:'Study for data structures final', hours:3, due:'2026-12-22', planned:'2026-12-21', start:null, done:false }, '2026-12-21', '2026-12-20')
  expect(el.querySelector('.pill').textContent).toBe('Tue 22')
  expect(el.querySelector('.pill').style.getPropertyValue('--c')).toBe('#f08c2e')
  expect(el.querySelector('.chip').style.getPropertyValue('--c')).toBe('#f08c2e')
  expect(el.querySelector('b').textContent).toBe('Study for data structures final')
})
test('overdue chip says Overdue', () => { const el = document.createElement('div'); el.innerHTML = chipHtml({ id:'a', name:'x', hours:1, due:'2026-12-19', planned:'2026-12-20', start:null, done:false }, '2026-12-20', '2026-12-20'); expect(el.querySelector('.pill').textContent).toBe('Overdue') })
test('escapes names', () => { expect(escapeHtml('<b>&')).toBe('&lt;b&gt;&amp;') })
test('month cell shows event line, chips and hour total', () => {
  const s = createStore()
  s.addTodo({ name:'Lab report', hours:2, due:'2026-12-21', planned:'2026-12-20' })
  s.addTodo({ name:'Groceries', hours:1, due:'2026-12-26', planned:'2026-12-20' })
  s.addEvent({ title:'Work', start:540, end:1020, repeat:{ kind:'daily', days:[] }, from:'2026-12-01', until:null })
  const root = document.createElement('div')
  renderMonthPc(root, { store:s, year:2026, month0:11, today:'2026-12-20', onOpenDay(){}, onEditTodo(){}, onMoveTodo(){} })
  const cell = root.querySelector('[data-day="2026-12-20"]')
  expect(cell.classList.contains('today')).toBe(true)
  expect(cell.querySelector('.tot').textContent).toBe('3h')
  expect(cell.querySelector('.evl').textContent).toBe('Work 9–5')
  expect(cell.querySelectorAll('.chip')).toHaveLength(2)
})

test('clicks route to the right callbacks; total omitted when 0; done counted', () => {
  const s = createStore()
  const t = s.addTodo({ name:'Done thing', hours:5.5, due:'2026-12-25', planned:'2026-12-21' })
  s.updateTodo(t.id, { done:true }, '2026-12-20')
  const calls = []
  const root = document.createElement('div')
  renderMonthPc(root, { store:s, year:2026, month0:11, today:'2026-12-20',
    onOpenDay: (d) => calls.push(['day', d]), onEditTodo: (id) => calls.push(['edit', id]),
    onToggleDone: (id) => calls.push(['done', id]), onMoveTodo(){} })
  expect(root.querySelector('[data-day="2026-12-21"] .tot').textContent).toBe('5h 30m')
  expect(root.querySelector('[data-day="2026-12-22"] .tot')).toBeNull()
  expect(root.querySelector('[data-day="2026-12-01"]').classList.contains('past')).toBe(true)
  expect(root.querySelector('[data-day="2027-01-01"] .num').textContent).toBe('Jan 1')
  root.querySelector('.chip .chk').click()
  root.querySelector('.chip b').click()
  root.querySelector('[data-day="2026-12-22"]').click()
  expect(calls).toEqual([['done', t.id], ['edit', t.id], ['day', '2026-12-22']])
})

test('holiday cells get name, color and art; days outside the month are marked', () => {
  const s = createStore()
  const root = document.createElement('div')
  renderMonthPc(root, { store:s, year:2026, month0:11, today:'2026-12-20', onOpenDay(){}, onEditTodo(){}, onMoveTodo(){} })
  const xmas = root.querySelector('[data-day="2026-12-25"]')
  expect(xmas.classList.contains('holiday')).toBe(true)
  expect(xmas.style.getPropertyValue('--hc')).toBe('#3ccf7a')
  expect(xmas.querySelector('.hol').textContent).toBe('Christmas Day')
  expect(xmas.querySelector('.art svg')).not.toBeNull()
  expect(root.querySelector('[data-day="2026-12-24"]').classList.contains('holiday')).toBe(false)
  expect(root.querySelector('[data-day="2027-01-01"]').classList.contains('out')).toBe(true)
  expect(root.querySelector('[data-day="2027-01-01"] .hol').textContent).toBe("New Year's Day")
  expect(root.querySelector('[data-day="2026-12-01"]').classList.contains('out')).toBe(false)
})

test("Dec 31 shows New Year's Eve with its own art; joined names use the Eve's color", () => {
  const root = document.createElement('div')
  renderMonthPc(root, { store:createStore(), year:2027, month0:11, today:'2027-12-01', onOpenDay(){}, onEditTodo(){}, onMoveTodo(){} })
  const cell = root.querySelector('[data-day="2027-12-31"]')
  expect(cell.querySelector('.hol').textContent).toBe("New Year's Eve · New Year's Day (observed)")
  expect(cell.style.getPropertyValue('--hc')).toBe('#e2b714')
  expect(cell.querySelector('.art svg')).not.toBeNull()
})

test('To-do time shows as its own month line style', () => {
  const s = createStore()
  s.addEvent({ title:'Work', start:540, end:1020, repeat:{ kind:'daily', days:[] }, from:'2026-12-01', until:null })
  s.addEvent({ kind:'focus', title:'To-do time', start:1080, end:1200, repeat:{ kind:'weekdays', days:[] }, from:'2026-12-01', until:null })
  const root = document.createElement('div')
  renderMonthPc(root, { store:s, year:2026, month0:11, today:'2026-12-20', onOpenDay(){}, onEditTodo(){}, onMoveTodo(){} })
  const lines = [...root.querySelectorAll('[data-day="2026-12-21"] .evl')]
  expect(lines.map((l) => [l.className, l.textContent])).toEqual([['evl', 'Work 9–5'], ['evl fo', 'To-do time 6–8']])
  expect(root.querySelectorAll('[data-day="2026-12-20"] .evl.fo')).toHaveLength(0) // Sunday
})
