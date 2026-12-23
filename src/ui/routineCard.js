// Morning and Night routines: a checklist card for today (To-dos tab, today's day view) and
// the Routines sheet (check off any part, and edit both lists).

import { escapeHtml } from './chip.js'
import { openDialog, confirmDialog } from './forms.js'
import { PARTS, PART_LABELS, habitsOf, routineStatus, isChecked } from '../model/habits.js'
import { ROUTINE_BONUS } from '../model/progress.js'

export const SUN_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
  '<path d="M17 18a5 5 0 0 0-10 0"/><path d="M12 2v7M4.2 10.2l1.4 1.4M1 18h2M21 18h2M18.4 11.6l1.4-1.4M23 22H1M8 6l4-4 4 4"/></svg>'
const MOON_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>'
const ICONS = { morning: SUN_SVG, night: MOON_SVG }

const RING_R = 15
const RING_C = 2 * Math.PI * RING_R

export function ringHtml(done, total) {
  const frac = total ? done / total : 0
  return `<span class="rc-ring${total && done === total ? ' full' : ''}" role="img" aria-label="${done} of ${total} done">` +
    `<svg viewBox="0 0 36 36" aria-hidden="true"><circle class="rc-track" cx="18" cy="18" r="${RING_R}"/>` +
    `<circle class="rc-fill" cx="18" cy="18" r="${RING_R}" stroke-dasharray="${(frac * RING_C).toFixed(2)} ${RING_C.toFixed(2)}"/></svg>` +
    `<span class="rc-num">${done}/${total}</span></span>`
}

function itemsHtml(doc, habits, date) {
  return `<ul class="rc-list">${habits.map((h) => {
    const on = isChecked(doc, h.id, date)
    return `<li><label class="rc-item${on ? ' on' : ''}"><input type="checkbox" class="rc-chk" data-habit="${escapeHtml(h.id)}"` +
      `${on ? ' checked' : ''}><span>${escapeHtml(h.name)}</span></label></li>`
  }).join('')}</ul>`
}

// A part's card for date. compact: one line (ring, title, count) that opens the sheet.
export function routineCardHtml(doc, part, date, { compact = false } = {}) {
  const s = routineStatus(doc, part, date)
  const title = `${PART_LABELS[part]} routine`
  if (s.total === 0) {
    return `<section class="rcard empty" data-part="${part}"><span class="rc-icon">${ICONS[part]}</span>` +
      `<div class="rc-text"><h3>${title}</h3><p>Add a few habits to check off each ${part === 'morning' ? 'morning' : 'night'}.</p></div>` +
      `<button type="button" class="btn rc-open" data-act="routines" data-part="${part}" data-edit="1">Set up</button></section>`
  }
  const left = s.total - s.done
  const sub = s.complete ? `All done · +${ROUTINE_BONUS} XP earned` : `${left} to go · +${ROUTINE_BONUS} XP when done`
  const head = `<header class="rc-head">${ringHtml(s.done, s.total)}<div class="rc-text"><h3>${title}</h3>` +
    `<p>${sub}</p></div><button type="button" class="btn rc-open" data-act="routines" data-part="${part}"` +
    `${compact ? ' aria-label="Open routines">Open' : ' data-edit="1" aria-label="Edit routine">Edit'}</button></header>`
  const list = compact || s.complete ? '' : itemsHtml(doc, s.habits, date)
  return `<section class="rcard${s.complete ? ' done' : ''}${compact ? ' compact' : ''}" data-part="${part}">${head}${list}</section>`
}

// Wires checkboxes and buttons inside root (cards rendered with routineCardHtml).
export function wireRoutineCards(root, { onToggleHabit, onOpenRoutines }) {
  root.addEventListener('click', (e) => {
    const chk = e.target.closest('.rcard .rc-chk')
    if (chk) { e.stopPropagation(); onToggleHabit?.(chk.dataset.habit, chk.checked); return }
    const open = e.target.closest('.rcard [data-act="routines"]')
    if (open) { e.stopPropagation(); onOpenRoutines?.(open.dataset.part, open.dataset.edit === '1') }
  })
}

