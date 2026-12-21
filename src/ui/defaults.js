// The day that "+ To-do" and "+ Event" default to.
// To-dos tab: today. Day view: the day shown. Phone month: the visible selected day (else today).
// PC month: today when it is in the shown month, otherwise the 1st of the shown month.
export function defaultNewItemDay({ view, mode, year, month0, selectedDay, dayKey, today }) {
  if (view === 'todos') return today
  if (view === 'day') return dayKey
  if (mode === 'phone') return selectedDay ?? today
  const prefix = `${year}-${String(month0 + 1).padStart(2, '0')}`
  return today.startsWith(prefix) ? today : `${prefix}-01`
}
