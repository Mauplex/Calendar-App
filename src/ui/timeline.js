// Pure geometry and summary maths for the day timeline.

import { daysBetween, formatDuration, formatRange, formatTime } from '../lib/dates.js'

export const HOUR_PX = 44
export const DAY_MINUTES = 1440

export const snap = (minutes) => Math.round(minutes / 15) * 15
export const pxToMinutes = (px, hourPx) => (px / hourPx) * 60
export const minutesToPx = (min, hourPx) => (min / 60) * hourPx

// Ids of every block that overlaps another block. Blocks that only touch do not overlap.
export function overlaps(blocks) {
  const hit = new Set()
  for (let i = 0; i < blocks.length; i++) {
    for (let j = i + 1; j < blocks.length; j++) {
      const a = blocks[i]
      const b = blocks[j]
      if (a.start < b.end && b.start < a.end) {
        hit.add(a.id)
        hit.add(b.id)
      }
    }
  }
  return hit
}

const overlapsSpan = (a, b) => a.start < b.end && b.start < a.end

// Minutes of a Focus time block left after the placed to-dos that overlap it (each counted in
// full, so one running past the end makes the block go "over"). Negative means over.
// placed: [{start, end}].
export function focusCapacity(block, placed) {
  let used = 0
  for (const p of placed) if (overlapsSpan(block, p)) used += p.end - p.start
  return block.end - block.start - used
}

export function capacityText(freeMinutes) {
  if (freeMinutes === 0) return 'Full'
  return freeMinutes > 0 ? `${formatDuration(freeMinutes / 60)} free` : `${formatDuration(-freeMinutes / 60)} over`
}

// Places unplaced to-dos into a block's free time: most urgent due first, then shortest first.
// Each goes at the earliest 15-minute boundary where it fits entirely inside the block without
// touching anything in placed ([{start, end}]: placed to-dos, and any other busy time).
// Done to-dos are skipped. -> [{id, start}], in placing order.
export function fillFocusBlock(block, placed, unplaced, today) {
  const busy = placed.map((p) => ({ start: p.start, end: p.end }))
  const order = unplaced.filter((t) => !t.done).sort((a, b) =>
    daysBetween(today, a.due) - daysBetween(today, b.due) || a.hours - b.hours || a.name.localeCompare(b.name))
  const first = Math.ceil(block.start / 15) * 15
  const out = []
  for (const t of order) {
    const minutes = Math.round(t.hours * 60)
    for (let start = first; start + minutes <= block.end; start += 15) {
      const span = { start, end: start + minutes }
      if (busy.some((b) => overlapsSpan(span, b))) continue
      busy.push(span)
      out.push({ id: t.id, start })
      break
    }
  }
  return out
}

// Times for routine instances that place themselves in Focus time (derived at render, never
// written). dayOccurrences: [{start, end, kind}]; placedTodos: [{start, end}] (to-dos with a
// time); routineInstances: [{id, hours, order}], placed by order (the routine's age), then
// shortest first. Each goes at the earliest 15-minute boundary in the earliest Focus time block
// where it fits without touching an ordinary event, a placed to-do or one placed before it.
// Ones that fit nowhere are left out. -> Map(id -> start)
export function autoPlaceRoutines(dayOccurrences, placedTodos, routineInstances) {
  const blocks = dayOccurrences.filter((o) => o.kind === 'focus').sort((a, b) => a.start - b.start)
  const busy = [
    ...dayOccurrences.filter((o) => o.kind !== 'focus').map((o) => ({ start: o.start, end: o.end })),
    ...placedTodos.map((p) => ({ start: p.start, end: p.end })),
  ]
  const order = [...routineInstances].sort((a, b) =>
    a.order - b.order || a.hours - b.hours || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const out = new Map()
  for (const r of order) {
    const minutes = Math.round(r.hours * 60)
    search: for (const block of blocks) {
      for (let start = Math.ceil(block.start / 15) * 15; start + minutes <= block.end; start += 15) {
        const span = { start, end: start + minutes }
        if (busy.some((b) => overlapsSpan(span, b))) continue
        busy.push(span)
        out.set(r.id, start)
        break search
      }
    }
  }
  return out
}

// occurrences: {start, end, kind}; todos: {hours, start: number|null} (start already effective).
// Focus time ('focus') is summed apart from events, with the free time left in it. Both count
// as planned time for "free after".
export function daySummary(occurrences, todos) {
  let eventHours = 0
  let focusHours = 0
  let focusFreeHours = 0
  let todoHours = 0
  let placedHours = 0
  let latest = null
  const end = (m) => { latest = latest === null ? m : Math.max(latest, m) }
  const placed = todos.filter((t) => t.start !== null && t.start !== undefined)
    .map((t) => ({ start: t.start, end: t.start + t.hours * 60 }))
  for (const o of occurrences) {
    if (o.kind === 'focus') {
      focusHours += (o.end - o.start) / 60
      focusFreeHours += Math.max(0, focusCapacity(o, placed)) / 60
    } else {
      eventHours += (o.end - o.start) / 60
    }
    end(o.end)
  }
  for (const t of todos) todoHours += t.hours
  for (const p of placed) {
    placedHours += (p.end - p.start) / 60
    end(p.end)
  }
  return { eventHours, focusHours, focusFreeHours, todoHours, placedHours, freeAfter: latest === null ? null : Math.min(latest, DAY_MINUTES) }
}

// "6–8 PM", or "11 AM–1 PM" when the two ends differ in AM/PM.
export function spanText(start, end) {
  const a = formatTime(start)
  const b = formatTime(end)
  const sa = a.slice(-2)
  return sa === b.slice(-2) ? `${formatRange(start, end)} ${sa}` : `${a}–${b}`
}
