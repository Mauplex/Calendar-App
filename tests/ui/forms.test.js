import { openTodoForm, openEventForm, confirmDialog, FOCUS_PRESET } from '../../src/ui/forms.js'

const q = (sel) => document.querySelector(sel)
const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
const setVal = (sel, v) => { q(sel).value = v }
const submit = () => q('dialog form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
const buttonByText = (t) => [...document.querySelectorAll('dialog button')].filter((b) => b.textContent.trim() === t).pop()

afterEach(() => { document.body.innerHTML = '' })

test('todo form saves name, hours, due and planned defaults', () => {
  const onSave = vi.fn()
  openTodoForm({ defaultDay: '2026-12-21', onSave })
  setVal('[name=name]', 'A')
  setVal('[name=h]', '1'); setVal('[name=m]', '30')
  submit()
  expect(onSave).toHaveBeenCalledWith({ name: 'A', hours: 1.5, due: '2026-12-21', planned: '2026-12-21' })
})

test('todo form rejects a zero duration', () => {
  const onSave = vi.fn()
  openTodoForm({ defaultDay: '2026-12-21', onSave })
  setVal('[name=name]', 'A')
  setVal('[name=h]', '0'); setVal('[name=m]', '0')
  submit()
  expect(q('dialog').textContent).toContain('Pick at least 15 minutes')
  expect(onSave).not.toHaveBeenCalled()
})

test('todo form requires a name', () => {
  const onSave = vi.fn()
  openTodoForm({ defaultDay: '2026-12-21', onSave })
  setVal('[name=h]', '1'); setVal('[name=m]', '0')
  submit()
  expect(q('dialog').textContent).toContain('Give it a name')
  expect(onSave).not.toHaveBeenCalled()
})

test('editing a todo prefills, shows Done and Delete', async () => {
  const onSave = vi.fn(); const onDelete = vi.fn()
  const todo = { id: 'a', name: 'X', hours: 2, due: '2026-12-25', planned: '2026-12-22', done: false }
  openTodoForm({ todo, defaultDay: '2026-12-22', onSave, onDelete })
  expect(q('[name=name]').value).toBe('X')
  expect(q('[name=done]')).not.toBeNull()
  click(q('[name=done]'))
  submit()
  expect(onSave).toHaveBeenCalledWith({ name: 'X', hours: 2, due: '2026-12-25', planned: '2026-12-22', done: true })
})

test('deleting a todo asks Delete this to-do?', async () => {
  const onDelete = vi.fn()
  const todo = { id: 'a', name: 'X', hours: 2, due: '2026-12-25', planned: '2026-12-22', done: false }
  openTodoForm({ todo, defaultDay: '2026-12-22', onSave() {}, onDelete })
  click(buttonByText('Delete'))
  expect(q('dialog:last-of-type').textContent).toContain('Delete this to-do?')
  click(buttonByText('Delete'))
  await vi.waitFor(() => expect(onDelete).toHaveBeenCalled())
})

const ev = { id: 'e', title: 'Work', start: 540, end: 1020, repeat: { kind: 'daily', days: [] }, from: '2026-12-01', until: null }

test('event form rejects end before start', () => {
  const onSave = vi.fn()
  openEventForm({ defaultDay: '2026-12-21', onSave, onDelete() {} })
  setVal('[name=title]', 'Gym')
  setVal('[name=start]', '10:00')
  setVal('[name=end]', '09:00')
  submit()
  expect(q('dialog').textContent).toContain('End must be after start')
  expect(onSave).not.toHaveBeenCalled()
})

test('new event saves minutes and repeat days', () => {
  const onSave = vi.fn()
  openEventForm({ defaultDay: '2026-12-21', onSave, onDelete() {} })
  setVal('[name=title]', 'Gym')
  setVal('[name=start]', '09:30')
  setVal('[name=end]', '10:45')
  setVal('[name=repeat]', 'days')
  click(q('[data-dow="1"]'))
  click(q('[data-dow="3"]'))
  submit()
  expect(onSave).toHaveBeenCalledWith(
    { kind: 'event', title: 'Gym', start: 570, end: 645, repeat: { kind: 'days', days: [1, 3] }, until: null }, undefined)
})

test('editing a repeating event: the form asks for scope; this day and later', () => {
  const onSave = vi.fn()
  openEventForm({ event: ev, occurrenceDate: '2026-12-21', defaultDay: '2026-12-21', onSave, onDelete() {} })
  q('[name=scope][value=later]').checked = true
  q('[name=scope][value=later]').dispatchEvent(new Event('change', { bubbles: true }))
  submit()
  expect(onSave).toHaveBeenCalledWith(
    { kind: 'event', title: 'Work', start: 540, end: 1020, repeat: { kind: 'daily', days: [] }, until: null }, 'later')
  expect(q('dialog')).toBeNull()
})

test('editing a repeating event: this day only is the default and hides Repeat and Until', () => {
  const onSave = vi.fn()
  openEventForm({ event: ev, occurrenceDate: '2026-12-21', defaultDay: '2026-12-21', onSave, onDelete() {} })
  expect(q('[name=scope][value=day]').checked).toBe(true)
  expect(q('[name=repeat]').closest('[hidden]')).not.toBeNull()
  expect(q('[name=until]').closest('[hidden]')).not.toBeNull()
  q('[name=scope][value=later]').checked = true
  q('[name=scope][value=later]').dispatchEvent(new Event('change', { bubbles: true }))
  expect(q('[name=repeat]').closest('[hidden]')).toBeNull()
  expect(q('[name=until]').closest('[hidden]')).toBeNull()
  q('[name=scope][value=day]').checked = true
  q('[name=scope][value=day]').dispatchEvent(new Event('change', { bubbles: true }))
  submit()
  expect(onSave.mock.calls[0][1]).toBe('day')
})

test('a one-off or new event has no scope choice', () => {
  openEventForm({ defaultDay: '2026-12-21', onSave() {}, onDelete() {} })
  expect(q('[name=scope]')).toBeNull()
  expect(q('[name=repeat]').closest('[hidden]')).toBeNull()
})

test('Until must be on or after the start day', () => {
  const onSave = vi.fn()
  openEventForm({ defaultDay: '2026-12-21', onSave, onDelete() {} })
  setVal('[name=title]', 'Gym')
  setVal('[name=repeat]', 'daily')
  setVal('[name=until]', '2026-12-20')
  submit()
  expect(q('dialog').textContent).toContain('Until must be on or after the start day')
  expect(onSave).not.toHaveBeenCalled()
  setVal('[name=until]', '2026-12-21')
  submit()
  expect(onSave.mock.calls[0][0].until).toBe('2026-12-21')
})

test('editing this day and later checks Until against that day', () => {
  const onSave = vi.fn()
  openEventForm({ event: ev, occurrenceDate: '2026-12-21', defaultDay: '2026-12-21', onSave, onDelete() {} })
  q('[name=scope][value=later]').checked = true
  q('[name=scope][value=later]').dispatchEvent(new Event('change', { bubbles: true }))
  setVal('[name=until]', '2026-12-10')
  submit()
  expect(q('dialog').textContent).toContain('Until must be on or after the start day')
  expect(onSave).not.toHaveBeenCalled()
})

test('deleting a repeating event asks for scope', () => {
  const onDelete = vi.fn()
  openEventForm({ event: ev, occurrenceDate: '2026-12-21', defaultDay: '2026-12-21', onSave() {}, onDelete })
  click(buttonByText('Delete'))
  click(buttonByText('This day only'))
  expect(onDelete).toHaveBeenCalledWith('day')
})

test('deleting a non-repeating event confirms first', async () => {
  const onDelete = vi.fn()
  const one = { ...ev, repeat: { kind: 'none', days: [] } }
  openEventForm({ event: one, occurrenceDate: '2026-12-21', defaultDay: '2026-12-21', onSave() {}, onDelete })
  click(buttonByText('Delete'))
  click(buttonByText('Delete'))
  await vi.waitFor(() => expect(onDelete).toHaveBeenCalledWith(undefined))
})

test('confirmDialog resolves false on Cancel and true on confirm', async () => {
  let p = confirmDialog('Delete this to-do?', 'Delete')
  expect(q('dialog').textContent).toContain('Delete this to-do?')
  click(buttonByText('Cancel'))
  expect(await p).toBe(false)
  p = confirmDialog('Sure?', 'Delete')
  click(buttonByText('Delete'))
  expect(await p).toBe(true)
  expect(q('dialog')).toBeNull()
})

test('a mousedown on the dialog itself does not close the to-do or event form', () => {
  const mousedown = () => q('dialog').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
  openTodoForm({ defaultDay: '2026-12-21', onSave() {} })
  setVal('[name=name]', 'Typed')
  mousedown()
  expect(q('dialog')).not.toBeNull()
  expect(q('[name=name]').value).toBe('Typed')
  document.body.innerHTML = ''
  openEventForm({ defaultDay: '2026-12-21', onSave() {}, onDelete() {} })
  mousedown()
  expect(q('dialog')).not.toBeNull()
})

test('Cancel and Esc still close the to-do form', () => {
  openTodoForm({ defaultDay: '2026-12-21', onSave() {} })
  click(buttonByText('Cancel'))
  expect(q('dialog')).toBeNull()
  openTodoForm({ defaultDay: '2026-12-21', onSave() {} })
  q('dialog').dispatchEvent(new Event('cancel', { cancelable: true }))
  expect(q('dialog')).toBeNull()
})

test('a tap outside a confirm dialog cancels it', async () => {
  const p = confirmDialog('Sure?', 'Delete')
  q('dialog').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
  expect(await p).toBe(false)
})

test('date values are escaped in the forms', () => {
  const bad = '"><b id="inj">'
  openTodoForm({ todo: { id: 'a', name: 'X', hours: 1, due: bad, planned: bad, done: false }, defaultDay: '2026-12-21', onSave() {}, onDelete() {} })
  expect(q('#inj')).toBeNull()
  document.body.innerHTML = ''
  openEventForm({ event: { ...ev, until: bad }, occurrenceDate: '2026-12-21', defaultDay: '2026-12-21', onSave() {}, onDelete() {} })
  expect(q('#inj')).toBeNull()
})

import { openStatusMenu } from '../../src/ui/forms.js'
test('status menu: Sync now, and Disconnect Dropbox after a confirm', async () => {
  const onSyncNow = vi.fn(); const onDisconnect = vi.fn()
  openStatusMenu({ onSyncNow, onDisconnect })
  click(buttonByText('Sync now'))
  expect(onSyncNow).toHaveBeenCalled()
  expect(q('dialog')).toBeNull()
  openStatusMenu({ onSyncNow, onDisconnect })
  click(buttonByText('Disconnect Dropbox'))
  expect(q('dialog').textContent).toContain('Disconnect Dropbox?')
  click(buttonByText('Disconnect'))
  await vi.waitFor(() => expect(onDisconnect).toHaveBeenCalled())
  openStatusMenu({ onSyncNow, onDisconnect })
  click(buttonByText('Cancel'))
  expect(q('dialog')).toBeNull()
})

import { openAppearanceSheet } from '../../src/ui/forms.js'
test('appearance sheet: three switches, picks apply at once, Done closes', () => {
  const picks = []
  openAppearanceSheet({ appearance: { color: 'midnight', skin: 'cards' }, onChange: (a) => picks.push(a) })
  const dlg = document.querySelector('dialog.sheet')
  expect(dlg.querySelector('h2').textContent).toBe('Appearance')
  const colors = [...dlg.querySelectorAll('[data-color]')]
  const skins = [...dlg.querySelectorAll('[data-skin]')]
  expect(colors.map((b) => b.querySelector('.ap-name').textContent)).toEqual(['Midnight', 'Paper', 'Ocean', 'Sunset', 'Forest', 'Neon'])
  expect(skins.map((b) => b.textContent)).toEqual(['Cards', 'Classic grid', 'Minimal'])
  expect([...dlg.querySelectorAll('[data-celebrate] .ap-name')].map((b) => b.textContent)).toEqual(['Confetti', 'Sparks', 'Fireworks'])
  expect(colors.slice(0, 3).map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false'])
  colors[1].click()
  skins[2].click()
  expect(picks).toEqual([{ color: 'paper', skin: 'cards', celebrate: 'confetti' }, { color: 'paper', skin: 'minimal', celebrate: 'confetti' }])
  expect(colors.slice(0, 3).map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false'])
  expect(skins.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true'])
  dlg.querySelector('[data-act="done"]').click()
  expect(document.querySelector('dialog.sheet')).toBeNull()
})

// Focus time
const kindBtn = (k) => q(`.kind-seg [data-kind="${k}"]`)

test('event form starts with an Event | Focus time choice; a new event defaults to Event', () => {
  openEventForm({ defaultDay: '2026-12-21', onSave() {}, onDelete() {} })
  const seg = q('.kind-seg')
  expect(seg.compareDocumentPosition(q('[name=title]')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect([...seg.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Event', 'Focus time'])
  expect(kindBtn('event').getAttribute('aria-pressed')).toBe('true')
  expect(kindBtn('focus').getAttribute('aria-pressed')).toBe('false')
  expect(q('dialog h2').textContent).toBe('New event')
})

test('the Focus time preset: 6-8 PM on weekdays, all editable; blank title saves as Focus time', () => {
  const onSave = vi.fn()
  openEventForm({ defaultDay: '2026-12-21', preset: FOCUS_PRESET, onSave, onDelete() {} })
  expect(kindBtn('focus').getAttribute('aria-pressed')).toBe('true')
  expect(q('dialog h2').textContent).toBe('New Focus time')
  expect(q('[name=title]').value).toBe('Focus time')
  expect(q('[name=start]').value).toBe('18:00')
  expect(q('[name=end]').value).toBe('20:00')
  expect(q('[name=repeat]').value).toBe('weekdays')
  setVal('[name=title]', '  ')
  setVal('[name=end]', '19:30')
  submit()
  expect(onSave).toHaveBeenCalledWith(
    { kind: 'focus', title: 'Focus time', start: 1080, end: 1170, repeat: { kind: 'weekdays', days: [] }, until: null }, undefined)
})

test('switching the choice changes the kind saved; an event still needs a title', () => {
  const onSave = vi.fn()
  openEventForm({ defaultDay: '2026-12-21', preset: FOCUS_PRESET, onSave, onDelete() {} })
  click(kindBtn('event'))
  expect(kindBtn('event').getAttribute('aria-pressed')).toBe('true')
  expect(q('dialog h2').textContent).toBe('New event')
  setVal('[name=title]', '')
  submit()
  expect(q('dialog').textContent).toContain('Give it a title')
  click(kindBtn('focus'))
  submit()
  expect(onSave.mock.calls[0][0]).toMatchObject({ kind: 'focus', title: 'Focus time' })
})

test('editing a repeating Focus time: the choice belongs to the series, so This day only hides it', () => {
  const onSave = vi.fn()
  const focus = { ...ev, kind: 'focus', title: 'Focus time', start: 1080, end: 1200 }
  openEventForm({ event: focus, occurrenceDate: '2026-12-21', defaultDay: '2026-12-21', onSave, onDelete() {} })
  expect(q('dialog h2').textContent).toBe('Edit Focus time')
  expect(q('.kind-seg').hidden).toBe(true)
  q('[name=scope][value=later]').checked = true
  q('[name=scope][value=later]').dispatchEvent(new Event('change', { bubbles: true }))
  expect(q('.kind-seg').hidden).toBe(false)
  expect(kindBtn('focus').getAttribute('aria-pressed')).toBe('true')
  submit()
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ kind: 'focus' }), 'later')
})

test('editing an old "To-do time" block shows Focus time; saving unchanged keeps the stored title', () => {
  const onSave = vi.fn()
  const focus = { ...ev, kind: 'focus', title: 'To-do time', start: 1080, end: 1200 }
  openEventForm({ event: focus, occurrenceDate: '2026-12-21', defaultDay: '2026-12-21', onSave, onDelete() {} })
  expect(q('[name=title]').value).toBe('Focus time')
  submit()
  expect(onSave.mock.calls[0][0].title).toBe('To-do time')
})

// Schedule tab entry point: changes apply from today on.
test('schedule edit: no scope radios, a note, series fields and kind shown; saves with scope later', () => {
  const onSave = vi.fn()
  openEventForm({ event: ev, occurrenceDate: '2026-12-23', defaultDay: '2026-12-23', schedule: true, onSave, onDelete() {} })
  expect(q('.scope')).toBeNull()
  expect(q('.sched-note').textContent).toBe('Changes apply from today on.')
  expect(q('.series').hidden).toBe(false)
  expect(q('.kind-seg').hidden).toBe(false)
  expect([...document.querySelectorAll('[name=repeat] option')].map((o) => o.value)).not.toContain('none')
  setVal('[name=start]', '10:00')
  submit()
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ start: 600, repeat: { kind: 'daily', days: [] } }), 'later')
})

test('schedule delete asks "Remove ... from your schedule from today on?"', async () => {
  const onDelete = vi.fn()
  openEventForm({ event: ev, occurrenceDate: '2026-12-23', defaultDay: '2026-12-23', schedule: true, onSave() {}, onDelete })
  click(buttonByText('Delete'))
  await Promise.resolve()
  expect(q('dialog .sheet-msg').textContent).toBe('Remove Work from your schedule from today on?')
  click(buttonByText('Remove'))
  await new Promise((r) => setTimeout(r))
  expect(onDelete).toHaveBeenCalledWith('later')
})

test('schedule add: Event | Focus time choice, preset weekdays, no note', () => {
  const onSave = vi.fn()
  openEventForm({ defaultDay: '2026-12-23', schedule: true, preset: { kind: 'event', title: '', start: 540, end: 1020, repeat: { kind: 'weekdays', days: [] } }, onSave, onDelete() {} })
  expect(q('.kind-seg').hidden).toBe(false)
  expect(kindBtn('event').getAttribute('aria-pressed')).toBe('true')
  expect(q('[name=repeat]').value).toBe('weekdays')
  expect(q('.sched-note')).toBeNull()
  setVal('[name=title]', 'Class')
  submit()
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ title: 'Class', repeat: { kind: 'weekdays', days: [] } }), undefined)
})

