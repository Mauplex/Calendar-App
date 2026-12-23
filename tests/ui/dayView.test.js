import { vi } from 'vitest'
import { renderDayView } from '../../src/ui/dayView.js'
import { createStore } from '../../src/model/store.js'
import { renderMonthPc } from '../../src/ui/monthPc.js'
import { renderLayout } from '../../src/ui/layout.js'

const DAY = '2026-12-21'
const TODAY = '2026-12-20'

function setup(mode = 'pc', extra = {}) {
  const s = createStore()
  const placed = s.addTodo({ name: 'Write lab report', hours: 3, due: '2026-12-22', planned: DAY, start: 1080 })
  const loose = s.addTodo({ name: 'Email advisor', hours: 0.5, due: '2026-12-30', planned: DAY })
  s.addEvent({ title: 'Work', start: 540, end: 1020, repeat: { kind: 'daily', days: [] }, from: '2026-12-01', until: null })
  const calls = { edit: [], event: [], done: [] }
  const root = document.createElement('div')
  document.body.append(root)
  renderDayView(root, {
    store: s, dayKey: DAY, today: TODAY, mode,
    onEditTodo: (id) => calls.edit.push(id),
    onEditEvent: (eventId, date) => calls.event.push([eventId, date]),
    onToggleDone: (id) => calls.done.push(id),
    ...extra,
  })
  return { s, root, placed, loose, calls }
}

afterEach(() => { document.body.innerHTML = ''; vi.useRealTimers() })

function fire(el, type, x, y, id = 1) {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 })
  Object.defineProperty(e, 'pointerId', { value: id })
  el.dispatchEvent(e)
  return e
}
const rect = (top, left, w, h) => ({ top, left, right: left + w, bottom: top + h, width: w, height: h, x: left, y: top })
function mockRects(root, tl = rect(0, 100, 400, 1056), tray = rect(0, 600, 240, 600)) {
  root.querySelector('.tl').getBoundingClientRect = () => tl
  root.querySelector('.tray').getBoundingClientRect = () => tray
  root.querySelector('.tlwrap').getBoundingClientRect = () => rect(tl.top, tl.left, tl.width, 1056)
  for (const b of root.querySelectorAll('.blk.td')) b.getBoundingClientRect = () => rect(tl.top + parseFloat(b.style.top), tl.left, tl.width, parseFloat(b.style.height))
}

test('placed to-do is positioned, unplaced to-do is in the panel', () => {
  const { root, placed, loose } = setup()
  const blk = root.querySelector(`.blk.td[data-id="${placed.id}"]`)
  expect(blk.style.top).toBe('792px')
  expect(blk.style.height).toBe(`${3 * 44 - 3}px`)
  expect(root.querySelector('.tl').style.height).toBe('1056px')
  expect(root.querySelector(`.tray .chip[data-id="${loose.id}"]`)).not.toBeNull()
  expect(root.querySelector(`.tl .chip[data-id="${loose.id}"]`)).toBeNull()
  expect(root.querySelector('.tray h3').textContent).toBe('Not on the timeline yet')
})

test('event block, clash class only on to-dos, summary text', () => {
  const { root, placed } = setup()
  const ev = root.querySelector('.blk.ev')
  expect(ev.style.top).toBe('396px')
  expect(ev.textContent).toContain('Work')
  expect(ev.classList.contains('clash')).toBe(false)
  expect(root.querySelector(`.blk.td[data-id="${placed.id}"]`).classList.contains('clash')).toBe(false) // 18:00 starts after the event ends at 17:00
  expect(root.querySelector('.sum').textContent).toBe('Events 8h · To-dos 3h 30m (3h placed) · Free after 9 PM')
})

test('clashing to-do gets clash class', () => {
  const { s, root } = setup()
  const t = s.addTodo({ name: 'Overlap', hours: 1, due: '2026-12-30', planned: DAY, start: 960 })
  renderDayView(root, { store: s, dayKey: DAY, today: TODAY, mode: 'pc' })
  expect(root.querySelector(`.blk.td[data-id="${t.id}"]`).classList.contains('clash')).toBe(true)
  expect(root.querySelector('.blk.ev').classList.contains('clash')).toBe(false)
})

