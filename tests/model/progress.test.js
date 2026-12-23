import {
  computeProgress, xpForTodo, levelFromXp, levelXp, rankFor, isSpotOn, todoBonuses, BADGES,
} from '../../src/model/progress.js'
import { emptyDoc } from '../../src/model/store.js'
import { addDays } from '../../src/lib/dates.js'

const TODAY = '2026-12-23'
let n = 0
const todo = (over = {}) => ({
  id: `t${++n}`, name: 'Task', hours: 1, due: TODAY, planned: TODAY, start: null, done: true, doneAt: TODAY,
  actualMinutes: null, updatedAt: 1, ...over,
})
const docOf = ({ todos = [], habits = [], habitChecks = [], ledger = [], events = [], routines = [] } = {}) => ({
  ...emptyDoc(),
  todos: Object.fromEntries(todos.map((t) => [t.id, t])),
  habits: Object.fromEntries(habits.map((h) => [h.id, h])),
  habitChecks: Object.fromEntries(habitChecks.map((c) => [c.id, c])),
  ledger: Object.fromEntries(ledger.map((l) => [l.id, l])),
  events: Object.fromEntries(events.map((e) => [e.id, e])),
  routines: Object.fromEntries(routines.map((r) => [r.id, r])),
})
const check = (habitId, date, done = true) => ({ id: `${habitId}@${date}`, habitId, date, done, updatedAt: 1 })
const habit = (id, part, over = {}) => ({ id, name: id, part, order: 0, updatedAt: 1, ...over })
const ledger = (kind, cost, over = {}) => ({ id: `l${++n}`, kind, cost, at: TODAY, updatedAt: 1, ...over })

describe('xpForTodo', () => {
  test('10 XP per 15 minutes of the estimate, plus 10% on the due day', () => {
    expect(xpForTodo(todo({ hours: 1 }))).toBe(44) // 40 +10% on due day
    expect(xpForTodo(todo({ hours: 0.25, due: addDays(TODAY, 3) }))).toBe(13) // 10 +25% = 12.5 -> 13
  })
  test('early +25%, due day +10%, late 0 (never negative)', () => {
    expect(xpForTodo(todo({ hours: 2, due: addDays(TODAY, 1) }))).toBe(100)
    expect(xpForTodo(todo({ hours: 2, due: TODAY }))).toBe(88)
    expect(xpForTodo(todo({ hours: 2, due: addDays(TODAY, -4) }))).toBe(80)
  })
  test('uses the estimate, not the actual time', () => {
    expect(xpForTodo(todo({ hours: 1, due: addDays(TODAY, -1), actualMinutes: 300 }))).toBe(40)
  })
  test('spot-on estimate: within max(15m, 20%) adds 10%', () => {
    expect(isSpotOn(todo({ hours: 1, actualMinutes: 75 }))).toBe(true)
    expect(isSpotOn(todo({ hours: 1, actualMinutes: 76 }))).toBe(false)
    expect(isSpotOn(todo({ hours: 4, actualMinutes: 288 }))).toBe(true) // 20% of 240 = 48
    expect(isSpotOn(todo({ hours: 4, actualMinutes: 289 }))).toBe(false)
    expect(isSpotOn(todo({ hours: 1, actualMinutes: null }))).toBe(false)
    expect(xpForTodo(todo({ hours: 1, due: addDays(TODAY, -1), actualMinutes: 60 }))).toBe(44)
    expect(xpForTodo(todo({ hours: 1, due: addDays(TODAY, 2), actualMinutes: 50 }))).toBe(54) // 40 * 1.35
  })
  test('boost doubles base; diminished halves', () => {
    expect(xpForTodo(todo({ hours: 1, due: addDays(TODAY, -1) }), { boosted: true })).toBe(80)
    expect(xpForTodo(todo({ hours: 1, due: addDays(TODAY, -1) }), { diminished: true })).toBe(20)
  })
  test('a routine instance is due on its own day; legacy done to-dos use their planned day', () => {
    expect(xpForTodo({ id: 'r:x@2026-12-20', routineId: 'x', date: '2026-12-20', hours: 0.5, due: '2026-12-20', done: true })).toBe(22)
    expect(xpForTodo({ id: 'old', hours: 1, due: '2026-12-25', planned: '2026-12-20', done: true })).toBe(50)
  })
  test('bonus labels', () => {
    expect(todoBonuses(todo({ hours: 1, due: addDays(TODAY, 1), actualMinutes: 60 }))).toEqual(['Early +25%', 'Spot-on estimate'])
    expect(todoBonuses(todo({ hours: 1, due: TODAY }))).toEqual(['On the due day +10%'])
  })
})