// Repeating to-dos (routines)
const visible = (sel) => { const el = q(sel); return !!el && !el.closest('[hidden]') }
const routine = { id: 'R', name: 'Review notes', hours: 0.5, repeat: { kind: 'daily', days: [] }, from: '2026-12-01', until: null, auto: true, updatedAt: 1 }
const inst = { id: 'r:R@2026-12-22', routineId: 'R', date: '2026-12-22', name: 'Review notes', hours: 0.5, due: '2026-12-22', planned: '2026-12-22', start: null, done: false }

test('new to-do: Repeat starts at Does not repeat; repeating hides Due, shows Starts and Auto-schedule (on)', () => {
  const onSave = vi.fn()
  openTodoForm({ defaultDay: '2026-12-21', onSave })
  expect(q('[name=repeat]').value).toBe('none')
  expect(visible('[name=auto]')).toBe(false)
  expect(visible('[name=due]')).toBe(true)
  setVal('[name=name]', 'Review notes')
  setVal('[name=h]', '0'); setVal('[name=m]', '30')
  setVal('[name=repeat]', 'weekdays')
  q('[name=repeat]').dispatchEvent(new Event('change', { bubbles: true }))
  expect(visible('[name=due]')).toBe(false)
  expect(visible('[name=auto]')).toBe(true)
  expect(q('[name=auto]').checked).toBe(true)
  expect(q('.planned-label').textContent).toBe('Starts')
  submit()
  expect(onSave).toHaveBeenCalledWith({ name: 'Review notes', hours: 0.5, planned: '2026-12-21', repeat: { kind: 'weekdays', days: [] }, auto: true })
})

