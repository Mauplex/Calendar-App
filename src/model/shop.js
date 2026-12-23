// The Commitment Points shop: prices and the choices each item offers. Spending is a ledger
// entry; the balance is always derived (see progress.js), so a purchase is refused when it
// would go below zero.

import { addDays } from '../lib/dates.js'
import { occurrencesOn } from './recurrence.js'
import { computeProgress } from './progress.js'

export const PRICES = { freeze: 200, pass: 100, boost: 150 }
export const UNLOCK_PRICES = {
  'color:sunset': 500, 'color:forest': 500, 'color:neon': 500, 'celebrate:sparks': 300, 'celebrate:fireworks': 600,
}

const live = (col) => Object.values(col || {}).filter((x) => x && !x.deleted)

// Spends cost on a ledger entry, or returns null when the balance is short.
export function buy(store, today, { kind, cost, ref, label }) {
  if (computeProgress(store.getDoc(), today).balance < cost) return null
  return store.addLedger({ kind, cost, at: today, ref, label })
}

// Days a Streak freeze can still cover: yesterday and today, when they don't count yet
// (one freeze per day).
export function freezeOptions(doc, today) {
  const p = computeProgress(doc, today)
  const frozen = new Set(live(doc.ledger).filter((l) => l.kind === 'freeze').map((l) => l.ref))
  return [[addDays(today, -1), 'Yesterday'], [today, 'Today']]
    .filter(([d]) => !frozen.has(d) && !p.byDay[d]?.counts)
    .map(([date, label]) => ({ date, label }))
}

// Focus blocks from today on (today's only while not over), not yet boosted.
export function upcomingFocusBlocks(doc, today, nowMinutes, days = 7) {
  const boosted = new Set(live(doc.ledger).filter((l) => l.kind === 'boost').map((l) => l.ref))
  const out = []
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i)
    for (const o of occurrencesOn(doc, date)) {
      if (o.kind !== 'focus') continue
      if (i === 0 && o.end <= nowMinutes) continue
      const key = `${o.eventId}@${date}`
      if (!boosted.has(key)) out.push({ ...o, key })
    }
  }
  return out
}

// Open one-off to-dos whose due date a pass can push, soonest due first.
export function passableTodos(doc) {
  return live(doc.todos).filter((t) => !t.done && !t.routineId)
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.name.localeCompare(b.name)))
}

// A reward redeemed today can be taken back (its points return).
export const canUndo = (entry, today) => entry.kind === 'reward' && entry.at === today && !entry.deleted

export function rewardHistory(doc, limit = 10) {
  return live(doc.ledger).filter((l) => l.kind === 'reward')
    .sort((a, b) => (a.at !== b.at ? (a.at < b.at ? 1 : -1) : b.updatedAt - a.updatedAt))
    .slice(0, limit)
}
