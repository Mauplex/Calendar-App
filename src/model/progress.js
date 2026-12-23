// Commitment XP, Focus Rank, Commitment Points, streaks and badges. Everything here is derived
// from the synced doc (to-dos with doneAt, habit checks, the ledger), never stored, so two
// devices can't disagree about a total.

import { addDays } from '../lib/dates.js'
import { occurrencesOn } from './recurrence.js'
import { routineComplete, PARTS } from './habits.js'

export const XP_PER_QUARTER_HOUR = 10
export const ROUTINE_BONUS = 30
export const FULL_VALUE_REPEATS = 3
export const RANKS = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Master']
const TIERS = ['I', 'II', 'III', 'IV', 'V']
const MAX_STREAK_BONUS_DAYS = 10

// The day a to-do was checked off. Older data has no doneAt: its own day stands in.
export const doneDay = (todo) => todo.doneAt ?? todo.date ?? todo.planned
const dueOf = (todo) => todo.due ?? todo.date ?? todo.planned

export function isSpotOn(todo) {
  if (typeof todo.actualMinutes !== 'number') return false
  const est = todo.hours * 60
  return Math.abs(todo.actualMinutes - est) <= Math.max(15, est * 0.2)
}

function timingBonus(todo) {
  const day = doneDay(todo)
  const due = dueOf(todo)
  if (!day || !due) return 0
  if (day < due) return 0.25
  return day === due ? 0.1 : 0
}

// Labels for the bonuses a done to-do earns, for the "+XP" flash.
export function todoBonuses(todo) {
  const out = []
  const t = timingBonus(todo)
  if (t === 0.25) out.push('Early +25%')
  else if (t === 0.1) out.push('On the due day +10%')
  if (isSpotOn(todo)) out.push('Spot-on estimate')
  return out
}

// XP for one done to-do before the day's streak multiplier. Based on the estimate, so working
// slower never earns more. boosted: inside a Double-XP Focus block; diminished: a repeating
// to-do past the first three done that day.
export function xpForTodo(todo, { boosted = false, diminished = false } = {}) {
  const base = todo.hours * 4 * XP_PER_QUARTER_HOUR * (boosted ? 2 : 1)
  const bonus = timingBonus(todo) + (isSpotOn(todo) ? 0.1 : 0)
  return Math.round(base * (1 + bonus) * (diminished ? 0.5 : 1))
}

// Cumulative XP needed for level n.
export const levelXp = (n) => (100 * n * (n + 1)) / 2

export function levelFromXp(xp) {
  let n = 0
  while (levelXp(n + 1) <= xp) n++
  return n
}

export function rankFor(level) {
  if (level <= 0) return { name: 'Unranked', tier: 0, label: 'Unranked' }
  const i = Math.min(level, RANKS.length * TIERS.length) - 1
  const name = RANKS[Math.floor(i / TIERS.length)]
  const tier = (i % TIERS.length) + 1
  const label = `${name} ${TIERS[tier - 1]}${level > RANKS.length * TIERS.length ? ` · Lv ${level}` : ''}`
  return { name, tier, label }
}

// The first level of each rank name.
export const rankLevel = (name) => RANKS.indexOf(name) * TIERS.length + 1

export const BADGES = [
  { id: 'early-bird', name: 'Early Bird', desc: 'Finish 30 Morning routines', icon: '🌅', goal: 30, value: (s) => s.morningDays },
  { id: 'night-owl', name: 'Night Owl', desc: 'Finish 30 Night routines', icon: '🦉', goal: 30, value: (s) => s.nightDays },
  { id: 'spot-on', name: 'Spot-on', desc: '25 spot-on time estimates', icon: '🎯', goal: 25, value: (s) => s.spotOn },
  { id: 'committed', name: 'Committed', desc: 'Reach a 7-day streak', icon: '🔥', goal: 7, value: (s) => s.bestStreak },
  { id: 'unstoppable', name: 'Unstoppable', desc: 'Reach a 30-day streak', icon: '⚡', goal: 30, value: (s) => s.bestStreak },
  { id: 'centurion', name: 'Centurion', desc: 'Complete 100 to-dos', icon: '💯', goal: 100, value: (s) => s.doneCount },
  ...RANKS.slice(1).map((name) => ({
    id: `rank-${name.toLowerCase()}`, name, desc: `Reach ${name} rank`, icon: '🏅', rank: name,
    goal: rankLevel(name), value: (s) => s.level,
  })),
]

const live = (col) => Object.values(col || {}).filter((x) => x && !x.deleted)

// Done to-dos that count: not deleted, and a repeating to-do's day only while its routine lives.
function doneTodos(doc) {
  return live(doc.todos).filter((t) => {
    if (!t.done) return false
    if (!t.routineId) return true
    const r = doc.routines?.[t.routineId]
    return !!r && !r.deleted
  })
}