test('new repeating to-do on chosen days needs at least one day', () => {
  const onSave = vi.fn()
  openTodoForm({ defaultDay: '2026-12-21', onSave })
  setVal('[name=name]', 'A')
  setVal('[name=repeat]', 'days')
  submit()
  expect(q('dialog').textContent).toContain('Pick at least one day')
  click(q('[data-dow="2"]'))
  submit()
  expect(onSave.mock.calls[0][0].repeat).toEqual({ kind: 'days', days: [2] })
})

test('a routine day: This day only by default (planned day and Done); This day and later shows the rule', () => {
  const onSave = vi.fn()
  openTodoForm({ todo: inst, routine, defaultDay: '2026-12-22', onSave, onDelete() {} })
  expect(q('h2').textContent).toBe('Edit repeating to-do')
  expect(q('[name=scope]:checked').value).toBe('day')
  expect(visible('[name=repeat]')).toBe(false)
  expect(visible('[name=due]')).toBe(false)
  expect(visible('[name=planned]')).toBe(true)
  click(q('[name=done]'))
  submit()
  expect(onSave).toHaveBeenCalledWith({ name: 'Review notes', hours: 0.5, planned: '2026-12-22', done: true }, 'day')
})

test('a routine day, this day and later: name, time, repeat and auto, without Does not repeat', () => {
  const onSave = vi.fn()
  openTodoForm({ todo: inst, routine, defaultDay: '2026-12-22', onSave, onDelete() {} })
  click(q('[name=scope][value=later]'))
  q('[name=scope][value=later]').dispatchEvent(new Event('change', { bubbles: true }))
  expect(visible('[name=repeat]')).toBe(true)
  expect(visible('[name=planned]')).toBe(false)
  expect(visible('[name=done]')).toBe(false)
  expect([...q('[name=repeat]').options].map((o) => o.value)).toEqual(['daily', 'weekdays', 'days'])
  click(q('[name=auto]'))
  submit()
  expect(onSave).toHaveBeenCalledWith({ name: 'Review notes', hours: 0.5, repeat: { kind: 'daily', days: [] }, auto: false }, 'later')
})

