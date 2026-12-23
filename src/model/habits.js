// Morning and Night routines: a short list of habits for each, checked off per day.
// A check is stored as `${habitId}@${date}` so two devices checking the same day agree.

export const PARTS = ['morning', 'night']
export const PART_LABELS = { morning: 'Morning', night: 'Night' }

export const checkId = (habitId, date) => `${habitId}@${date}`

const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

export function habitsOf(doc, part) {
  return Object.values(doc.habits || {}).filter((h) => h && !h.deleted && h.part === part).sort(byOrder)
}

// The habits that a day's routine asks for: ones added later don't change earlier days.
export const habitsOn = (doc, part, date) => habitsOf(doc, part).filter((h) => !h.since || h.since <= date)

export function isChecked(doc, habitId, date) {
  const c = doc.habitChecks?.[checkId(habitId, date)]
  return !!c && !c.deleted && c.done === true
}

export function routineStatus(doc, part, date) {
  const habits = habitsOn(doc, part, date)
  const done = habits.filter((h) => isChecked(doc, h.id, date)).length
  return { habits, done, total: habits.length, complete: habits.length > 0 && done === habits.length }
}

export const routineComplete = (doc, part, date) => routineStatus(doc, part, date).complete

// Moves one habit up (-1) or down (+1) within its list: the list is renumbered 0..n-1 and
// only the habits whose order changed are returned ({ id, order }).
export function reorderHabits(list, id, dir) {
  const ids = [...list].sort(byOrder).map((h) => h.id)
  const i = ids.indexOf(id)
  const j = i + dir
  if (i >= 0 && j >= 0 && j < ids.length) [ids[i], ids[j]] = [ids[j], ids[i]]
  const old = new Map(list.map((h) => [h.id, h.order]))
  return ids.map((hid, order) => ({ id: hid, order })).filter((x) => old.get(x.id) !== x.order)
}

// Which routine card fits the time of day (minutes since midnight).
export function routinePartAt(minutes) {
  if (minutes < 12 * 60) return 'morning'
  if (minutes >= 18 * 60) return 'night'
  return null
}