// Which done to-dos are inside a boosted Focus block: Set of to-do ids.
function boostedIds(doc, todos, boosts) {
  const out = new Set()
  for (const b of boosts) {
    const m = /^(.+)@(\d{4}-\d{2}-\d{2})$/.exec(b.ref ?? '')
    if (!m) continue
    const [, eventId, date] = m
    const block = occurrencesOn(doc, date).find((o) => o.eventId === eventId && o.kind === 'focus')
    if (!block) continue
    for (const t of todos) {
      const planned = t.date ?? t.planned
      if (doneDay(t) === date && planned === date && typeof t.start === 'number' &&
        t.start >= block.start && t.start < block.end) out.add(t.id)
    }
  }
  return out
}

export function computeProgress(doc, today) {
  const todos = doneTodos(doc)
  const ledger = live(doc.ledger)
  const boosted = boostedIds(doc, todos, ledger.filter((l) => l.kind === 'boost'))
  const freezes = new Set(ledger.filter((l) => l.kind === 'freeze').map((l) => l.ref))

  // To-do XP per day (before the streak multiplier).
  const days = new Map()
  const dayOf = (d) => {
    if (!days.has(d)) days.set(d, { xp: 0, todoXp: 0, todos: 0, morning: false, night: false, counts: false })
    return days.get(d)
  }
  const byDayTodos = new Map()
  for (const t of todos) {
    let d = doneDay(t)
    if (!d) continue
    if (!t.doneAt && d > today) d = today // older data planned ahead: counted no later than today
    if (!byDayTodos.has(d)) byDayTodos.set(d, [])
    byDayTodos.get(d).push(t)
  }
  for (const [d, list] of byDayTodos) {
    const entry = dayOf(d)
    const repeats = []
    for (const t of list) {
      const xp = xpForTodo(t, { boosted: boosted.has(t.id) })
      if (t.routineId) repeats.push({ t, xp })
      else entry.todoXp += xp
    }
    // The best three repeating to-dos of the day keep full value.
    repeats.sort((a, b) => b.xp - a.xp)
    repeats.forEach(({ t, xp }, i) => {
      entry.todoXp += i < FULL_VALUE_REPEATS ? xp : xpForTodo(t, { boosted: boosted.has(t.id), diminished: true })
    })
    entry.todos = list.length
  }

  // Full routines per day.
  const checkDays = new Set(live(doc.habitChecks).filter((c) => c.done).map((c) => c.date))
  for (const d of checkDays) {
    for (const part of PARTS) {
      if (routineComplete(doc, part, d)) dayOf(d)[part] = true
    }
  }
  for (const d of freezes) if (typeof d === 'string' && d <= today) dayOf(d)

  // Walk every day from the first with activity to today: streaks, multiplier, totals.
  const keys = [...days.keys()].sort()
  let xp = 0
  let run = 0
  let best = 0
  let streak = 0
  const byDay = {}
  if (keys.length) {
    const last = keys[keys.length - 1] > today ? keys[keys.length - 1] : today
    for (let d = keys[0]; d <= last; d = addDays(d, 1)) {
      const e = days.get(d)
      const counts = !!e && (e.todos > 0 || e.morning || e.night || freezes.has(d))
      if (e) {
        const mult = 1 + Math.min(run, MAX_STREAK_BONUS_DAYS) * 0.05
        e.xp = Math.round(e.todoXp * mult) + (e.morning ? ROUTINE_BONUS : 0) + (e.night ? ROUTINE_BONUS : 0)
        e.counts = counts
        xp += e.xp
        byDay[d] = { xp: e.xp, todos: e.todos, morning: e.morning, night: e.night, counts }
      }
      if (d === today) streak = counts ? run + 1 : run
      run = counts ? run + 1 : 0
      best = Math.max(best, run)
    }
  }

  const level = levelFromXp(xp)
  const pointsEarned = Math.floor(xp / 10)
  const pointsSpent = ledger.reduce((s, l) => s + (Number(l.cost) || 0), 0)
  const stats = {
    level,
    bestStreak: best,
    morningDays: Object.values(byDay).filter((e) => e.morning).length,
    nightDays: Object.values(byDay).filter((e) => e.night).length,
    spotOn: todos.filter(isSpotOn).length,
    doneCount: todos.length,
  }
  const badges = BADGES.map((b) => {
    const value = b.value(stats)
    return {
      id: b.id, name: b.name, desc: b.desc, icon: b.icon, rank: b.rank ?? null,
      goal: b.goal, progress: Math.min(value, b.goal), earned: value >= b.goal,
    }
  })
  return {
    xp,
    level,
    rank: rankFor(level),
    xpIntoLevel: xp - levelXp(level),
    xpForLevel: levelXp(level + 1) - levelXp(level),
    pointsEarned,
    pointsSpent,
    balance: pointsEarned - pointsSpent,
    streak,
    bestStreak: best,
    byDay,
    unlocked: new Set(ledger.filter((l) => l.kind === 'unlock').map((l) => l.ref)),
    badges,
    stats,
  }
}
