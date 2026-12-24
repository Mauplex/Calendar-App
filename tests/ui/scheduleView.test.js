import { renderSchedule } from '../../src/ui/scheduleView.js'
import { createStore } from '../../src/model/store.js'

const TODAY = '2026-12-23' // Wednesday
const wk = { kind: 'weekdays', days: [] }
function seed() {
  const s = createStore()
  const work = s.addEvent({ title: 'Work', start: 540, end: 1020, repeat: wk, from: '2026-12-01', until: null })
  const focus = s.addEvent({ kind: 'focus', title: 'Focus time', start: 1080, end: 1200, repeat: wk, from: '2026-12-01', until: null })
  const gym = s.addEvent({ title: 'Gymnastics coaching', start: 960, end: 1050, repeat: { kind: 'days', days: [2, 4] }, from: '2026-12-01', until: '2027-01-31' })
  const sat = s.addEvent({ kind: 'focus', title: 'Focus time', start: 600, end: 720, repeat: { kind: 'days', days: [6] }, from: '2026-12-01', until: null })
  return { s, work, focus, gym, sat }
}
function render(mode = 'pc', extra = {}, s = seed().s) {
  const root = document.createElement('div')
  document.body.append(root)
  const calls = { edit: [], retime: [], add: 0, day: [] }
  renderSchedule(root, {
    store: s, today: TODAY, mode,
    onEdit: (id) => calls.edit.push(id),
    onRetime: (id, ch) => calls.retime.push([id, ch]),
    onAdd: () => calls.add++,
    onSelectDay: (w) => calls.day.push(w),
    ...extra,
  })
  return { root, calls }
}
afterEach(() => { document.body.innerHTML = '' })

test('PC: seven columns Sun..Sat with blocks in event and focus styles', () => {
  const { root } = render()
  const cols = root.querySelectorAll('.sch-col')
  expect(cols).toHaveLength(7)
  expect([...root.querySelectorAll('.sch-dow')].map((d) => d.textContent)).toEqual(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])
  expect(root.querySelector('.sch-dow.today').textContent).toBe('Wed')
  expect(cols[0].querySelectorAll('.sb')).toHaveLength(0)
  const tue = [...cols[2].querySelectorAll('.sb')]
  expect(tue.map((b) => b.className.includes('fo') ? 'fo' : 'ev')).toEqual(['ev', 'ev', 'fo'])
  expect(tue[0].textContent).toContain('Work · 9–5')
  expect(tue[0].style.top).toBe(`${9 * 44}px`)
  expect(tue[0].style.height).toBe(`${8 * 44 - 3}px`)
  expect(cols[6].querySelector('.sb.fo').textContent).toContain('Focus time · 10–12')
})

test('opens at the earliest block hour minus one', () => {
  const { root } = render()
  expect(root.querySelector('.sch-wrap').scrollTop).toBe(8 * 44)
})

test('Your week list: days, range, hours per week, until; footer totals', () => {
  const { root } = render()
  const rows = [...root.querySelectorAll('.sch-row')]
  expect(rows.map((r) => r.querySelector('.sch-name').textContent)).toEqual(['Work', 'Gymnastics coaching', 'Focus time', 'Focus time'])
  const work = rows[0].textContent
  expect(work).toContain('Weekdays')
  expect(work).toContain('9 AM–5 PM')
  expect(work).toContain('40h/week')
  expect(rows[1].textContent).toContain('Tue & Thu')
  expect(rows[1].textContent).toContain('until Jan 31')
  expect(rows[1].textContent).toContain('3h/week')
  expect(rows[2].querySelector('.sch-dot.fo')).not.toBeNull()
  expect(rows[2].textContent).toContain('Sat')
  expect(rows[3].textContent).toContain('Weekdays · 6–8 PM')
  expect(root.querySelector('.sch-foot').textContent).toBe('Events 43h · Focus time 12h per week')
})

test('clicking a block or a row edits that series', () => {
  const { s, work, gym } = seed()
  const { root, calls } = render('pc', {}, s)
  root.querySelector(`.sb[data-sid="${work.id}"]`).click()
  root.querySelector(`.sch-row[data-sid="${gym.id}"]`).click()
  expect(calls.edit).toEqual([work.id, gym.id])
})

function fire(el, type, x, y) {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 })
  Object.defineProperty(e, 'pointerId', { value: 1 })
  el.dispatchEvent(e)
}

test('dragging a block moves its time (snap 15); dragging its bottom edge resizes it', () => {
  const { s, work } = seed()
  const { root, calls } = render('pc', {}, s)
  const blk = root.querySelector(`.sb[data-sid="${work.id}"]`)
  fire(blk, 'pointerdown', 50, 500)
  fire(blk, 'pointermove', 50, 520)
  fire(blk, 'pointermove', 50, 544)
  fire(blk, 'pointerup', 50, 544)
  expect(calls.retime).toEqual([[work.id, { start: 600, end: 1080 }]])
  const rz = blk.querySelector('.rz')
  fire(rz, 'pointerdown', 50, 800)
  fire(rz, 'pointermove', 50, 790)
  fire(rz, 'pointermove', 50, 778)
  fire(rz, 'pointerup', 50, 778)
  expect(calls.retime[1]).toEqual([work.id, { start: 540, end: 990 }])
  expect(calls.edit).toEqual([])
})

test('+ Add and the empty state', () => {
  const { root, calls } = render('pc', {}, createStore())
  expect(root.querySelector('.sch-empty p').textContent)
    .toBe('Nothing in your schedule yet. Add your work shifts, classes and focus time.')
  root.querySelector('.sch-empty [data-act="sched-add"]').click()
  expect(calls.add).toBe(1)
})