test('deleting a routine day asks for the scope', () => {
  const onDelete = vi.fn()
  openTodoForm({ todo: inst, routine, defaultDay: '2026-12-22', onSave() {}, onDelete })
  click(buttonByText('Delete'))
  click(buttonByText('This day and later'))
  expect(onDelete).toHaveBeenCalledWith('later')
})

test('schedule edit of a routine: note, rule fields, from today on; delete confirms', async () => {
  const onSave = vi.fn(); const onDelete = vi.fn()
  openTodoForm({ routine, defaultDay: '2026-12-23', schedule: true, onSave, onDelete })
  expect(q('.sched-note').textContent).toBe('Changes apply from today on.')
  expect(q('[name=scope]')).toBeNull()
  expect(visible('[name=planned]')).toBe(false)
  expect(visible('[name=done]')).toBe(false)
  submit()
  expect(onSave).toHaveBeenCalledWith({ name: 'Review notes', hours: 0.5, repeat: { kind: 'daily', days: [] }, auto: true }, 'later')
  openTodoForm({ routine, defaultDay: '2026-12-23', schedule: true, onSave, onDelete })
  click(buttonByText('Delete'))
  expect(q('dialog:last-of-type').textContent).toContain('Remove Review notes from your schedule from today on?')
  click(buttonByText('Remove'))
  await vi.waitFor(() => expect(onDelete).toHaveBeenCalledWith('later'))
})