describe('levels and ranks', () => {
  test('level n needs 100*n*(n+1)/2 XP', () => {
    expect(levelXp(1)).toBe(100)
    expect(levelXp(2)).toBe(300)
    expect(levelFromXp(0)).toBe(0)
    expect(levelFromXp(99)).toBe(0)
    expect(levelFromXp(100)).toBe(1)
    expect(levelFromXp(299)).toBe(1)
    expect(levelFromXp(300)).toBe(2)
    expect(levelFromXp(levelXp(32) + 5)).toBe(32)
  })
  test('ranks: Unranked, Bronze I .. Master V, then levels past Master V', () => {
    expect(rankFor(0)).toEqual({ name: 'Unranked', tier: 0, label: 'Unranked' })
    expect(rankFor(1)).toEqual({ name: 'Bronze', tier: 1, label: 'Bronze I' })
    expect(rankFor(5).label).toBe('Bronze V')
    expect(rankFor(6).label).toBe('Silver I')
    expect(rankFor(12).label).toBe('Gold II')
    expect(rankFor(30).label).toBe('Master V')
    expect(rankFor(32)).toEqual({ name: 'Master', tier: 5, label: 'Master V · Lv 32' })
  })
})

describe('computeProgress', () => {
  test('empty doc (and an old doc without the new collections)', () => {
    const p = computeProgress({ version: 1, todos: {}, events: {} }, TODAY)
    expect(p).toMatchObject({ xp: 0, level: 0, xpIntoLevel: 0, xpForLevel: 100, pointsEarned: 0, pointsSpent: 0, balance: 0, streak: 0, bestStreak: 0 })
    expect(p.rank.label).toBe('Unranked')
    expect(p.unlocked).toBeInstanceOf(Set)
    expect(p.badges).toHaveLength(BADGES.length)
  })

  test('undone and deleted to-dos earn nothing (unchecking removes XP)', () => {
    const p = computeProgress(docOf({ todos: [todo({ done: false, doneAt: null }), todo({ deleted: true })] }), TODAY)
    expect(p.xp).toBe(0)
  })

  test('streak multiplier: 5% per streak day entering the day, max x1.5', () => {
    // Done one 1h to-do (late, 40 XP) on each of the last 3 days including today.
    const todos = [0, 1, 2].map((i) => todo({ doneAt: addDays(TODAY, -i), planned: addDays(TODAY, -i), due: '2026-01-01' }))
    const p = computeProgress(docOf({ todos }), TODAY)
    // day -2: x1.00 = 40; day -1: x1.05 = 42; today: x1.10 = 44
    expect(p.xp).toBe(126)
    expect(p.streak).toBe(3)
    expect(p.byDay[TODAY]).toMatchObject({ xp: 44, todos: 1, counts: true })
    const long = Array.from({ length: 15 }, (_, i) => todo({ doneAt: addDays(TODAY, -i), due: '2026-01-01' }))
    expect(computeProgress(docOf({ todos: long }), TODAY).byDay[TODAY].xp).toBe(60)
  })

  test('repeating to-dos: first 3 per day full value, the rest x0.5', () => {
    const routine = { id: 'rt', name: 'R', hours: 1, repeat: { kind: 'daily', days: [] }, from: '2026-01-01', until: null, updatedAt: 1 }
    const inst = (i) => ({ id: `r:rt${i}@${TODAY}`, routineId: 'rt', date: TODAY, name: 'R', hours: 1, due: TODAY, planned: TODAY, done: true, doneAt: TODAY, updatedAt: 1 })
    const p = computeProgress(docOf({ routines: [routine], todos: [1, 2, 3, 4].map(inst) }), TODAY)
    expect(p.xp).toBe(44 * 3 + 22)
  })

  test("a deleted repeating to-do's days don't count", () => {
    const routine = { id: 'rt', deleted: true, name: 'R', hours: 1, repeat: { kind: 'daily', days: [] }, from: '2026-01-01', updatedAt: 1 }
    const inst = { id: `r:rt@${TODAY}`, routineId: 'rt', date: TODAY, hours: 1, due: TODAY, done: true, doneAt: TODAY, updatedAt: 1 }
    expect(computeProgress(docOf({ routines: [routine], todos: [inst] }), TODAY).xp).toBe(0)
  })

  test('full Morning / Night routine: +30 XP each, counts for the streak', () => {
    const habits = [habit('m1', 'morning'), habit('m2', 'morning', { order: 1 }), habit('n1', 'night')]
    const half = computeProgress(docOf({ habits, habitChecks: [check('m1', TODAY)] }), TODAY)
    expect(half.xp).toBe(0)
    expect(half.streak).toBe(0)
    const full = computeProgress(docOf({ habits, habitChecks: [check('m1', TODAY), check('m2', TODAY), check('n1', TODAY)] }), TODAY)
    expect(full.xp).toBe(60)
    expect(full.byDay[TODAY]).toMatchObject({ morning: true, night: true, counts: true })
    expect(full.streak).toBe(1)
    // An unchecked record does not count; a deleted habit is not required.
    const unchecked = computeProgress(docOf({ habits, habitChecks: [check('m1', TODAY), check('m2', TODAY, false)] }), TODAY)
    expect(unchecked.xp).toBe(0)
    const delHabits = [habit('m1', 'morning'), habit('m2', 'morning', { deleted: true })]
    expect(computeProgress(docOf({ habits: delHabits, habitChecks: [check('m1', TODAY)] }), TODAY).xp).toBe(30)
  })

  test('a habit added later is not required on earlier days', () => {
    const y = addDays(TODAY, -1)
    const habits = [habit('m1', 'morning'), habit('m2', 'morning', { since: TODAY })]
    const p = computeProgress(docOf({ habits, habitChecks: [check('m1', y)] }), TODAY)
    expect(p.byDay[y].morning).toBe(true)
  })

  test('a part with no habits never gives the bonus', () => {
    expect(computeProgress(docOf({ habits: [habit('n1', 'night', { deleted: true })], habitChecks: [check('n1', TODAY)] }), TODAY).xp).toBe(0)
  })

  test('streak: today in progress; a gap breaks it; freeze covers a day; best streak kept', () => {
    const d = (i) => addDays(TODAY, -i)
    const t = (i) => todo({ doneAt: d(i), due: '2026-01-01' })
    // Done 10..8 days ago, then 6..1 days ago (gap at 7), nothing yet today.
    const todos = [10, 9, 8, 6, 5, 4, 3, 2, 1].map(t)
    const p = computeProgress(docOf({ todos }), TODAY)
    expect(p.streak).toBe(6)
    expect(p.bestStreak).toBe(6)
    const frozen = computeProgress(docOf({ todos, ledger: [ledger('freeze', 200, { ref: d(7) })] }), TODAY)
    expect(frozen.streak).toBe(10)
    expect(frozen.byDay[d(7)].counts).toBe(true)
    // A deleted freeze is gone.
    const undone = computeProgress(docOf({ todos, ledger: [ledger('freeze', 200, { ref: d(7), deleted: true })] }), TODAY)
    expect(undone.streak).toBe(6)
    // Two days missed before today: streak 0.
    expect(computeProgress(docOf({ todos: [t(3)] }), TODAY).streak).toBe(0)
    expect(computeProgress(docOf({ todos: [t(3)] }), TODAY).bestStreak).toBe(1)
  })

  test('boost doubles base XP of to-dos done that day that start inside the boosted Focus block', () => {
    const focus = { id: 'f', kind: 'focus', title: 'Focus time', start: 1080, end: 1200, repeat: { kind: 'daily', days: [] }, from: '2026-01-01', until: null, updatedAt: 1 }
    const late = { due: '2026-01-01' }
    const inBlock = todo({ ...late, start: 1080 })
    const outBlock = todo({ ...late, start: 600 })
    const unplaced = todo({ ...late, start: null })
    const base = docOf({ events: [focus], todos: [inBlock, outBlock, unplaced] })
    expect(computeProgress(base, TODAY).xp).toBe(120)
    const boosted = { ...base, ledger: { b: ledger('boost', 150, { id: 'b', ref: `f@${TODAY}` }) } }
    expect(computeProgress(boosted, TODAY).xp).toBe(160)
    // A boost for another day does nothing today.
    const other = { ...base, ledger: { b: ledger('boost', 150, { id: 'b', ref: `f@${addDays(TODAY, 1)}` }) } }
    expect(computeProgress(other, TODAY).xp).toBe(120)
  })

  test('points: floor(xp/10) earned, minus every live ledger cost', () => {
    const todos = [todo({ hours: 10, due: '2026-01-01' })] // 400 XP
    const spent = [ledger('reward', 15), ledger('unlock', 10, { ref: 'color:sunset' }), ledger('reward', 99, { deleted: true })]
    const p = computeProgress(docOf({ todos, ledger: spent }), TODAY)
    expect(p.xp).toBe(400)
    expect(p.level).toBe(2)
    expect(p.xpIntoLevel).toBe(100)
    expect(p.xpForLevel).toBe(300)
    expect(p.rank.label).toBe('Bronze II')
    expect(p.pointsEarned).toBe(40)
    expect(p.pointsSpent).toBe(25)
    expect(p.balance).toBe(15)
    expect([...p.unlocked]).toEqual(['color:sunset'])
  })

  test('badges with progress', () => {
    const habits = [habit('m1', 'morning')]
    const habitChecks = Array.from({ length: 12 }, (_, i) => check('m1', addDays(TODAY, -i)))
    const todos = Array.from({ length: 8 }, (_, i) => todo({ doneAt: addDays(TODAY, -i), due: '2026-01-01', actualMinutes: 60 }))
    const p = computeProgress(docOf({ habits, habitChecks, todos }), TODAY)
    const b = Object.fromEntries(p.badges.map((x) => [x.id, x]))
    expect(b['early-bird']).toMatchObject({ progress: 12, goal: 30, earned: false })
    expect(b['night-owl']).toMatchObject({ progress: 0, goal: 30 })
    expect(b['spot-on']).toMatchObject({ progress: 8, goal: 25 })
    expect(b.committed).toMatchObject({ progress: 7, goal: 7, earned: true })
    expect(b.unstoppable).toMatchObject({ progress: 12, goal: 30, earned: false })
    expect(b.centurion).toMatchObject({ progress: 8, goal: 100 })
    expect(b['rank-silver']).toMatchObject({ goal: 6, earned: p.level >= 6 })
    expect(p.badges.map((x) => x.id)).toEqual(BADGES.map((x) => x.id))
  })
})