test('phone: seven day buttons with today preselected, one column for the chosen day', () => {
  const { root, calls } = render('phone')
  const days = [...root.querySelectorAll('.sch-day')]
  expect(days.map((d) => d.textContent)).toEqual(['S', 'M', 'T', 'W', 'T', 'F', 'S'])
  expect(days[3].getAttribute('aria-pressed')).toBe('true')
  expect(days[3].getAttribute('aria-label')).toBe('Wednesday')
  expect(root.querySelectorAll('.sch-col')).toHaveLength(1)
  expect(root.querySelectorAll('.sch-col .sb')).toHaveLength(2)
  days[2].click()
  expect(calls.day).toEqual([2])
  const tue = render('phone', { weekday: 2 }).root
  expect(tue.querySelectorAll('.sch-col .sb')).toHaveLength(3)
})

test('Your week lists routines with ↻, days, duration and weekly time; the foot adds Routines; a click edits', () => {
  const { s } = seed()
  const r = s.addRoutine({ name: 'Review notes', hours: 0.5, repeat: { kind: 'daily', days: [] }, from: '2026-12-01', auto: true })
  const calls = []
  const { root } = render('pc', { onEditRoutine: (id) => calls.push(id) }, s)
  const row = root.querySelector('.sch-row.rt')
  expect(row.querySelector('.sch-rep').textContent).toBe('↻')
  expect(row.textContent).toBe('↻Review notesEvery day · 30m3h 30m/week')
  expect(root.querySelector('.sch-foot').textContent).toContain('Routines 3h 30m')
  row.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  expect(calls).toEqual([r.id])
})

test('with only routines, the week list still shows', () => {
  const s = createStore()
  s.addRoutine({ name: 'Practice drills', hours: 0.75, repeat: { kind: 'weekdays', days: [] }, from: '2026-12-01', auto: true })
  const { root } = render('pc', {}, s)
  expect(root.querySelector('.sch-empty')).toBeNull()
  expect(root.querySelector('.sch-row.rt').textContent).toContain('Practice drills')
})

describe('routines in the grid', () => {
  const daily = { kind: 'daily', days: [] }
  function withRoutines() {
    const { s } = seed()
    const notes = s.addRoutine({ name: 'Review notes', hours: 0.5, repeat: daily, from: '2026-12-01', auto: true })
    const drills = s.addRoutine({ name: 'Practice drills', hours: 0.75, repeat: wk, from: '2026-12-01', auto: true })
    const laundry = s.addRoutine({ name: 'Laundry', hours: 1, repeat: { kind: 'days', days: [0] }, from: '2026-12-01', auto: false })
    const read = s.addRoutine({ name: 'Read', hours: 1.5, repeat: daily, from: '2026-12-01', auto: true })
    return { s, notes, drills, laundry, read }
  }

  test('PC: auto routines sit inset in Focus time where the day view would place them; the cap counts them', () => {
    const { s, notes, drills } = withRoutines()
    const { root } = render('pc', {}, s)
    const wed = root.querySelectorAll('.sch-col')[3]
    const blocks = [...wed.querySelectorAll('.blk.td.sch-rt')]
    expect(blocks.map((b) => b.dataset.rid)).toEqual([notes.id, drills.id])
    expect(blocks[0].style.top).toBe(`${18 * 44}px`)
    expect(blocks[1].style.top).toBe(`${(18.5 * 44)}px`)
    expect(blocks.every((b) => b.classList.contains('inset') && b.classList.contains('short'))).toBe(true)
    expect(blocks[0].textContent).toBe('↻Review notes30m')
    expect(blocks[0].querySelector('.pill, .chk')).toBeNull()
    expect(wed.querySelector('.sb.fo .fo-cap').textContent).toBe('45m free')
    // Saturday's 10–12 Focus time takes Review notes, then Read (1h 30m) fits after it.
    const sat = root.querySelectorAll('.sch-col')[6]
    expect(sat.querySelectorAll('.sch-rt')).toHaveLength(2)
    expect(sat.querySelector('.fo-cap').textContent).toBe('Full')
  })

  test('PC: manual, overflowing and no-Focus routines are chips under the weekday header', () => {
    const { s } = withRoutines()
    const { root } = render('pc', {}, s)
    const heads = root.querySelectorAll('.sch-dh')
    expect(heads).toHaveLength(7)
    const chipText = (w) => [...heads[w].querySelectorAll('.sch-rchip')].map((c) => c.textContent)
    expect(chipText(3)).toEqual(['↻Read · 1h 30mno room'])
    expect(chipText(0)).toEqual(['↻Laundry · 1h', '↻Read · 1h 30mno Focus time', '↻Review notes · 30mno Focus time'])
  })

  test('a click on a routine block or chip opens the routine editor; routine blocks do not drag', () => {
    const { s, notes, read } = withRoutines()
    const calls = []
    const { root, calls: c } = render('pc', { onEditRoutine: (id) => calls.push(id) }, s)
    root.querySelectorAll('.sch-col')[3].querySelector('.sch-rt').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    root.querySelectorAll('.sch-dh')[3].querySelector('.sch-rchip').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(calls).toEqual([notes.id, read.id])
    expect(c.edit).toEqual([])
  })

  test('phone: chips above the one day column', () => {
    const { s } = withRoutines()
    const { root } = render('phone', { weekday: 0 }, s)
    const chips = root.querySelector('.sch-chips-day')
    expect(chips.nextElementSibling.classList.contains('sch-wrap')).toBe(true)
    expect(chips.querySelectorAll('.sch-rchip')).toHaveLength(3)
    expect(root.querySelector('.sch-col').querySelectorAll('.sch-rt')).toHaveLength(0)
  })
})