test('appearance sheet: locked looks show a lock and price; tapping one asks to unlock first', async () => {
  const picks = []
  const onUnlock = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  openAppearanceSheet({ appearance: { color: 'midnight', skin: 'cards' }, unlocked: new Set(['color:forest']), onChange: (a) => picks.push(a), onUnlock })
  const sunset = q('[data-color=sunset]')
  expect(sunset.querySelector('.ap-lock').textContent).toBe('🔒 500 CP')
  expect(q('[data-color=forest] .ap-lock')).toBeNull()
  expect(q('[data-celebrate=fireworks] .ap-lock').textContent).toBe('🔒 600 CP')
  expect(q('[data-celebrate=confetti] .ap-lock')).toBeNull()
  sunset.click()
  await new Promise((r) => setTimeout(r, 0))
  expect(onUnlock).toHaveBeenCalledWith({ kind: 'color', id: 'sunset', ref: 'color:sunset', price: 500, label: 'Sunset' })
  expect(picks).toEqual([])
  sunset.click()
  await new Promise((r) => setTimeout(r, 0))
  expect(picks).toEqual([{ color: 'sunset', skin: 'cards', celebrate: 'confetti' }])
  expect(sunset.querySelector('.ap-lock')).toBeNull()
  q('[data-color=forest]').click()
  await new Promise((r) => setTimeout(r, 0))
  expect(onUnlock).toHaveBeenCalledTimes(2)
  expect(picks.at(-1).color).toBe('forest')
})
