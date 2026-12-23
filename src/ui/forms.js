import { escapeHtml } from './chip.js'
import { FOCUS_TITLE, displayTitle } from '../model/recurrence.js'
import { COLORS, SKINS, COLOR_LABELS, SKIN_LABELS, normalizeAppearance, colorRef, celebrateRef } from './appearance.js'
import { CELEBRATIONS, CELEBRATION_LABELS } from './celebrate.js'
import { UNLOCK_PRICES } from '../model/shop.js'

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

// In-page <dialog>, with a fallback for browsers/jsdom without showModal.
// Cancel buttons and Esc close it. A tap outside closes it only with dismissOnOutsideTap,
// which is used for confirm dialogs alone: forms would lose what was typed.
export function openDialog(html, { onClose, dismissOnOutsideTap = false } = {}) {
  const dlg = document.createElement('dialog')
  dlg.className = 'sheet'
  dlg.innerHTML = html
  document.body.appendChild(dlg)
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    if (typeof dlg.close === 'function') {
      try { dlg.close() } catch { /* already closed */ }
    }
    dlg.removeAttribute('open')
    dlg.remove()
    onClose?.()
  }
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close() })
  if (dismissOnOutsideTap) dlg.addEventListener('mousedown', (e) => { if (e.target === dlg) close() })
  if (typeof dlg.showModal === 'function') dlg.showModal()
  else dlg.setAttribute('open', '')
  return { dlg, close }
}

function setError(dlg, field, message) {
  const el = dlg.querySelector(`[data-error="${field}"]`)
  if (el) el.textContent = message
}
const clearErrors = (dlg) => dlg.querySelectorAll('[data-error]').forEach((e) => { e.textContent = '' })

