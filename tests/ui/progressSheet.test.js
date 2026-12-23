import { rankChipHtml, openProgressSheet } from '../../src/ui/progressSheet.js'
import { renderLayout } from '../../src/ui/layout.js'
import { computeProgress } from '../../src/model/progress.js'
import { createStore, emptyDoc } from '../../src/model/store.js'
import { addDays } from '../../src/lib/dates.js'

const D = '2026-12-23'
const q = (sel) => document.querySelector(sel)
const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
const tick = () => new Promise((r) => setTimeout(r, 0))
const okConfirm = async () => { await tick(); click([...document.querySelectorAll('dialog [data-act="ok"]')].pop()); await tick() }
afterEach(() => { document.body.innerHTML = '' })

// 50h done late yesterday: 2000 XP, 200 CP.
const rich = () => {
  const s = createStore(emptyDoc())
  const td = s.addTodo({ name: 'Big', hours: 50, due: '2026-01-01', planned: addDays(D, -1) })
  s.updateTodo(td.id, { done: true }, addDays(D, -1))
  return s
}
const looks = () => ({ colors: [], celebrations: [], current: { color: 'midnight', celebrate: 'confetti' } })

test('rank chip: rank, points and XP bar; it opens Progress', () => {
  const p = computeProgress(rich().getDoc(), D)
  const root = document.createElement('div')
  const onProgress = vi.fn()
  renderLayout(root, { mode: 'pc', title: 'To-dos', rankHtml: rankChipHtml(p), onProgress })
  expect(root.querySelector('.rank-chip .rk-label').textContent).toBe(p.rank.label)
  expect(root.querySelector('.rank-chip .rk-cp').textContent).toBe('200 CP')
  expect(root.querySelector('.rk-bar i').style.width).toMatch(/%$/)
  click(root.querySelector('.rank-chip'))
  expect(onProgress).toHaveBeenCalled()
})

test('layout: Routines button on PC; on the phone only when given (first header row)', () => {
  const onRoutines = vi.fn()
  const root = document.createElement('div')
  renderLayout(root, { mode: 'phone', title: 'To-dos', onRoutines })
  expect(root.querySelector('.top-row [data-act="routines"]')).not.toBeNull()
  click(root.querySelector('[data-act="routines"]'))
  expect(onRoutines).toHaveBeenCalled()
  renderLayout(root, { mode: 'phone', title: 'To-dos' })
  expect(root.querySelector('[data-act="routines"]')).toBeNull()
})

test('sheet: rank card, balance, badges; tabs switch', () => {
  const s = rich()
  openProgressSheet({ store: s, today: D, looks, tab: 'rewards' })
  expect(q('.pg-rank h3').textContent).toBe('Bronze V')
  expect(q('.pg-bal-mini').textContent).toBe('200 CP')
  expect(document.querySelectorAll('.pg-badge')).toHaveLength(11)
  click(q('[data-tab="power"]'))
  expect(q('.pg-tab').textContent).toContain('Streak freeze')
  click(q('[data-tab="looks"]'))
  expect(q('.pg-tab').textContent).toContain('Color schemes')
})

test('rewards: add, redeem after a confirm (balance drops), undo today; too expensive is disabled', async () => {
  const s = rich()
  const onBought = vi.fn()
  openProgressSheet({ store: s, today: D, looks, tab: 'rewards', onBought })
  const f = q('.pg-add')
  f.elements.rname.value = 'Movie night'
  f.elements.rcost.value = '150'
  f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  q('.pg-add').elements.rname.value = 'Trip'
  q('.pg-add').elements.rcost.value = '999'
  q('.pg-add').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  const rows = [...document.querySelectorAll('.pg-reward')]
  expect(rows.map((r) => r.querySelector('.rw-title').textContent)).toEqual(['Movie night', 'Trip'])
  expect(rows[1].querySelector('[data-act="redeem"]').disabled).toBe(true)
  click(rows[0].querySelector('[data-act="redeem"]'))
  await okConfirm()
  expect(computeProgress(s.getDoc(), D).balance).toBe(50)
  expect(onBought).toHaveBeenCalledWith(expect.objectContaining({ kind: 'reward', label: 'Movie night' }), {})
  expect(q('.pg-hist').textContent).toContain('Movie night')
  click(q('.pg-hist [data-act="undo"]'))
  expect(computeProgress(s.getDoc(), D).balance).toBe(200)
})

test('reward form needs a name and a whole-number cost', () => {
  const s = rich()
  openProgressSheet({ store: s, today: D, looks, tab: 'rewards' })
  q('.pg-add').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  expect(q('[data-error="reward"]').textContent).toBe('Give it a name')
  q('.pg-add').elements.rname.value = 'X'
  q('.pg-add').elements.rcost.value = '1.5'
  q('.pg-add').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  expect(q('[data-error="reward"]').textContent).toContain('whole number')
})

test('power-ups: streak freeze for today, due-date pass pushes the due date', async () => {
  const s = rich()
  s.addTodo({ name: 'Essay', hours: 1, due: D, planned: D })
  openProgressSheet({ store: s, today: D, looks, tab: 'power' })
  click(q(`[data-act="freeze"][data-date="${D}"]`))
  await okConfirm()
  expect(Object.values(s.getDoc().ledger).find((l) => l.kind === 'freeze').ref).toBe(D)
  expect(computeProgress(s.getDoc(), D).streak).toBe(2)
  expect(q(`[data-act="freeze"][data-date="${D}"]`)).toBeNull()
  // 0 CP left: a pass is disabled until there are points.
  expect(q('[data-act="pass"]').disabled).toBe(true)
})

test('pass: new due date must be later; on buy the to-do moves', async () => {
  const s = rich()
  const open = s.addTodo({ name: 'Essay', hours: 1, due: D, planned: D })
  openProgressSheet({ store: s, today: D, looks, tab: 'power' })
  expect(q('[name=passDue]').value).toBe(addDays(D, 1))
  q('[name=passDue]').value = D
  click(q('[data-act="pass"]'))
  await tick()
  expect(q('[data-error="pass"]').textContent).toContain('after')
  q('[name=passDue]').value = addDays(D, 2)
  click(q('[data-act="pass"]'))
  await okConfirm()
  expect(s.getTodo(open.id).due).toBe(addDays(D, 2))
  expect(Object.values(s.getDoc().ledger).find((l) => l.kind === 'pass')).toMatchObject({ ref: open.id, cost: 100 })
})
