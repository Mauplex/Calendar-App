import { daysBetween } from '../lib/dates.js'

export const COLORS = {
  red: '#e5484d',
  orange: '#f08c2e',
  yellow: '#e2b714',
  gray: '#9aa5ad',
  done: '#3a4249',
}

// Urgency is counted in calendar days from today to the due date.
// A done to-do is neutral, and a past-due to-do that is not done is overdue.
export function urgency(dueKey, todayKey, done) {
  if (done) return { level: 'done', color: COLORS.done, overdue: false }

  const days = daysBetween(todayKey, dueKey)
  if (days < 0) return { level: 'overdue', color: COLORS.red, overdue: true }
  if (days <= 1) return { level: 'red', color: COLORS.red, overdue: false }
  if (days <= 3) return { level: 'orange', color: COLORS.orange, overdue: false }
  if (days <= 7) return { level: 'yellow', color: COLORS.yellow, overdue: false }
  return { level: 'gray', color: COLORS.gray, overdue: false }
}
