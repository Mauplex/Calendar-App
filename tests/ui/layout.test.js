import { renderLayout } from '../../src/ui/layout.js'

test('phone layout: bottom bar with five buttons, no Print, header has title', () => {
  const root = document.createElement('div')
  const calls = []
  const content = renderLayout(root, {
    mode: 'phone', title: 'December 2026', status: 'Synced',
    onPrev: () => calls.push('prev'), onNext: () => calls.push('next'), onToday: () => calls.push('today'),
    onAddTodo: () => calls.push('todo'), onAddEvent: () => calls.push('event'), onPrint: () => calls.push('print'),
    onAddFocus: () => calls.push('focus'),
  })
  expect(content.classList.contains('content')).toBe(true)
  expect(root.querySelector('.top .title').textContent).toBe('December 2026')
  expect(root.querySelector('.top .status').textContent).toBe('Synced')
  const buttons = [...root.querySelectorAll('.bottom [data-act]')].map((b) => b.dataset.act)
  expect(buttons).toEqual(['prev', 'today', 'next', 'todo', 'event'])
  expect(root.querySelector('[data-act="print"]')).toBeNull()
  root.querySelector('[data-act="todo"]').click()
  expect(calls).toEqual(['todo'])
})

import { setStatus } from '../../src/ui/layout.js'

test('status slot is a button only when onStatusClick is given, on PC and phone', () => {
  for (const mode of ['pc', 'phone']) {
    const root = document.createElement('div')
    let clicks = 0
    renderLayout(root, { mode, title: 'T', status: 'Connect Dropbox', onStatusClick: () => clicks++ })
    const btn = root.querySelector('.top button.status')
    expect(btn.textContent).toBe('Connect Dropbox')
    btn.click()
    expect(clicks).toBe(1)
    const plain = document.createElement('div')
    renderLayout(plain, { mode, title: 'T', status: 'Synced' })
    expect(plain.querySelector('.top button.status')).toBeNull()
    expect(plain.querySelector('.top span.status').textContent).toBe('Synced')
  }
})

test('setStatus swaps the slot in place, adding or removing the button', () => {
  const root = document.createElement('div')
  renderLayout(root, { mode: 'pc', title: 'T', status: 'Synced' })
  let clicks = 0
  setStatus(root, 'Reconnect Dropbox', () => clicks++)
  root.querySelector('.top button.status').click()
  expect(clicks).toBe(1)
  setStatus(root, 'Synced')
  expect(root.querySelector('.top button.status')).toBeNull()
  expect(root.querySelector('.top .status').textContent).toBe('Synced')
})

test('phone mode shows the short status label, with the full text as its title', () => {
  const phone = document.createElement('div')
  renderLayout(phone, { mode: 'phone', title: 'Sun, Dec 20', status: 'Offline – changes saved here', statusShort: 'Offline' })
  const el = phone.querySelector('.top .status')
  expect(el.textContent).toBe('Offline')
  expect(el.title).toBe('Offline – changes saved here')
  const pc = document.createElement('div')
  renderLayout(pc, { mode: 'pc', title: 'December 2026', status: 'Offline – changes saved here', statusShort: 'Offline' })
  expect(pc.querySelector('.top .status').textContent).toBe('Offline – changes saved here')
  setStatus(phone, 'Reconnect Dropbox', () => {}, 'Reconnect')
  const btn = phone.querySelector('.top button.status')
  expect(btn.textContent).toBe('Reconnect')
  expect(btn.title).toBe('Reconnect Dropbox')
})

import { PHONE_MEDIA_QUERIES, layoutModeFrom } from '../../src/ui/layout.js'
test('layout mode is phone on a narrow screen or a phone in landscape', () => {
  expect(PHONE_MEDIA_QUERIES).toEqual(['(max-width: 640px)', '(pointer: coarse) and (max-height: 500px)'])
  const mm = (matching) => (q) => ({ matches: matching.includes(q) })
  expect(layoutModeFrom(mm(['(max-width: 640px)']))).toBe('phone')
  expect(layoutModeFrom(mm(['(pointer: coarse) and (max-height: 500px)']))).toBe('phone')
  expect(layoutModeFrom(mm([]))).toBe('pc')
  expect(layoutModeFrom(undefined)).toBe('pc')
})

