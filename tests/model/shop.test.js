import { PRICES, UNLOCK_PRICES, freezeOptions, upcomingFocusBlocks, passableTodos, canUndo, buy, rewardHistory } from '../../src/model/shop.js'
import { computeProgress } from '../../src/model/progress.js'
import { createStore, emptyDoc } from '../../src/model/store.js'
import { addDays } from '../../src/lib/dates.js'

const D = '2026-12-23'
let t = 1
const now = () => ++t
// A store with enough points: one 25h to-do done yesterday, late (1000 XP -> 100 CP)... and more.
const rich = (hours = 50) => {
  const s = createStore(emptyDoc(), { now })
  const td = s.addTodo({ name: 'Big', hours, due: '2026-01-01', planned: addDays(D, -1) })
  s.updateTodo(td.id, { done: true }, addDays(D, -1))
  return s
}

test('prices', () => {
  expect(PRICES).toEqual({ freeze: 200, pass: 100, boost: 150 })
  expect(UNLOCK_PRICES).toEqual({ 'color:sunset': 500, 'color:forest': 500, 'color:neon': 500, 'celebrate:sparks': 300, 'celebrate:fireworks': 600 })
})

test('buy: refused when the balance is short; otherwise a ledger entry that lowers the balance', () => {
  const s = rich(5) // 200 XP -> 20 CP
  expect(buy(s, D, { kind: 'reward', cost: 50, label: 'Movie' })).toBe(null)
  const s2 = rich(50) // 2000 XP -> 200 CP
  const e = buy(s2, D, { kind: 'reward', cost: 150, ref: 'r1', label: 'Movie' })
  expect(e).toMatchObject({ kind: 'reward', cost: 150, at: D, ref: 'r1', label: 'Movie' })
  expect(computeProgress(s2.getDoc(), D).balance).toBe(50)
  expect(buy(s2, D, { kind: 'reward', cost: 51 })).toBe(null)
})

test('freeze options: yesterday and today when they do not count yet, one freeze per day', () => {
  const s = createStore(emptyDoc(), { now })
  const opts = freezeOptions(s.getDoc(), D)
  expect(opts.map((o) => [o.date, o.label])).toEqual([[addDays(D, -1), 'Yesterday'], [D, 'Today']])
  s.addLedger({ kind: 'freeze', cost: 200, at: D, ref: addDays(D, -1) })
  expect(freezeOptions(s.getDoc(), D).map((o) => o.date)).toEqual([D])
  const td = s.addTodo({ name: 'A', hours: 1, due: D, planned: D })
  s.updateTodo(td.id, { done: true }, D)
  expect(freezeOptions(s.getDoc(), D)).toEqual([])
})

test('upcoming Focus blocks from today on (not yet over), without ones already boosted', () => {
  const s = createStore(emptyDoc(), { now })
  const f = s.addEvent({ kind: 'focus', title: 'Focus time', start: 1080, end: 1200, repeat: { kind: 'daily', days: [] }, from: D, until: null })
  s.addEvent({ kind: 'event', title: 'Work', start: 540, end: 600, repeat: { kind: 'daily', days: [] }, from: D, until: null })
  const list = upcomingFocusBlocks(s.getDoc(), D, 600, 3)
  expect(list.map((b) => b.key)).toEqual([`${f.id}@${D}`, `${f.id}@${addDays(D, 1)}`, `${f.id}@${addDays(D, 2)}`])
  expect(upcomingFocusBlocks(s.getDoc(), D, 1200, 3).map((b) => b.date)).toEqual([addDays(D, 1), addDays(D, 2)])
  s.addLedger({ kind: 'boost', cost: 150, at: D, ref: `${f.id}@${addDays(D, 1)}` })
  expect(upcomingFocusBlocks(s.getDoc(), D, 600, 3).map((b) => b.date)).toEqual([D, addDays(D, 2)])
})

test('passable to-dos: open, not repeating, by due date', () => {
  const s = createStore(emptyDoc(), { now })
  const b = s.addTodo({ name: 'B', hours: 1, due: addDays(D, 2), planned: D })
  const a = s.addTodo({ name: 'A', hours: 1, due: D, planned: D })
  const c = s.addTodo({ name: 'C', hours: 1, due: D, planned: D })
  s.updateTodo(c.id, { done: true }, D)
  s.addRoutine({ name: 'R', hours: 1, repeat: { kind: 'daily', days: [] }, from: D })
  expect(passableTodos(s.getDoc()).map((x) => x.id)).toEqual([a.id, b.id])
})

test('undo: only a reward redeemed today; history newest first', () => {
  expect(canUndo({ kind: 'reward', at: D }, D)).toBe(true)
  expect(canUndo({ kind: 'reward', at: addDays(D, -1) }, D)).toBe(false)
  expect(canUndo({ kind: 'freeze', at: D }, D)).toBe(false)
  expect(canUndo({ kind: 'reward', at: D, deleted: true }, D)).toBe(false)
  const s = createStore(emptyDoc(), { now })
  s.addLedger({ kind: 'reward', cost: 10, at: addDays(D, -2), label: 'Old' })
  s.addLedger({ kind: 'freeze', cost: 200, at: D, ref: D })
  const x = s.addLedger({ kind: 'reward', cost: 10, at: D, label: 'New' })
  s.addLedger({ kind: 'reward', cost: 10, at: D, label: 'Gone' })
  s.deleteLedger(Object.values(s.getDoc().ledger).find((l) => l.label === 'Gone').id)
  expect(rewardHistory(s.getDoc()).map((l) => l.label)).toEqual(['New', 'Old'])
  expect(rewardHistory(s.getDoc())[0].id).toBe(x.id)
})
