// "How long did it take?" when a to-do is checked off. One tap on a chip completes it;
// Not sure keeps the estimate (actualMinutes null); Cancel or Esc leaves it undone.

import { formatDuration } from '../lib/dates.js'
import { escapeHtml } from './chip.js'
import { openDialog } from './forms.js'

const OFFSETS = [-15, 15, 30, 60]
const MIN_MINUTES = 15
const fmt = (minutes) => formatDuration(minutes / 60)

// The estimate and common alternatives around it, ascending, at least 15 minutes, no repeats.
export function actualTimeChoices(hours) {
  const est = Math.round(hours * 60)
  const seen = new Set([est])
  const out = [{ minutes: est, label: fmt(est), planned: true }]
  for (const off of OFFSETS) {
    const m = Math.max(MIN_MINUTES, est + off)
    if (seen.has(m)) continue
    seen.add(m)
    out.push({ minutes: m, label: fmt(m), planned: false })
  }
  return out.sort((a, b) => a.minutes - b.minutes)
}

// onPick(minutes | null); onCancel() when closed without a pick.
export function openActualTimePrompt({ todo, onPick, onCancel }) {
  let picked = false
  const est = Math.round(todo.hours * 60)
  const chips = actualTimeChoices(todo.hours).map((c) =>
    `<button type="button" class="at-chip${c.planned ? ' planned' : ''}" data-min="${c.minutes}">` +
    `${escapeHtml(c.label)}${c.planned ? '<small>planned</small>' : ''}</button>`).join('')
  const hOpts = Array.from({ length: Math.max(13, Math.floor(est / 60) + 1) }, (_, i) =>
    `<option value="${i}"${i === Math.floor(est / 60) ? ' selected' : ''}>${i} h</option>`).join('')
  const mOpts = Array.from({ length: 12 }, (_, i) => i * 5).map((v) =>
    `<option value="${v}"${v === est % 60 ? ' selected' : ''}>${v} min</option>`).join('')
  const { dlg, close } = openDialog(
    `<form method="dialog" class="sheet-form at-form" novalidate>` +
    `<h2>How long did it take?</h2>` +
    `<p class="at-name">${escapeHtml(todo.name)}</p>` +
    `<div class="at-chips" role="group" aria-label="Time taken">${chips}</div>` +
    `<div class="at-more"><button type="button" class="btn at-alt" data-act="custom" aria-expanded="false">Other time…</button>` +
    `<button type="button" class="btn at-alt" data-act="unsure">Not sure</button></div>` +
    `<div class="at-custom" hidden><div class="pair">` +
    `<select name="ah" aria-label="Hours">${hOpts}</select><select name="am" aria-label="Minutes">${mOpts}</select></div>` +
    `<div class="err" data-error="custom"></div>` +
    `<button type="button" class="btn big primary" data-act="custom-save">Done</button></div>` +
    `<div class="sheet-actions"><button type="button" class="btn big" data-act="cancel">Cancel</button></div></form>`,
    { onClose: () => { if (!picked) onCancel?.() } },
  )
  const pick = (minutes) => {
    picked = true
    close()
    onPick(minutes)
  }
  dlg.addEventListener('click', (e) => {
    const chip = e.target.closest('.at-chip')
    if (chip) { pick(Number(chip.dataset.min)); return }
    const act = e.target.closest('[data-act]')?.dataset.act
    if (act === 'unsure') pick(null)
    else if (act === 'cancel') close()
    else if (act === 'custom') {
      const box = dlg.querySelector('.at-custom')
      box.hidden = !box.hidden
      e.target.closest('[data-act]').setAttribute('aria-expanded', String(!box.hidden))
    } else if (act === 'custom-save') {
      const minutes = Number(dlg.querySelector('[name=ah]').value) * 60 + Number(dlg.querySelector('[name=am]').value)
      if (minutes < 5) {
        dlg.querySelector('[data-error="custom"]').textContent = 'Pick at least 5 minutes'
        return
      }
      pick(minutes)
    }
  })
  dlg.querySelector('.at-chip.planned')?.focus()
  return { close }
}