test('block past midnight is clamped to 24:00; rolled to-do has no start', () => {
  const s = createStore()
  const late = s.addTodo({ name: 'Late', hours: 3, due: '2026-12-30', planned: DAY, start: 1380 })
  const old = s.addTodo({ name: 'Old', hours: 1, due: '2026-12-30', planned: '2026-12-10', start: 600 })
  const root = document.createElement('div')
  renderDayView(root, { store: s, dayKey: TODAY, today: TODAY, mode: 'pc' })
  expect(root.querySelector('.tl .blk.td')).toBeNull()
  expect(root.querySelector(`.tray .chip[data-id="${old.id}"]`)).not.toBeNull()
  renderDayView(root, { store: s, dayKey: DAY, today: TODAY, mode: 'pc' })
  expect(root.querySelector(`.blk.td[data-id="${late.id}"]`).style.height).toBe(`${44 - 3}px`)
})

test('opens scrolled to 7 AM', () => {
  const { root } = setup()
  expect(root.querySelector('.tlwrap').scrollTop).toBe(7 * 44)
})

test('phone mode renders the unplaced strip above the timeline', () => {
  const { root, loose } = setup('phone')
  const strip = root.querySelector('.strip')
  expect(strip).not.toBeNull()
  expect(strip.querySelector(`.chip[data-id="${loose.id}"]`)).not.toBeNull()
  expect(strip.compareDocumentPosition(root.querySelector('.tl')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

test('clicks: checkbox toggles, block opens form, event opens event editor', () => {
  const { root, placed, loose, calls, s } = setup()
  root.querySelector(`.tl .chip[data-id="${placed.id}"] .chk`).click()
  root.querySelector(`.tl .chip[data-id="${placed.id}"] b`).click()
  root.querySelector(`.tray .chip[data-id="${loose.id}"] b`).click()
  root.querySelector('.blk.ev').click()
  expect(calls.done).toEqual([placed.id])
  expect(calls.edit).toEqual([placed.id, loose.id])
  expect(calls.event).toEqual([[Object.keys(s.getDoc().events)[0], DAY]])
})

test('PC: dragging an unplaced chip onto the timeline sets a snapped start once', () => {
  const { root, s, loose } = setup('pc')
  mockRects(root)
  const spy = vi.spyOn(s, 'updateTodo')
  const chip = root.querySelector(`.tray .chip[data-id="${loose.id}"]`)
  fire(chip, 'pointerdown', 650, 30)
  fire(chip, 'pointermove', 640, 100)
  fire(chip, 'pointermove', 300, 500)
  fire(chip, 'pointerup', 300, 500)
  // grab offset clamps to 20px: top = 480px -> 654 min -> snaps to 660 (11 AM)
  expect(spy).toHaveBeenCalledTimes(1)
  expect(spy).toHaveBeenCalledWith(loose.id, { start: 660 }, expect.stringMatching(/^\d{4}-\d\d-\d\d$/))
})

test('PC: small movement is a click, not a drag', () => {
  const { root, s, loose, calls } = setup('pc')
  mockRects(root)
  const spy = vi.spyOn(s, 'updateTodo')
  const chip = root.querySelector(`.tray .chip[data-id="${loose.id}"]`)
  fire(chip, 'pointerdown', 650, 30)
  fire(chip, 'pointermove', 652, 32)
  fire(chip, 'pointerup', 652, 32)
  chip.querySelector('b').click()
  expect(spy).not.toHaveBeenCalled()
  expect(calls.edit).toEqual([loose.id])
})

test('click right after a drag is swallowed', () => {
  const { root, loose, calls } = setup('pc')
  mockRects(root)
  const chip = root.querySelector(`.tray .chip[data-id="${loose.id}"]`)
  fire(chip, 'pointerdown', 650, 30)
  fire(chip, 'pointermove', 300, 500)
  fire(chip, 'pointerup', 300, 500)
  chip.querySelector('b').click()
  expect(calls.edit).toEqual([])
})

test('dragging a placed block onto the panel unplaces it', () => {
  const { root, s, placed } = setup('pc')
  mockRects(root)
  const spy = vi.spyOn(s, 'updateTodo')
  const blk = root.querySelector(`.blk.td[data-id="${placed.id}"]`)
  fire(blk, 'pointerdown', 200, 800)
  fire(blk, 'pointermove', 400, 700)
  fire(blk, 'pointermove', 700, 200)
  fire(blk, 'pointerup', 700, 200)
  expect(spy).toHaveBeenCalledWith(placed.id, { start: null }, expect.any(String))
  expect(spy).toHaveBeenCalledTimes(1)
})

test('dropping outside both targets changes nothing', () => {
  const { root, s, placed } = setup('pc')
  mockRects(root)
  const spy = vi.spyOn(s, 'updateTodo')
  const blk = root.querySelector(`.blk.td[data-id="${placed.id}"]`)
  fire(blk, 'pointerdown', 200, 800)
  fire(blk, 'pointermove', 50, 800)
  fire(blk, 'pointerup', 50, 800)
  expect(spy).not.toHaveBeenCalled()
})

test('resize handle sets hours, snapped, minimum 0.25', () => {
  const { root, s, placed } = setup('pc')
  mockRects(root)
  const spy = vi.spyOn(s, 'updateTodo')
  const h = root.querySelector(`.blk.td[data-id="${placed.id}"] .rz`)
  fire(h, 'pointerdown', 200, 900)
  fire(h, 'pointermove', 200, 900 + 22) // +30 min
  fire(h, 'pointerup', 200, 922)
  expect(spy).toHaveBeenCalledWith(placed.id, { hours: 3.5 }, expect.any(String))
  spy.mockClear()
  fire(h, 'pointerdown', 200, 900)
  fire(h, 'pointermove', 200, 100)
  fire(h, 'pointerup', 200, 100)
  expect(spy).toHaveBeenCalledWith(placed.id, { hours: 0.25 }, expect.any(String))
})

test('phone: drag needs a 400 ms hold; moving early cancels so scrolling works', () => {
  vi.useFakeTimers()
  const { root, s, loose } = setup('phone')
  mockRects(root, rect(0, 0, 400, 1056), rect(-200, 0, 400, 100))
  const spy = vi.spyOn(s, 'updateTodo')
  const chip = root.querySelector(`.strip .chip[data-id="${loose.id}"]`)
  // moves 30px before the hold: no drag
  fire(chip, 'pointerdown', 50, -150)
  fire(chip, 'pointermove', 50, -120)
  vi.advanceTimersByTime(500)
  fire(chip, 'pointermove', 100, 500)
  fire(chip, 'pointerup', 100, 500)
  expect(spy).not.toHaveBeenCalled()
  // hold, then drag
  fire(chip, 'pointerdown', 50, -150)
  vi.advanceTimersByTime(450)
  fire(chip, 'pointermove', 100, 500)
  fire(chip, 'pointerup', 100, 500)
  expect(spy).toHaveBeenCalledTimes(1)
  expect(spy.mock.calls[0][1]).toHaveProperty('start')
})

test('month: dragging a chip to another day moves it', () => {
  const s = createStore()
  const t = s.addTodo({ name: 'Move me', hours: 1, due: '2026-12-30', planned: DAY })
  const spy = vi.fn()
  const root = document.createElement('div')
  renderMonthPc(root, { store: s, year: 2026, month0: 11, today: TODAY, onOpenDay() {}, onEditTodo() {}, onMoveTodo: spy })
  const target = root.querySelector('[data-day="2026-12-24"]')
  target.getBoundingClientRect = () => rect(100, 100, 100, 100)
  const chip = root.querySelector(`.chip[data-id="${t.id}"]`)
  fire(chip, 'pointerdown', 10, 10)
  fire(chip, 'pointermove', 150, 150)
  fire(chip, 'pointerup', 150, 150)
  expect(spy).toHaveBeenCalledTimes(1)
  expect(spy).toHaveBeenCalledWith(t.id, '2026-12-24')
})

test('layout shows a back button only when onBack is given', () => {
  const root = document.createElement('div')
  const calls = []
  renderLayout(root, { mode: 'pc', title: 'x', onBack: () => calls.push('back') })
  root.querySelector('[data-act="back"]').click()
  expect(calls).toEqual(['back'])
  renderLayout(root, { mode: 'pc', title: 'x' })
  expect(root.querySelector('[data-act="back"]')).toBeNull()
})

test('moving a placed block keeps the grab point: +44px moves exactly 60 min, small move does nothing', () => {
  const { root, s, placed } = setup('pc')
  mockRects(root)
  const spy = vi.spyOn(s, 'updateTodo')
  const blk = root.querySelector(`.blk.td[data-id="${placed.id}"]`)
  fire(blk, 'pointerdown', 200, 852) // 60px below the block top (792)
  fire(blk, 'pointermove', 200, 880)
  fire(blk, 'pointermove', 200, 896)
  fire(blk, 'pointerup', 200, 896)
  expect(spy).toHaveBeenCalledTimes(1)
  expect(spy).toHaveBeenCalledWith(placed.id, { start: 1140 }, expect.any(String))
  spy.mockClear()
  fire(blk, 'pointerdown', 200, 852)
  fire(blk, 'pointermove', 200, 857)
  fire(blk, 'pointerup', 200, 857)
  expect(spy).not.toHaveBeenCalled()
})

test('a 15-minute block keeps a grabbable body, and clicking the body opens the editor', () => {
  const { s, calls } = setup('pc')
  const t = s.addTodo({ name: 'Tiny', hours: 0.25, due: '2026-12-30', planned: DAY, start: 600 })
  const root = document.createElement('div')
  renderDayView(root, { store: s, dayKey: DAY, today: TODAY, mode: 'pc', onEditTodo: (id) => calls.edit.push(id) })
  const blk = root.querySelector(`.blk.td[data-id="${t.id}"]`)
  expect(parseFloat(blk.style.height)).toBeGreaterThanOrEqual(22)
  blk.click()
  expect(calls.edit).toEqual([t.id])
})

test('dropping over the header area (outside the visible timeline) does nothing', () => {
  const { root, s, loose } = setup('pc')
  mockRects(root)
  root.querySelector('.tlwrap').getBoundingClientRect = () => rect(100, 100, 400, 500)
  const spy = vi.spyOn(s, 'updateTodo')
  const chip = root.querySelector(`.tray .chip[data-id="${loose.id}"]`)
  fire(chip, 'pointerdown', 650, 30)
  fire(chip, 'pointermove', 300, 50)
  fire(chip, 'pointerup', 300, 50)
  expect(spy).not.toHaveBeenCalled()
})

test('resize never runs past 24:00', () => {
  const { root, s } = setup('pc')
  const t = s.addTodo({ name: 'Late', hours: 1, due: '2026-12-30', planned: DAY, start: 1380 })
  renderDayView(root, { store: s, dayKey: DAY, today: TODAY, mode: 'pc' })
  mockRects(root)
  const spy = vi.spyOn(s, 'updateTodo')
  const h = root.querySelector(`.blk.td[data-id="${t.id}"] .rz`)
  fire(h, 'pointerdown', 200, 900)
  fire(h, 'pointermove', 200, 1500)
  fire(h, 'pointerup', 200, 1500)
  expect(spy).not.toHaveBeenCalled() // already 1h to midnight: clamped to the same value
  expect(s.getDoc().todos[t.id].hours).toBe(1)
})

test('day view names the holiday, and nothing on ordinary days', () => {
  const s = createStore()
  const root = document.createElement('div')
  renderDayView(root, { store: s, dayKey: '2026-11-26', today: TODAY, mode: 'pc' })
  expect(root.querySelector('.dv-hol').textContent).toBe('Thanksgiving Day')
  renderDayView(root, { store: s, dayKey: DAY, today: TODAY, mode: 'phone' })
  expect(root.querySelector('.dv-hol')).toBeNull()
})

// Focus time blocks
function focusSetup(mode = 'pc', { placedStart = 1080 } = {}) {
  const s = createStore()
  s.addEvent({ title: 'Work', start: 540, end: 1020, repeat: { kind: 'daily', days: [] }, from: '2026-12-01', until: null })
  const focus = s.addEvent({ kind: 'focus', title: 'Focus time', start: 1080, end: 1200, repeat: { kind: 'weekdays', days: [] }, from: '2026-12-01', until: null })
  const placed = s.addTodo({ name: 'Read ch. 4', hours: 0.75, due: '2026-12-23', planned: DAY, start: placedStart })
  const soon = s.addTodo({ name: 'Quiz prep', hours: 1, due: '2026-12-22', planned: DAY })
  const later = s.addTodo({ name: 'Email advisor', hours: 0.25, due: '2026-12-30', planned: DAY })
  const calls = { event: [], focus: 0 }
  const root = document.createElement('div')
  document.body.append(root)
  renderDayView(root, {
    store: s, dayKey: DAY, today: TODAY, mode,
    onEditEvent: (eventId, date) => calls.event.push([eventId, date]),
    onAddFocus: () => calls.focus++,
  })
  return { s, root, focus, placed, soon, later, calls }
}

test('a Focus time block has its own style, header and capacity; ordinary events keep theirs', () => {
  const { root, focus } = focusSetup()
  const fo = root.querySelector('.blk.fo')
  expect(fo.dataset.eventId).toBe(focus.id)
  expect(fo.style.top).toBe('792px')
  expect(fo.style.height).toBe(`${2 * 44 - 3}px`)
  expect(fo.querySelector('.fo-title').textContent).toBe('Focus time · 6–8 PM')
  expect(fo.querySelector('.fo-cap').textContent).toBe('1h 15m free')
  expect(root.querySelectorAll('.blk.ev')).toHaveLength(1)
  expect(root.querySelector('.blk.ev').textContent).toContain('Work')
  // behind to-dos: rendered before them
  expect(fo.compareDocumentPosition(root.querySelector('.blk.td')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

test('a to-do over Focus time is inset and is not a clash; over an event or another to-do it is', () => {
  const { s, root, placed } = focusSetup()
  const placedCls = root.querySelector(`.blk.td[data-id="${placed.id}"]`).classList
  expect(placedCls.contains("inset")).toBe(true)
  expect(placedCls.contains("clash")).toBe(false)
  const overEvent = s.addTodo({ name: 'Late shift task', hours: 1, due: '2026-12-30', planned: DAY, start: 960 })
  const overTodo = s.addTodo({ name: 'Double booked', hours: 0.5, due: '2026-12-30', planned: DAY, start: 1110 })
  renderDayView(root, { store: s, dayKey: DAY, today: TODAY, mode: 'pc' })
  const cls = (t) => root.querySelector(`.blk.td[data-id="${t.id}"]`).classList
  expect(cls(overEvent).contains('clash')).toBe(true)
  expect(cls(overEvent).contains('inset')).toBe(false)
  expect(cls(placed).contains('clash')).toBe(true) // 6:00-6:45 overlaps Double booked 6:30-7:00
  expect(cls(overTodo).contains('clash')).toBe(true)
  expect(root.querySelector('.blk.fo').classList.contains('clash')).toBe(false)
  expect(root.querySelector('.fo-cap').textContent).toBe('45m free')
})

test('capacity says Full and over', () => {
  const { s, root, soon, later } = focusSetup()
  s.updateTodo(soon.id, { start: 1125 }, TODAY) // 7:05-ish: 6:45-7:45 with 45m placed before it
  s.updateTodo(later.id, { start: 1185 }, TODAY)
  renderDayView(root, { store: s, dayKey: DAY, today: TODAY, mode: 'pc' })
  expect(root.querySelector('.fo-cap').textContent).toBe('Full')
  s.updateTodo(later.id, { hours: 0.75 }, TODAY)
  renderDayView(root, { store: s, dayKey: DAY, today: TODAY, mode: 'pc' })
  expect(root.querySelector('.fo-cap').textContent).toBe('30m over')
  expect(root.querySelector('.fo-cap').classList.contains('over')).toBe(true)
})

test('Fill places the unplaced to-dos into the free time, most urgent first', () => {
  const { s, root, soon, later } = focusSetup()
  const spy = vi.spyOn(s, 'updateTodo')
  root.querySelector('.blk.fo .fo-fill').click()
  expect(spy.mock.calls.map((c) => [c[0], c[1]])).toEqual([[soon.id, { start: 1125 }], [later.id, { start: 1185 }]])
  expect(spy.mock.calls.every((c) => /^\d{4}-\d\d-\d\d$/.test(c[2]))).toBe(true)
})

test('no Fill button when the block is full or nothing is waiting', () => {
  const { s, root, soon, later } = focusSetup()
  s.updateTodo(soon.id, { start: 1125 }, TODAY)
  renderDayView(root, { store: s, dayKey: DAY, today: TODAY, mode: 'pc' })
  expect(root.querySelector('.fo-fill')).not.toBeNull() // Email advisor (15m) still fits
  s.updateTodo(later.id, { start: 1185 }, TODAY)
  renderDayView(root, { store: s, dayKey: DAY, today: TODAY, mode: 'pc' })
  expect(root.querySelector('.fo-fill')).toBeNull()
})

test('clicking the block opens the event form for that day; Fill does not', () => {
  const { root, focus, calls } = focusSetup()
  root.querySelector('.blk.fo .fo-head').click()
  root.querySelector('.blk.fo .fo-fill').click()
  expect(calls.event).toEqual([[focus.id, DAY]])
})

test('summary counts Focus time apart from events', () => {
  const { root } = focusSetup()
  expect(root.querySelector('.sum').textContent)
    .toBe('Events 8h · Focus time 2h (1h 15m free) · To-dos 2h (45m placed) · Free after 8 PM')
})

test('dropping a to-do inside a Focus time block places it as usual (snap 15)', () => {
  const { root, s, soon } = focusSetup()
  mockRects(root)
  const spy = vi.spyOn(s, 'updateTodo')
  const chip = root.querySelector(`.tray .chip[data-id="${soon.id}"]`)
  fire(chip, 'pointerdown', 650, 30)
  fire(chip, 'pointermove', 300, 400)
  fire(chip, 'pointerup', 300, 862) // top 842px -> 1148 min -> 1155 (7:15 PM)
  expect(spy).toHaveBeenCalledWith(soon.id, { start: 1155 }, expect.any(String))
})

test('phone: the day strip has a + Focus time button', () => {
  const { root, calls } = focusSetup('phone')
  const b = root.querySelector('.strip .fo-add')
  expect(b.textContent).toBe('+ Focus time')
  b.click()
  expect(calls.focus).toBe(1)
})

test('old data titled "To-do time" shows as Focus time in the day view and month lines', () => {
  const s = createStore()
  s.addEvent({ kind: 'focus', title: 'To-do time', start: 1080, end: 1200, repeat: { kind: 'weekdays', days: [] }, from: '2026-12-01', until: null })
  const root = document.createElement('div')
  renderDayView(root, { store: s, dayKey: DAY, today: TODAY, mode: 'pc' })
  expect(root.querySelector('.fo-title').textContent).toBe('Focus time · 6–8 PM')
  const m = document.createElement('div')
  renderMonthPc(m, { store: s, year: 2026, month0: 11, today: TODAY })
  expect(m.querySelector('.evl.fo').textContent).toBe('Focus time 6–8')
})

// Routines auto-scheduled into Focus time
function routineDay({ focus = true, today = TODAY } = {}) {
  const s = createStore()
  s.addEvent({ title: 'Work', start: 540, end: 1020, repeat: { kind: 'weekdays', days: [] }, from: '2026-12-01', until: null })
  if (focus) s.addEvent({ kind: 'focus', title: 'Focus time', start: 1080, end: 1200, repeat: { kind: 'weekdays', days: [] }, from: '2026-12-01', until: null })
  const manual = s.addTodo({ name: 'Lab report', hours: 0.5, due: '2026-12-22', planned: DAY, start: 1080 })
  const review = s.addRoutine({ name: 'Review notes', hours: 0.5, repeat: { kind: 'daily', days: [] }, from: '2026-12-01', auto: true })
  const drills = s.addRoutine({ name: 'Practice drills', hours: 0.75, repeat: { kind: 'weekdays', days: [] }, from: '2026-12-01', auto: true })
  const root = document.createElement('div')
  document.body.append(root)
  renderDayView(root, { store: s, dayKey: DAY, today, mode: 'pc' })
  return { s, root, manual, review, drills, id: (r) => `r:${r.id}@${DAY}` }
}

test('auto routines take free Focus time around a manual to-do, marked Auto and ↻; nothing is written', () => {
  const { s, root, review, drills, id } = routineDay()
  const a = root.querySelector(`.blk.td[data-id="${id(review)}"]`)
  const b = root.querySelector(`.blk.td[data-id="${id(drills)}"]`)
  expect(a.style.top).toBe(`${minutes(1110)}px`) // after the manual 6:00-6:30
  expect(b.style.top).toBe(`${minutes(1140)}px`)
  expect(a.classList.contains('auto')).toBe(true)
  expect(a.querySelector('.auto-tag').title).toBe('Placed automatically')
  expect(a.querySelector('.rep').getAttribute('aria-label')).toBe('Repeats')
  expect(root.querySelector('.fo-cap').textContent).toBe('15m free')
  expect(root.querySelector('.sum').textContent).toContain('(1h 45m placed)')
  expect(Object.keys(s.getDoc().todos)).toHaveLength(1)
})
const minutes = (m) => (m / 60) * 44

test('no Focus time: auto routines wait in the panel with a note', () => {
  const { root, review, id } = routineDay({ focus: false })
  const chip = root.querySelector(`.tray .chip[data-id="${id(review)}"]`)
  expect(chip.querySelector('.chip-note').textContent).toBe('No Focus time today')
})

test('no room left in Focus time: the note says so', () => {
  const { s, root, id } = routineDay()
  s.addTodo({ name: 'Big', hours: 1.5, due: '2026-12-22', planned: DAY, start: 1110 })
  renderDayView(root, { store: s, dayKey: DAY, today: TODAY, mode: 'pc' })
  const notes = [...root.querySelectorAll('.tray .chip-note')].map((n) => n.textContent)
  expect(notes).toEqual(['No room in Focus time', 'No room in Focus time'])
  expect(root.querySelector('.fo-fill')).toBeNull()
})

test('dragging an auto-placed routine stores a real start for that day', () => {
  const { s, root, review, id } = routineDay()
  mockRects(root)
  const blk = root.querySelector(`.blk.td[data-id="${id(review)}"]`)
  const y = parseFloat(blk.style.top) + 5
  fire(blk, 'pointerdown', 200, y)
  fire(blk, 'pointermove', 200, y + 30)
  fire(blk, 'pointermove', 200, y + 44)
  fire(blk, 'pointerup', 200, y + 44)
  expect(s.getDoc().todos[id(review)]).toMatchObject({ start: 1170, routineId: review.id, date: DAY })
})

test('a past routine day left undone shows as missed, with a neutral "Missed" oval', () => {
  const { root, review, id } = routineDay({ today: '2026-12-23' })
  const blk = root.querySelector(`.blk.td[data-id="${id(review)}"]`)
  expect(blk.classList.contains('missed')).toBe(true)
  expect(blk.querySelector('.pill').textContent).toBe('Missed')
})