test('view switch: Calendar | To-dos | Schedule, pressed state follows the view, clicks call onView', () => {
  for (const mode of ['pc', 'phone']) {
    const root = document.createElement('div')
    const calls = []
    renderLayout(root, { mode, title: 'December 2026', view: 'day', onView: (v) => calls.push(v),
      onPrev() {}, onNext() {}, onToday() {}, onAddTodo() {}, onAddEvent() {} })
    const seg = [...root.querySelectorAll('.top .seg button')]
    expect(seg.map((b) => b.textContent)).toEqual(['Calendar', 'To-dos', 'Schedule'])
    expect(seg.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false'])
    seg[1].click()
    seg[0].click()
    expect(calls).toEqual(['todos', 'month'])
  }
})

test('without onPrev the prev/today/next buttons are left out (To-dos tab)', () => {
  for (const mode of ['pc', 'phone']) {
    const root = document.createElement('div')
    renderLayout(root, { mode, title: 'To-dos', view: 'todos', onView() {}, onAddTodo() {}, onAddEvent() {} })
    const acts = [...root.querySelectorAll('.top [data-act], .bottom [data-act]')].map((b) => b.dataset.act)
    expect(acts).toEqual(['todo', 'event'])
    expect(root.querySelector('.seg [data-view="todos"]').getAttribute('aria-pressed')).toBe('true')
  }
})

test('gear button opens Appearance on PC and phone, only when onAppearance is given', () => {
  for (const mode of ['pc', 'phone']) {
    const root = document.createElement('div')
    let opened = 0
    renderLayout(root, { mode, title: 'December 2026', onAddTodo() {}, onAddEvent() {}, onAppearance: () => opened++ })
    const gear = root.querySelector('.top .btn.gear')
    expect(gear.getAttribute('aria-label')).toBe('Appearance')
    gear.click()
    expect(opened).toBe(1)
    const plain = document.createElement('div')
    renderLayout(plain, { mode, title: 'T', onAddTodo() {}, onAddEvent() {} })
    expect(plain.querySelector('.gear')).toBeNull()
  }
})

test('PC toolbar has + Focus time right after + Event; the phone bottom bar keeps five buttons', () => {
  const root = document.createElement('div')
  const calls = []
  renderLayout(root, { mode: 'pc', title: 'T', onAddTodo() {}, onAddEvent() {}, onAddFocus: () => calls.push('focus') })
  const acts = [...root.querySelectorAll('.bar [data-act]')].map((b) => b.dataset.act)
  expect(acts.slice(acts.indexOf('event'), acts.indexOf('event') + 2)).toEqual(['event', 'focus'])
  expect(root.querySelector('[data-act="focus"]').textContent).toBe('+ Focus time')
  root.querySelector('[data-act="focus"]').click()
  expect(calls).toEqual(['focus'])
  renderLayout(root, { mode: 'pc', title: 'T' })
  expect(root.querySelector('[data-act="focus"]')).toBeNull()
})

test('view switch: Calendar | To-dos | Schedule on PC and phone', () => {
  for (const mode of ['pc', 'phone']) {
    const root = document.createElement('div')
    const views = []
    renderLayout(root, { mode, title: 'Schedule', view: 'schedule', onView: (v) => views.push(v), onAddTodo() {}, onAddEvent() {} })
    const btns = [...root.querySelectorAll('.top .seg [data-view]')]
    expect(btns.map((b) => b.dataset.view)).toEqual(['month', 'todos', 'schedule'])
    expect(btns.map((b) => b.textContent.trim())).toEqual(['Calendar', 'To-dos', 'Schedule'])
    expect(btns.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true'])
    btns[2].click()
    btns[0].click()
    expect(views).toEqual(['schedule', 'month'])
  }
})

test('the schedule header has + Add in place of + To-do / + Event', () => {
  for (const mode of ['pc', 'phone']) {
    const root = document.createElement('div')
    let added = 0
    renderLayout(root, { mode, title: 'Schedule', view: 'schedule', onView() {}, onAddSchedule: () => added++ })
    expect(root.querySelector('[data-act="todo"]')).toBeNull()
    const add = root.querySelector('[data-act="sched-add"]')
    expect(add.textContent).toBe('+ Add')
    add.click()
    expect(added).toBe(1)
  }
})
