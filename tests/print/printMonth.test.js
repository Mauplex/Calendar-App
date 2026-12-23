import { buildPrintMonth, printMonth } from '../../src/print/printMonth.js'
import { createStore } from '../../src/model/store.js'

function crowded() {
  const s = createStore()
  for (let i = 0; i < 12; i++) s.addTodo({ name: `Task number ${i} with a fairly long name`, hours: 1, due: '2026-12-28', planned: '2026-12-20' })
  s.addTodo({ name: 'Outside', hours: 1, due: '2026-12-30', planned: '2026-11-29' })
  s.addEvent({ title: 'Work', start: 540, end: 1020, repeat: { kind: 'daily', days: [] }, from: '2026-12-01', until: null })
  return s
}

test('title and all 12 chips on a crowded day', () => {
  const el = buildPrintMonth(crowded(), 2026, 11, '2026-12-01')
  expect(el.querySelector('.ptitle').textContent).toBe('December 2026')
  expect(el.querySelectorAll('[data-day="2026-12-20"] .chip')).toHaveLength(12)
  expect(el.querySelector('[data-day="2026-12-20"] .evl').textContent).toBe('Work 9–5')
  expect(el.querySelectorAll('.dow')).toHaveLength(7)
})
test('out-of-month days are blank and list no to-dos or events', () => {
  const el = buildPrintMonth(crowded(), 2026, 11, '2026-12-01')
  const out = el.querySelector('[data-day="2026-11-29"]')
  expect(out.classList.contains('outside')).toBe(true)
  expect(out.querySelectorAll('.chip')).toHaveLength(0)
  expect(out.querySelectorAll('.evl')).toHaveLength(0)
})
test('done to-dos get the done class', () => {
  const s = createStore()
  const t = s.addTodo({ name: 'x', hours: 1, due: '2026-12-25', planned: '2026-12-21' })
  s.updateTodo(t.id, { done: true }, '2026-12-20')
  const el = buildPrintMonth(s, 2026, 11, '2026-12-20')
  expect(el.querySelectorAll('[data-day="2026-12-21"] .chip.done')).toHaveLength(1)
})
test('printMonth appends root, prints, removes on afterprint', () => {
  window.print = vi.fn()
  printMonth(crowded(), 2026, 11, '2026-12-01')
  expect(window.print).toHaveBeenCalled()
  expect(document.getElementById('print-root')).not.toBeNull()
  window.dispatchEvent(new Event('afterprint'))
  expect(document.getElementById('print-root')).toBeNull()
})
test('printMonth cleans up if print throws', () => {
  window.print = vi.fn(() => { throw new Error('x') })
  printMonth(crowded(), 2026, 11, '2026-12-01')
  expect(document.getElementById('print-root')).toBeNull()
})

test('holiday names print in their cells, without art', () => {
  const el = buildPrintMonth(createStore(), 2026, 11, '2026-12-01')
  expect(el.querySelector('[data-day="2026-12-25"] .phol').textContent).toBe('Christmas Day')
  expect(el.querySelector('svg')).toBeNull()
  expect(el.querySelector('[data-day="2026-12-31"] .phol').textContent).toBe("New Year's Eve")
  expect(el.querySelectorAll('.phol')).toHaveLength(2)
})

test('Focus time prints as its own, distinguishable line', () => {
  const s = createStore()
  s.addEvent({ kind: 'focus', title: 'Focus time', start: 1080, end: 1200, repeat: { kind: 'weekdays', days: [] }, from: '2026-12-01', until: null })
  const el = buildPrintMonth(s, 2026, 11, '2026-12-01')
  const line = el.querySelector('[data-day="2026-12-21"] .evl')
  expect(line.className).toBe('evl fo')
  expect(line.textContent).toBe('Focus time 6–8')
})

test('routine days print on their days with ↻', () => {
  const s = createStore()
  s.addRoutine({ name: 'Review notes', hours: 0.5, repeat: { kind: 'weekdays', days: [] }, from: '2026-12-01', auto: true })
  const el = buildPrintMonth(s, 2026, 11, '2026-12-01')
  expect(el.querySelector('[data-day="2026-12-01"] .chip').textContent).toContain('↻Review notes')
  expect(el.querySelectorAll('[data-day="2026-12-05"] .chip')).toHaveLength(0) // Saturday
})
