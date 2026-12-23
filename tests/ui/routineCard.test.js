import { routineCardHtml, wireRoutineCards, openRoutinesSheet } from '../../src/ui/routineCard.js'
import { createStore, emptyDoc } from '../../src/model/store.js'
import { habitsOf } from '../../src/model/habits.js'

const D = '2026-12-23'
const q = (sel, root = document) => root.querySelector(sel)
const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
afterEach(() => { document.body.innerHTML = '' })

const seeded = () => {
  const s = createStore(emptyDoc())
  const a = s.addHabit({ name: 'Make bed', part: 'morning' }, D)
  const b = s.addHabit({ name: 'Stretch', part: 'morning' }, D)
  s.setHabitCheck(a.id, D, true)
  return { s, a, b }
}

test('card: title, ring count, the checklist for the day, and what finishing gives', () => {
  const { s, a } = seeded()
  const el = document.createElement('div')
  el.innerHTML = routineCardHtml(s.getDoc(), 'morning', D)
  expect(q('h3', el).textContent).toBe('Morning routine')
  expect(q('.rc-num', el).textContent).toBe('1/2')
  expect([...el.querySelectorAll('.rc-item')].map((x) => x.textContent)).toEqual(['Make bed', 'Stretch'])
  expect(q(`.rc-chk[data-habit="${a.id}"]`, el).checked).toBe(true)
  expect(el.textContent).toContain('+30 XP when done')
})

test('card when complete: no list, +30 XP earned; compact card has no list; empty part offers Set up', () => {
  const { s, b } = seeded()
  s.setHabitCheck(b.id, D, true)
  const el = document.createElement('div')
  el.innerHTML = routineCardHtml(s.getDoc(), 'morning', D)
  expect(q('.rcard.done', el)).not.toBeNull()
  expect(q('.rc-list', el)).toBeNull()
  expect(el.textContent).toContain('All done · +30 XP earned')
  el.innerHTML = routineCardHtml(s.getDoc(), 'morning', D, { compact: true })
  expect(q('.rc-list', el)).toBeNull()
  el.innerHTML = routineCardHtml(s.getDoc(), 'night', D)
  expect(q('.rcard.empty', el)).not.toBeNull()
  expect(q('[data-act="routines"]', el).textContent).toBe('Set up')
})

test('wireRoutineCards: checkbox and buttons call back', () => {
  const { s, b } = seeded()
  const el = document.createElement('div')
  el.innerHTML = routineCardHtml(s.getDoc(), 'morning', D)
  const onToggleHabit = vi.fn()
  const onOpenRoutines = vi.fn()
  wireRoutineCards(el, { onToggleHabit, onOpenRoutines })
  const chk = q(`.rc-chk[data-habit="${b.id}"]`, el)
  chk.checked = true
  click(chk)
  expect(onToggleHabit).toHaveBeenCalledWith(b.id, expect.any(Boolean))
  click(q('[data-act="routines"]', el))
  expect(onOpenRoutines).toHaveBeenCalledWith('morning', true)
})

test('sheet: Morning | Night switch and checking off today', () => {
  const { s, b } = seeded()
  const onToggleHabit = vi.fn()
  openRoutinesSheet({ store: s, today: D, part: 'morning', onToggleHabit })
  expect(q('dialog h2').textContent).toBe('Routines')
  expect(q('.rs-seg [data-part=morning]').getAttribute('aria-pressed')).toBe('true')
  expect(q('.rs-seg [data-part=morning]').textContent).toContain('1/2')
  click(q(`dialog .rc-chk[data-habit="${b.id}"]`))
  expect(onToggleHabit).toHaveBeenCalledWith(b.id, expect.any(Boolean))
  click(q('.rs-seg [data-part=night]'))
  expect(q('.rs-empty').textContent).toContain('No night habits yet')
})

test('sheet edit: add, rename, move, delete (after a confirm); redraws from the store', async () => {
  const { s, a, b } = seeded()
  openRoutinesSheet({ store: s, today: D, part: 'morning' })
  click(q('[data-act="toggle-edit"]'))
  q('.rs-add input').value = 'Water'
  q('.rs-add').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  expect(habitsOf(s.getDoc(), 'morning').map((h) => h.name)).toEqual(['Make bed', 'Stretch', 'Water'])
  expect(document.querySelectorAll('.rs-edit li')).toHaveLength(3)
  const nameInput = q(`.rs-edit li[data-id="${a.id}"] .rs-name`)
  nameInput.value = 'Make the bed'
  nameInput.dispatchEvent(new Event('change', { bubbles: true }))
  expect(s.getDoc().habits[a.id].name).toBe('Make the bed')
  click(q(`.rs-edit li[data-id="${b.id}"] [data-act="up"]`))
  expect(habitsOf(s.getDoc(), 'morning')[0].id).toBe(b.id)
  click(q(`.rs-edit li[data-id="${a.id}"] [data-act="delete"]`))
  await Promise.resolve()
  click([...document.querySelectorAll('dialog button')].find((x) => x.textContent === 'Remove'))
  await new Promise((r) => setTimeout(r, 0))
  expect(s.getDoc().habits[a.id].deleted).toBe(true)
  // Blank add shows an error and adds nothing.
  q('.rs-add input').value = '  '
  q('.rs-add').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  expect(q('[data-error="habit"]').textContent).toBe('Give it a name')
})
