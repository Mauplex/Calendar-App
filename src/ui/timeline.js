// Pure geometry and summary maths for the day timeline.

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

// occurrences: {start, end}; todos: {hours, start: number|null} (start already effective).
export function daySummary(occurrences, todos) {
  let eventHours = 0
  let todoHours = 0
  let placedHours = 0
  let latest = null
  const end = (m) => { latest = latest === null ? m : Math.max(latest, m) }
  for (const o of occurrences) {
    eventHours += (o.end - o.start) / 60
    end(o.end)
  }
  for (const t of todos) {
    todoHours += t.hours
    if (t.start !== null && t.start !== undefined) {
      placedHours += t.hours
      end(t.start + t.hours * 60)
    }
  }
  return { eventHours, todoHours, placedHours, freeAfter: latest === null ? null : Math.min(latest, DAY_MINUTES) }
}