const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}
const toHhmm = (min) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`

// tone 'primary' for a purchase; the default is a danger (destructive) confirm.
export function confirmDialog(message, confirmLabel = 'OK', tone = 'danger') {
  return new Promise((resolve) => {
    let result = false
    const { dlg, close } = openDialog(
      `<form method="dialog" class="sheet-form"><p class="sheet-msg">${escapeHtml(message)}</p>` +
      `<div class="sheet-actions"><button type="button" class="btn big" data-act="cancel">Cancel</button>` +
      `<button type="button" class="btn big ${tone === 'primary' ? 'primary' : 'danger'}" data-act="ok">${escapeHtml(confirmLabel)}</button></div></form>`,
      { onClose: () => resolve(result), dismissOnOutsideTap: true },
    )
    dlg.querySelector('[data-act=cancel]').addEventListener('click', close)
    dlg.querySelector('[data-act=ok]').addEventListener('click', () => { result = true; close() })
  })
}

// The sync status menu: Sync now, or Disconnect Dropbox (after a confirm).
export function openStatusMenu({ onSyncNow, onDisconnect }) {
  const { dlg, close } = openDialog(
    `<form method="dialog" class="sheet-form"><p class="sheet-msg">Dropbox sync</p>` +
    `<div class="sheet-actions stack"><button type="button" class="btn big" data-act="sync">Sync now</button>` +
    `<button type="button" class="btn big danger" data-act="disconnect">Disconnect Dropbox</button>` +
    `<button type="button" class="btn big" data-act="cancel">Cancel</button></div></form>`,
    { dismissOnOutsideTap: true },
  )
  dlg.addEventListener('click', async (e) => {
    const act = e.target.closest('button[data-act]')?.dataset.act
    if (!act) return
    close()
    if (act === 'sync') onSyncNow()
    else if (act === 'disconnect' &&
      await confirmDialog('Disconnect Dropbox? Your data stays on this device.', 'Disconnect')) onDisconnect()
  })
}

// Appearance sheet: Colors, Layout and Celebrations; picks apply at once.
// onChange({ color, skin, celebrate }) is called on every pick. Locked colors and celebration
// styles show a lock and their price; tapping one calls onUnlock({ kind, id, ref, price, label }),
// which resolves true once bought (the pick then applies).
export function openAppearanceSheet({ appearance, onChange, unlocked = new Set(), onUnlock }) {
  let current = normalizeAppearance(appearance)
  const owned = new Set(unlocked)
  const lockOf = (kind, id) => {
    const ref = kind === 'color' ? colorRef(id) : kind === 'celebrate' ? celebrateRef(id) : null
    const price = ref ? UNLOCK_PRICES[ref] : undefined
    return price && !owned.has(ref) ? { ref, price } : null
  }
  const btn = (kind, id, labels) => {
    const lock = lockOf(kind, id)
    return `<button type="button" class="ap-btn${lock ? ' locked' : ''}" data-${kind}="${id}" ` +
      `aria-pressed="${current[kind] === id}"${kind === 'color' ? ` style="--sw:var(--sw-${id})"` : ''}>` +
      (kind === 'color' ? `<span class="ap-sw" aria-hidden="true"></span>` : '') +
      `<span class="ap-name">${escapeHtml(labels[id])}</span>` +
      (lock ? `<small class="ap-lock">🔒 ${lock.price} CP</small>` : '') + `</button>`
  }
  const seg = (kind, label, ids, labels, cls = '') =>
    `<div class="ap-row"><span class="ap-label" id="ap-${kind}">${label}</span>` +
    `<div class="ap-seg${cls}" role="group" aria-labelledby="ap-${kind}">` +
    ids.map((id) => btn(kind, id, labels)).join('') + `</div></div>`
  const { dlg, close } = openDialog(
    `<form method="dialog" class="sheet-form"><h2>Appearance</h2>` +
    seg('color', 'Colors', COLORS, COLOR_LABELS, ' colors') + seg('skin', 'Layout', SKINS, SKIN_LABELS) +
    seg('celebrate', 'Celebrations', CELEBRATIONS, CELEBRATION_LABELS) +
    `<div class="sheet-actions"><button type="button" class="btn big primary" data-act="done">Done</button></div></form>`,
    { dismissOnOutsideTap: true },
  )
  const pick = (b, kind) => {
    current = { ...current, [kind]: b.dataset[kind] }
    for (const other of dlg.querySelectorAll(`.ap-btn[data-${kind}]`)) {
      other.setAttribute('aria-pressed', String(other === b))
    }
    onChange?.(current)
  }
  dlg.addEventListener('click', async (e) => {
    const b = e.target.closest('.ap-btn')
    if (b) {
      const kind = ['color', 'skin', 'celebrate'].find((k) => b.dataset[k] !== undefined)
      const id = b.dataset[kind]
      const lock = lockOf(kind, id)
      if (lock) {
        const labels = kind === 'color' ? COLOR_LABELS : CELEBRATION_LABELS
        if (!(await onUnlock?.({ kind, id, ref: lock.ref, price: lock.price, label: labels[id] }))) return
        owned.add(lock.ref)
        b.classList.remove('locked')
        b.querySelector('.ap-lock')?.remove()
      }
      pick(b, kind)
      return
    }
    if (e.target.closest('[data-act="done"]')) close()
  })
  return { close }
}

// Asks "This day only" / "This day and later"; calls onPick('day' | 'later').
function scopeDialog(message, onPick) {
  const { dlg, close } = openDialog(
    `<form method="dialog" class="sheet-form"><p class="sheet-msg">${escapeHtml(message)}</p>` +
    `<div class="sheet-actions stack"><button type="button" class="btn big" data-scope="day">This day only</button>` +
    `<button type="button" class="btn big" data-scope="later">This day and later</button>` +
    `<button type="button" class="btn big" data-act="cancel">Cancel</button></div></form>`,
  )
  dlg.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b) return
    if (b.dataset.scope) { close(); onPick(b.dataset.scope) }
    else if (b.dataset.act === 'cancel') close()
  })
}

// Two dropdowns: hours (0-12, more if needed) and minutes (0/15/30/45).
function durationFields(hours) {
  const total = Math.round(hours * 60)
  const h = Math.floor(total / 60), m = total % 60
  const maxH = Math.max(12, h)
  const hOpts = Array.from({ length: maxH + 1 }, (_, i) => `<option value="${i}"${i === h ? ' selected' : ''}>${i} h</option>`).join('')
  const mOpts = [0, 15, 30, 45].map((v) => `<option value="${v}"${v === m ? ' selected' : ''}>${v} min</option>`).join('')
  return `<div class="dur"><span class="dur-label">Time needed</span><div class="pair">` +
    `<select name="h" aria-label="Hours">${hOpts}</select><select name="m" aria-label="Minutes">${mOpts}</select></div></div>`
}

// Repeat dropdown and the day toggles for "Chosen days" (shared by the to-do and event forms).
const REPEAT_OPTIONS = [['none', 'Does not repeat'], ['daily', 'Every day'], ['weekdays', 'Weekdays'], ['days', 'Chosen days']]
function repeatHtml(repeat, withNone) {
  const toggles = DOW.map((d, i) =>
    `<button type="button" class="dow-toggle" data-dow="${i}" aria-pressed="${repeat.days?.includes(i) ? 'true' : 'false'}">${d}</button>`).join('')
  return `<label>Repeat<select name="repeat">` +
    REPEAT_OPTIONS.filter(([v]) => withNone || v !== 'none')
      .map(([v, l]) => `<option value="${v}"${repeat.kind === v ? ' selected' : ''}>${l}</option>`).join('') +
    `</select></label>` +
    `<div class="dow-row"${repeat.kind === 'days' ? '' : ' hidden'}>${toggles}</div>` +
    `<div class="err" data-error="days"></div>`
}
function wireRepeat(form) {
  const row = form.querySelector('.dow-row')
  form.elements.repeat.addEventListener('change', () => { row.hidden = form.elements.repeat.value !== 'days' })
  row.addEventListener('click', (e) => {
    const b = e.target.closest('.dow-toggle')
    if (b) b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true')
  })
  // -> { kind, days }
  return () => {
    const kind = form.elements.repeat.value
    const days = kind === 'days'
      ? [...row.querySelectorAll('.dow-toggle')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => Number(b.dataset.dow))
      : []
    return { kind, days }
  }
}

// The to-do form. Four uses:
// - a new to-do (todo and routine left out): it can be set to repeat, which makes a routine
//   starting on its planned day; fields then carry repeat and auto instead of due;
// - an existing to-do;
// - a routine's day (todo has routineId, routine given): it asks "This day only" (the default:
//   name, time, planned day, done) or "This day and later" (name, time, repeat, auto-schedule);
// - a routine from the Schedule tab (routine given, schedule true): edits apply from today on.
// onSave(fields, scope) and onDelete(scope); scope is 'day' or 'later' for a routine.
export function openTodoForm({ todo, routine, defaultDay, schedule = false, onSave, onDelete }) {
  const isNew = !todo && !routine
  const instance = !!todo?.routineId && !!routine
  const planned = todo?.planned ?? defaultDay
  const due = todo?.due ?? planned
  const repeat = routine?.repeat ?? { kind: 'none', days: [] }
  const auto = routine?.auto ?? true
  const title = isNew ? 'New to-do' : routine ? 'Edit repeating to-do' : 'Edit to-do'
  const scopeHtml = instance
    ? `<div class="scope" role="radiogroup" aria-label="Change">` +
      `<label class="check"><input type="radio" name="scope" value="day" checked> This day only</label>` +
      `<label class="check"><input type="radio" name="scope" value="later"> This day and later</label></div>`
    : ''
  const { dlg, close } = openDialog(
    `<form class="sheet-form" novalidate><h2>${title}</h2>` + scopeHtml +
    (schedule ? `<p class="sched-note">Changes apply from today on.</p>` : '') +
    `<label>Name<input name="name" type="text" value="${escapeHtml(todo?.name ?? routine?.name ?? '')}" autocomplete="off"></label>` +
    `<div class="err" data-error="name"></div>` +
    durationFields(todo?.hours ?? routine?.hours ?? 1) +
    `<div class="err" data-error="hours"></div>` +
    (isNew || routine ? `<div class="rep-fields">${repeatHtml(repeat, isNew)}` +
      `<label class="check auto-row"><input name="auto" type="checkbox"${auto ? ' checked' : ''}> Auto-schedule into Focus time</label></div>` : '') +
    `<label class="due-row">Due<input name="due" type="date" value="${escapeHtml(due)}"></label>` +
    `<label class="planned-row"><span class="planned-label">Planned day</span><input name="planned" type="date" value="${escapeHtml(planned)}"></label>` +
    (todo ? `<label class="check done-row"><input name="done" type="checkbox"${todo.done ? ' checked' : ''}> Done</label>` : '') +
    `<div class="sheet-actions">` +
    ((todo || schedule) && onDelete ? `<button type="button" class="btn big danger" data-act="delete">Delete</button>` : '') +
    `<button type="button" class="btn big" data-act="cancel">Cancel</button>` +
    `<button type="submit" class="btn big primary">Save</button></div></form>`,
  )
  const form = dlg.querySelector('form')
  const field = (n) => form.elements[n]
  const shown = (sel, on) => { const el = form.querySelector(sel); if (el) el.hidden = !on }
  const readRepeat = isNew || routine ? wireRepeat(form) : () => ({ kind: 'none', days: [] })
  const scope = () => (instance ? form.querySelector('[name=scope]:checked').value : schedule ? 'later' : undefined)
  // Which rows show: the routine's rule for "later" and the Schedule tab, the day's fields otherwise.
  const layout = () => {
    const series = schedule || scope() === 'later'
    const repeating = readRepeat().kind !== 'none'
    shown('.rep-fields', isNew || series)
    shown('.auto-row', repeating)
    shown('.due-row', !routine && !repeating)
    shown('.planned-row', !schedule && !series)
    shown('.done-row', !series)
    form.querySelector('.planned-label').textContent = isNew && repeating ? 'Starts' : 'Planned day'
  }
  layout()
  form.addEventListener('change', (e) => { if (['scope', 'repeat'].includes(e.target.name)) layout() })
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    clearErrors(dlg)
    const name = field('name').value.trim()
    const hours = Number(field('h').value) + Number(field('m').value) / 60
    const rep = readRepeat()
    const series = schedule || scope() === 'later'
    let ok = true
    if (!name) { setError(dlg, 'name', 'Give it a name'); ok = false }
    if (!(hours >= 0.25)) { setError(dlg, 'hours', 'Pick at least 15 minutes'); ok = false }
    if ((isNew || series) && rep.kind === 'days' && rep.days.length === 0) { setError(dlg, 'days', 'Pick at least one day'); ok = false }
    if (!ok) return
    const plannedDay = field('planned').value || defaultDay
    let fields
    if (routine && series) fields = { name, hours, repeat: rep, auto: field('auto').checked }
    else if (routine) fields = { name, hours, planned: plannedDay, done: field('done').checked }
    else if (rep.kind !== 'none') fields = { name, hours, planned: plannedDay, repeat: rep, auto: field('auto').checked }
    else {
      fields = { name, hours, due: field('due').value || plannedDay, planned: plannedDay }
      if (todo) fields.done = field('done').checked
    }
    close()
    if (instance || schedule) onSave(fields, scope())
    else onSave(fields)
  })
  dlg.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-act]')
    if (!b) return
    if (b.dataset.act === 'cancel') close()
    else if (b.dataset.act === 'delete') {
      if (schedule) {
        if (await confirmDialog(`Remove ${routine.name} from your schedule from today on?`, 'Remove')) { close(); onDelete('later') }
      } else if (instance) {
        close()
        scopeDialog('Delete this day only, or this day and all later days?', (picked) => onDelete(picked))
      } else if (await confirmDialog('Delete this to-do?', 'Delete')) { close(); onDelete() }
    }
  })
}

// A new Focus time block: time reserved for working on to-dos, 6-8 PM on weekdays (all editable).
export const FOCUS_PRESET = Object.freeze({
  kind: 'focus', title: FOCUS_TITLE, start: 1080, end: 1200, repeat: Object.freeze({ kind: 'weekdays', days: [] }),
})
const formTitle = (editing, kind) =>
  `${editing ? 'Edit' : 'New'} ${kind === 'focus' ? FOCUS_TITLE : 'event'}`

// For a repeating event the form asks for the scope: 'day' (this day only, the default) or
// 'later' (this day and later). Repeat and Until apply to the series, so 'day' hides them.
// The Event | Focus time choice is also the series', so 'day' hides it too.
// preset gives a new event's starting values (FOCUS_PRESET for "+ Focus time").
// schedule (the Schedule tab): edits apply from today on, so there is no scope to ask; the
// series fields and the choice are always shown, a repeat is required, and saving or deleting
// passes 'later' for an existing series.
export function openEventForm({ event, occurrenceDate, defaultDay, preset, schedule = false, onSave, onDelete }) {
  // A repeating event opened from a day asks which days the change is for.
  const repeating = !schedule && !!event && event.repeat.kind !== 'none'
  const init = event ?? preset ?? null
  const repeat = init?.repeat ?? { kind: 'none', days: [] }
  let kind = init?.kind === 'focus' ? 'focus' : 'event'
  const day = occurrenceDate ?? defaultDay
  // An old block titled "To-do time" shows as Focus time; saved unchanged it keeps its stored
  // title, so no day change is made just for the new name.
  const shownTitle = init ? displayTitle({ kind, title: init.title ?? '' }) : ''
  const noteHtml = schedule && event ? `<p class="sched-note">Changes apply from today on.</p>` : ''
  const scopeHtml = repeating
    ? `<div class="scope" role="radiogroup" aria-label="Change">` +
      `<label class="check"><input type="radio" name="scope" value="day" checked> This day only</label>` +
      `<label class="check"><input type="radio" name="scope" value="later"> This day and later</label></div>`
    : ''
  const kindBtn = (k, label) =>
    `<button type="button" class="kind-btn" data-kind="${k}" aria-pressed="${kind === k}">${label}</button>`
  const { dlg, close } = openDialog(
    `<form class="sheet-form" novalidate><h2>${formTitle(!!event, kind)}</h2>` +
    `<div class="kind-seg" role="group" aria-label="Kind"${repeating ? ' hidden' : ''}>` +
    kindBtn('event', 'Event') + kindBtn('focus', FOCUS_TITLE) + `</div>` +
    scopeHtml + noteHtml +
    `<label>Title<input name="title" type="text" value="${escapeHtml(shownTitle)}" autocomplete="off"` +
    `${kind === 'focus' ? ` placeholder="${FOCUS_TITLE}"` : ''}></label>` +
    `<div class="err" data-error="title"></div>` +
    `<div class="pair"><label>Start<input name="start" type="time" step="900" value="${toHhmm(init?.start ?? 540)}"></label>` +
    `<label>End<input name="end" type="time" step="900" value="${toHhmm(init?.end ?? 600)}"></label></div>` +
    `<div class="err" data-error="end"></div>` +
    `<div class="series"${repeating ? ' hidden' : ''}>` +
    repeatHtml(repeat, !schedule) +
    `<label>Until (optional)<input name="until" type="date" value="${escapeHtml(event?.until ?? '')}"></label>` +
    `<div class="err" data-error="until"></div></div>` +
    `<div class="sheet-actions">` +
    (event ? `<button type="button" class="btn big danger" data-act="delete">Delete</button>` : '') +
    `<button type="button" class="btn big" data-act="cancel">Cancel</button>` +
    `<button type="submit" class="btn big primary">Save</button></div></form>`,
  )
  const kindSeg = dlg.querySelector('.kind-seg')
  kindSeg.addEventListener('click', (e) => {
    const b = e.target.closest('.kind-btn')
    if (!b) return
    kind = b.dataset.kind
    for (const other of kindSeg.querySelectorAll('.kind-btn')) other.setAttribute('aria-pressed', String(other === b))
    dlg.querySelector('h2').textContent = formTitle(!!event, kind)
    dlg.querySelector('[name=title]').placeholder = kind === 'focus' ? FOCUS_TITLE : ''
    clearErrors(dlg)
  })
  const form = dlg.querySelector('form')
  const readRepeat = wireRepeat(form)
  const series = dlg.querySelector('.series')
  const scope = () => {
    if (schedule) return event ? 'later' : undefined
    return repeating ? form.querySelector('[name=scope]:checked').value : undefined
  }
  form.addEventListener('change', (e) => {
    if (e.target.name === 'scope') series.hidden = kindSeg.hidden = scope() === 'day'
  })
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    clearErrors(dlg)
    const typed = form.elements.title.value.trim()
    const title = event && typed === shownTitle && kind === 'focus' && event.kind === 'focus'
      ? event.title : typed || (kind === 'focus' ? FOCUS_TITLE : '')
    const start = toMinutes(form.elements.start.value || '00:00')
    const end = toMinutes(form.elements.end.value || '00:00')
    const eventKind = kind
    const { kind: repeatKind, days } = readRepeat()
    const until = form.elements.until.value || null
    const seriesShown = !series.hidden
    let ok = true
    if (!title) { setError(dlg, 'title', 'Give it a title'); ok = false }
    if (!(end > start)) { setError(dlg, 'end', 'End must be after start'); ok = false }
    if (seriesShown && repeatKind === 'days' && days.length === 0) { setError(dlg, 'days', 'Pick at least one day'); ok = false }
    if (seriesShown && until && until < day) { setError(dlg, 'until', 'Until must be on or after the start day'); ok = false }
    if (!ok) return
    const fields = { kind: eventKind, title, start, end, repeat: { kind: repeatKind, days }, until }
    close()
    onSave(fields, scope())
  })
  dlg.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-act]')
    if (!b) return
    if (b.dataset.act === 'cancel') close()
    else if (b.dataset.act === 'delete') {
      if (schedule) {
        const name = displayTitle({ kind, title: event.title })
        if (await confirmDialog(`Remove ${name} from your schedule from today on?`, 'Remove')) {
          close()
          onDelete('later')
        }
      } else if (repeating) {
        close()
        scopeDialog('Delete this day only, or this day and all later days?', (picked) => onDelete(picked))
      } else if (await confirmDialog(kind === 'focus' ? 'Delete this Focus time?' : 'Delete this event?', 'Delete')) {
        close()
        onDelete(undefined)
      }
    }
  })
}