// The Routines sheet: Morning | Night switch; today's checklist, or Edit (add, rename,
// reorder, delete). Redraws itself when the store changes while it is open.
export function openRoutinesSheet({ store, today, part = 'morning', edit = false, onToggleHabit }) {
  let shown = PARTS.includes(part) ? part : 'morning'
  let editing = edit
  const { dlg, close } = openDialog(`<div class="sheet-form rs"></div>`, { onClose: () => unsubscribe() })
  dlg.classList.add('rs-sheet')
  const box = dlg.querySelector('.rs')

  const segHtml = () => `<div class="ap-seg rs-seg" role="group" aria-label="Routine">` + PARTS.map((p) => {
    const s = routineStatus(store.getDoc(), p, today)
    return `<button type="button" class="ap-btn" data-part="${p}" aria-pressed="${p === shown}">` +
      `<span class="rs-ico">${ICONS[p]}</span>${PART_LABELS[p]}${s.total ? ` <span class="rs-count">${s.done}/${s.total}</span>` : ''}</button>`
  }).join('') + `</div>`

  const editHtml = (habits) =>
    `<ul class="rs-edit">${habits.map((h, i) =>
      `<li data-id="${escapeHtml(h.id)}"><input class="rs-name" type="text" value="${escapeHtml(h.name)}" aria-label="Habit name" autocomplete="off">` +
      `<button type="button" class="rs-btn" data-act="up" aria-label="Move up"${i === 0 ? ' disabled' : ''}>↑</button>` +
      `<button type="button" class="rs-btn" data-act="down" aria-label="Move down"${i === habits.length - 1 ? ' disabled' : ''}>↓</button>` +
      `<button type="button" class="rs-btn del" data-act="delete" aria-label="Delete">×</button></li>`).join('')}</ul>` +
    `<form class="rs-add"><input name="habit" type="text" placeholder="Add a habit, e.g. Stretch 10 min" aria-label="New habit" autocomplete="off">` +
    `<button type="submit" class="btn primary">Add</button></form>` +
    `<div class="err" data-error="habit"></div>`

  const draw = () => {
    const doc = store.getDoc()
    const habits = habitsOf(doc, shown)
    const s = routineStatus(doc, shown, today)
    const body = editing
      ? editHtml(habits)
      : habits.length
        ? `<div class="rs-sum">${ringHtml(s.done, s.total)}<p>${s.complete ? `All done today · +${ROUTINE_BONUS} XP earned` : `Check them off today for +${ROUTINE_BONUS} XP`}</p></div>` +
          itemsHtml(doc, s.habits, today)
        : `<p class="rs-empty">No ${shown} habits yet.</p>`
    const focused = document.activeElement?.closest?.('.rs-add') ? true : false
    box.innerHTML = `<h2>Routines</h2>${segHtml()}${body}` +
      `<div class="sheet-actions">` +
      `<button type="button" class="btn big" data-act="toggle-edit">${editing ? 'Done editing' : habits.length ? 'Edit list' : 'Add habits'}</button>` +
      `<button type="button" class="btn big primary" data-act="close">Close</button></div>`
    if (editing && focused) box.querySelector('.rs-add input')?.focus()
  }
  const unsubscribe = store.subscribe(() => { if (dlg.isConnected) draw() })
  draw()
  if (editing && !habitsOf(store.getDoc(), shown).length) box.querySelector('.rs-add input')?.focus()

  box.addEventListener('click', async (e) => {
    const seg = e.target.closest('.rs-seg [data-part]')
    if (seg) { shown = seg.dataset.part; draw(); return }
    const chk = e.target.closest('.rc-chk')
    if (chk) { onToggleHabit?.(chk.dataset.habit, chk.checked); return }
    const act = e.target.closest('[data-act]')?.dataset.act
    if (act === 'close') { close(); return }
    if (act === 'toggle-edit') {
      editing = !editing
      draw()
      // Only an empty list jumps to the add field (no keyboard popping up otherwise).
      if (editing && !habitsOf(store.getDoc(), shown).length) box.querySelector('.rs-add input')?.focus()
      return
    }
    const li = e.target.closest('.rs-edit li')
    if (!li) return
    if (act === 'up') store.moveHabit(li.dataset.id, -1)
    else if (act === 'down') store.moveHabit(li.dataset.id, 1)
    else if (act === 'delete') {
      const name = li.querySelector('.rs-name').value
      if (await confirmDialog(`Remove "${name}" from your ${PART_LABELS[shown]} routine?`, 'Remove')) store.deleteHabit(li.dataset.id)
    }
  })
  // Rename when a name field is left or Enter is pressed (a blank name keeps the old one).
  box.addEventListener('change', (e) => {
    const input = e.target.closest('.rs-name')
    if (!input) return
    const li = input.closest('li')
    const name = input.value.trim()
    if (name) store.renameHabit(li.dataset.id, name)
    else draw()
  })
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.closest('.rs-name')) { e.preventDefault(); e.target.blur() }
  })
  box.addEventListener('submit', (e) => {
    e.preventDefault()
    const input = box.querySelector('.rs-add input')
    const name = input.value.trim()
    if (!name) { box.querySelector('[data-error="habit"]').textContent = 'Give it a name'; return }
    store.addHabit({ name, part: shown }, today)
    box.querySelector('.rs-add input')?.focus()
  })
  return { close }
}
