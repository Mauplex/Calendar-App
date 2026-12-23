import { openLocalDb } from './storage/localDb.js'
import { createStore, emptyDoc, effectivePlanned } from './model/store.js'
import { formValuesFor, saveEventEdit, deleteEventEdit, saveFromToday, deleteFromToday } from './model/eventEdits.js'
import { nextOccurrence } from './model/recurrence.js'
import { saveRoutineInstanceEdit, deleteRoutineInstance, saveRoutineFromToday, deleteRoutineFromToday } from './model/routineEdits.js'
import { openTodoForm, openEventForm, openStatusMenu, openAppearanceSheet, confirmDialog, FOCUS_PRESET } from './ui/forms.js'
import {
  loadAppearance, saveAppearance, applyAppearance, COLORS, COLOR_LABELS, COLOR_DESCS, colorRef, celebrateRef,
} from './ui/appearance.js'
import { CELEBRATIONS, CELEBRATION_LABELS } from './ui/celebrate.js'
import { rankChipHtml, openProgressSheet } from './ui/progressSheet.js'
import { buy, UNLOCK_PRICES } from './model/shop.js'
import { showToast } from './ui/toast.js'
import { openActualTimePrompt } from './ui/actualTime.js'
import { flashXp, celebrate } from './ui/celebrate.js'
import { computeProgress, todoBonuses } from './model/progress.js'
import { routineCardHtml, wireRoutineCards, openRoutinesSheet } from './ui/routineCard.js'
import { routineComplete, routinePartAt, PART_LABELS } from './model/habits.js'
import { todayKey, addDays, parseKey, weekday } from './lib/dates.js'
import { renderLayout, setStatus, layoutModeFrom, PHONE_MEDIA_QUERIES } from './ui/layout.js'
import { defaultNewItemDay } from './ui/defaults.js'
import { createSyncEngine, STATUS_LABELS, SHORT_STATUS_LABELS } from './sync/syncEngine.js'
import { handleRedirect, startSignIn } from './sync/dropboxAuth.js'
import { renderMonthPc } from './ui/monthPc.js'
import { renderMonthPhone } from './ui/monthPhone.js'
import { renderDayView } from './ui/dayView.js'
import { renderTodoList } from './ui/todoList.js'
import { renderSchedule } from './ui/scheduleView.js'
import { isDragging, afterDrag } from './ui/drag.js'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/space-grotesk/500.css'
import '@fontsource/space-grotesk/600.css'
import './styles/theme.css'
import './styles/print.css'
import './styles/phone.css'
import './styles/game.css'
import { printMonth } from './print/printMonth.js'
import { registerSW } from 'virtual:pwa-register'
import { createUpdateApplier } from './appUpdate.js'

const SAVE_DEBOUNCE_MS = 300
const DAY_CHECK_MS = 60_000

let store = null
let shownDay = null

const MONTH_TITLES = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December']

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// 'phone' on narrow screens and phones in landscape (re-rendered when that changes).
const mediaQuery = typeof matchMedia === 'function' ? (q) => matchMedia(q) : undefined
const layoutMode = () => layoutModeFrom(mediaQuery)

// The phone month keeps its scroll position across re-renders, except after changing month.
let resetMonthScroll = false

// Sync/save status shown in the toolbar. saveFailed (local IndexedDB write failed) wins.
let syncStatus = ''
let saveFailed = false
let onConnect = () => {}
let onSyncNow = () => {}
let onDisconnect = () => {}
const shownStatus = () => (saveFailed ? 'save-error' : syncStatus)
const statusLabel = () => STATUS_LABELS[shownStatus()] ?? ''
const statusShort = () => SHORT_STATUS_LABELS[shownStatus()] ?? ''
// Not connected: sign in. Connected (synced, offline, error): a menu with Sync now and Disconnect.
const statusClick = () => {
  const s = shownStatus()
  if (['not-connected', 'reconnect'].includes(s)) return () => onConnect()
  if (['synced', 'offline', 'error'].includes(s)) {
    return () => openStatusMenu({ onSyncNow: () => onSyncNow(), onDisconnect: () => onDisconnect() })
  }
  return undefined
}
function refreshStatus() {
  const root = document.getElementById('root')
  if (root) setStatus(root, statusLabel(), statusClick(), statusShort())
}

// Color scheme and skin, saved per device. index.html applies the saved value before this
// script loads; boot applies it again in case that inline script could not run.
const appStorage = (() => { try { return window.localStorage } catch { return null } })()
let appearance = loadAppearance(appStorage)
const setAppearance = (a) => { appearance = applyAppearance(document, saveAppearance(appStorage, a)) }
function openAppearance() {
  openAppearanceSheet({
    appearance,
    unlocked: progressNow().unlocked,
    onChange: setAppearance,
    // A locked look: buy it first (refused, with a note, when the balance is short).
    onUnlock: async ({ ref, price, label }) => {
      const short = price - progressNow().balance
      if (short > 0) { showToast(`${label} needs ${short.toLocaleString('en-US')} more CP`); return false }
      if (!(await confirmDialog(`Unlock ${label} for ${price.toLocaleString('en-US')} CP?`, 'Unlock', 'primary'))) return false
      const entry = buy(store, todayKey(), { kind: 'unlock', cost: price, ref, label })
      if (entry) celebrate(appearance.celebrate)
      return !!entry
    },
  })
}

// Looks offered in the Progress sheet's shop (free ones can be switched to there too).
const SWATCHES = { confetti: '🎉', sparks: '✨', fireworks: '🎆' }
const CELEBRATE_DESCS = { confetti: 'A burst of confetti', sparks: 'A ring of bright sparks', fireworks: 'Three fireworks shells' }
const looks = () => ({
  colors: COLORS.map((id) => ({
    kind: 'color', id, ref: colorRef(id), label: COLOR_LABELS[id], desc: COLOR_DESCS[id], price: UNLOCK_PRICES[colorRef(id)],
    preview: `<span class="pg-sw" style="--sw:var(--sw-${id})" aria-hidden="true"></span>`,
  })),
  celebrations: CELEBRATIONS.map((id) => ({
    kind: 'celebrate', id, ref: celebrateRef(id), label: CELEBRATION_LABELS[id], desc: CELEBRATE_DESCS[id],
    price: UNLOCK_PRICES[celebrateRef(id)], preview: `<span class="pg-sw emoji" aria-hidden="true">${SWATCHES[id]}</span>`,
  })),
  current: appearance,
})
const BOUGHT = {
  reward: (e) => `Enjoy ${e.label}!`,
  freeze: () => 'Streak protected',
  pass: (e) => `Due date moved: ${e.label}`,
  boost: (e) => `Double XP set: ${e.label}`,
  unlock: (e) => `${e.label} unlocked`,
}
function openProgress() {
  openProgressSheet({
    store,
    today: todayKey(),
    nowMinutes: nowMinutes(),
    looks,
    onUse: (kind, id) => setAppearance({ ...appearance, [kind]: id }),
    onBought: (entry, { kind, id }) => {
      if (kind) setAppearance({ ...appearance, [kind]: id })
      celebrate(appearance.celebrate)
      showToast(BOUGHT[entry.kind](entry))
    },
  })
}

// App state. view is 'month', 'day', 'todos' or 'schedule'; dayKey is the day shown in the day
// view; schedDay is the weekday the phone Schedule shows (null: today's).
const state = { view: 'month', year: 0, month0: 0, selectedDay: null, dayKey: null, schedDay: null }

// selectedDay is the day highlighted in the phone month (defaults to today).
const defaultDay = () => defaultNewItemDay({ ...state, mode: layoutMode(), today: todayKey() })

// A new to-do set to repeat becomes a routine starting on its planned day.
function addTodoFlow() {
  openTodoForm({
    defaultDay: defaultDay(),
    onSave: ({ repeat, auto, planned, ...fields }) => {
      if (repeat) store.addRoutine({ ...fields, repeat, auto, from: planned })
      else store.addTodo({ ...fields, planned })
    },
  })
}

const TODO_GONE = 'This to-do was deleted on another device.'
const EVENT_GONE = 'This event was deleted on another device.'
const ROUTINE_GONE = 'This repeating to-do was deleted on another device.'
const todoIsLive = (id) => !!store.getTodo(id)

// A routine's day: this day only, or this day and later.
function editRoutineDayFlow(todo) {
  const routine = store.routineFor(todo.routineId)
  if (!routine) return
  openTodoForm({
    todo,
    routine,
    defaultDay: todo.date,
    onSave: (fields, scope) => {
      if (!saveRoutineInstanceEdit(store, todo, fields, scope, todayKey(), Date.now())) showToast(ROUTINE_GONE)
    },
    onDelete: (scope) => {
      if (!deleteRoutineInstance(store, todo, scope, Date.now())) showToast(ROUTINE_GONE)
    },
  })
}

function editTodoFlow(id) {
  if (!todoIsLive(id)) return
  const todo = store.getTodo(id)
  if (todo.routineId) { editRoutineDayFlow(todo); return }
  const today = todayKey()
  openTodoForm({
    todo: { ...todo, planned: effectivePlanned(todo, today) },
    defaultDay: defaultDay(),
    // A sync may have deleted it while the form was open (the form is already closed here).
    onSave: (fields) => {
      if (todoIsLive(id)) store.updateTodo(id, fields, todayKey())
      else showToast(TODO_GONE)
    },
    onDelete: () => store.deleteTodo(id),
  })
}

// preset: FOCUS_PRESET for "+ Focus time" (the form can still switch to Event).
function addEventFlow(preset) {
  const day = defaultDay()
  openEventForm({
    defaultDay: day,
    preset,
    onSave: (fields, scope) => saveEventEdit(store, null, fields, scope, day, Date.now()),
    onDelete: () => {},
  })
}

const addFocusFlow = () => addEventFlow(FOCUS_PRESET)

// Edit an existing event occurrence (opened from the day view). The form starts from that
// day's values, so a day that already has its own changes keeps them.
function editEventFlow(event, occurrenceDate) {
  openEventForm({
    event: formValuesFor(store.getDoc(), event, occurrenceDate),
    occurrenceDate,
    defaultDay: occurrenceDate,
    onSave: (fields, scope) => {
      if (!saveEventEdit(store, event, fields, scope, occurrenceDate, Date.now())) showToast(EVENT_GONE)
    },
    onDelete: (scope) => {
      if (!deleteEventEdit(store, event, scope, occurrenceDate, Date.now())) showToast(EVENT_GONE)
    },
  })
}

// Schedule tab: a repeating series, edited from today on.
const SCHEDULE_PRESET = Object.freeze({
  kind: 'event', title: '', start: 540, end: 1020, repeat: Object.freeze({ kind: 'weekdays', days: [] }),
})
const seriesIsLive = (id) => !!store.getDoc().events[id] && !store.getDoc().events[id].deleted

function addScheduleFlow() {
  const today = todayKey()
  openEventForm({
    defaultDay: today,
    preset: SCHEDULE_PRESET,
    schedule: true,
    onSave: (fields) => saveEventEdit(store, null, fields, undefined, todayKey(), Date.now()),
    onDelete: () => {},
  })
}

function editScheduleFlow(id) {
  if (!seriesIsLive(id)) return
  const series = store.getDoc().events[id]
  const today = todayKey()
  const day = nextOccurrence(series, today) ?? today
  openEventForm({
    event: series,
    occurrenceDate: day,
    defaultDay: day,
    schedule: true,
    onSave: (fields) => {
      if (!saveFromToday(store, series, fields, todayKey(), Date.now())) showToast(EVENT_GONE)
    },
    onDelete: () => {
      if (!deleteFromToday(store, series, todayKey(), Date.now())) showToast(EVENT_GONE)
    },
  })
}

// Schedule tab: a routine, edited from today on.
function editRoutineFlow(id) {
  const routine = store.routineFor(id)
  if (!routine) return
  openTodoForm({
    routine,
    defaultDay: todayKey(),
    schedule: true,
    onSave: (fields) => {
      if (!saveRoutineFromToday(store, routine, fields, todayKey(), Date.now())) showToast(ROUTINE_GONE)
    },
    onDelete: () => {
      if (!deleteRoutineFromToday(store, routine, todayKey(), Date.now())) showToast(ROUTINE_GONE)
    },
  })
}

function renderSchedulePage(today) {
  const root = document.getElementById('root')
  const mode = layoutMode()
  const prev = root.querySelector('.sch')
  const scrollTop = prev?.querySelector('.sch-wrap')?.scrollTop
  const pageScroll = prev ? root.querySelector('.content').scrollTop : 0
  const content = renderLayout(root, {
    mode,
    title: 'Schedule',
    ...viewOptions(),
    onAddSchedule: addScheduleFlow,
    status: statusLabel(),
    statusShort: statusShort(),
    onStatusClick: statusClick(),
  })
  renderSchedule(content, {
    store,
    today,
    mode,
    weekday: state.schedDay ?? weekday(today),
    ...(scrollTop === undefined ? {} : { scrollTop }),
    onEdit: editScheduleFlow,
    onEditRoutine: editRoutineFlow,
    onRetime: (id, changes) => {
      const series = store.getDoc().events[id]
      if (!series || !saveFromToday(store, series, changes, todayKey(), Date.now())) showToast(EVENT_GONE)
    },
    onAdd: addScheduleFlow,
    onSelectDay: (w) => { state.schedDay = w; render() },
  })
  content.scrollTop = pageScroll
}

function showMonth(year, month0) {
  const d = new Date(year, month0, 1)
  state.year = d.getFullYear()
  state.month0 = d.getMonth()
  resetMonthScroll = true
  // On the phone, keep the selected day inside the month shown: today, else the 1st.
  const prefix = `${state.year}-${String(state.month0 + 1).padStart(2, '0')}`
  if (layoutMode() === 'phone' && !state.selectedDay?.startsWith(prefix)) {
    const today = todayKey()
    state.selectedDay = today.startsWith(prefix) ? today : `${prefix}-01`
  }
  render()
}

function dayTitle(key) {
  const d = parseKey(key)
  return `${DAY_NAMES[d.getDay()]}, ${MON[d.getMonth()]} ${d.getDate()}`
}

function openDay(key) {
  state.view = 'day'
  state.dayKey = key
  state.selectedDay = key
  render()
}

function showMonthOf(key) {
  state.view = 'month'
  state.selectedDay = key
  showMonth(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1)
}

// Calendar | To-dos | Schedule switch in the header.
// From the day view, Calendar goes back to that day's month.
function setView(view) {
  if (view === state.view) return
  if (view === 'month' && state.view === 'day') { showMonthOf(state.dayKey); return }
  state.view = view
  if (view === 'schedule') state.schedDay = null
  resetMonthScroll = true
  render()
}
// Routines: in the PC toolbar everywhere; on the phone in the To-dos tab's header.
const viewOptions = () => ({
  view: state.view, onView: setView, onAppearance: openAppearance,
  rankHtml: rankChipHtml(progressNow()), onProgress: openProgress,
  onRoutines: layoutMode() === 'pc' || state.view === 'todos' ? () => openRoutines() : undefined,
})

// Progress (XP, rank, points) is derived from the doc: worked out once per doc and day.
let progressCache = { doc: null, day: null, value: null }
function progressNow() {
  const doc = store.getDoc()
  const day = todayKey()
  if (progressCache.doc !== doc || progressCache.day !== day) {
    progressCache = { doc, day, value: computeProgress(doc, day) }
  }
  return progressCache.value
}

// Where the last tap was, so "+XP" rises from the checkbox that was tapped.
let lastPointer
document.addEventListener('pointerdown', (e) => { lastPointer = { x: e.clientX, y: e.clientY } }, true)

const plusXp = (n) => `+${n.toLocaleString()} XP`

// Morning / Night routines. Finishing a whole routine celebrates and shows the XP.
const nowMinutes = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() }
function toggleHabit(habitId, done) {
  const habit = store.getDoc().habits?.[habitId]
  if (!habit || habit.deleted) return
  const today = todayKey()
  const at = lastPointer
  const was = routineComplete(store.getDoc(), habit.part, today)
  const before = progressNow().xp
  store.setHabitCheck(habitId, today, done)
  if (!was && routineComplete(store.getDoc(), habit.part, today)) {
    celebrate(appearance.celebrate, at)
    flashXp(plusXp(Math.max(0, progressNow().xp - before)), { ...at, sub: `${PART_LABELS[habit.part]} routine done` })
  }
}
function openRoutines(part, edit = false) {
  openRoutinesSheet({
    store, today: todayKey(), part: part ?? routinePartAt(nowMinutes()) ?? 'morning', edit, onToggleHabit: toggleHabit,
  })
}
// The card for this time of day: Morning before noon, Night from 6 PM. With no habits at all
// a small "Set up" card shows instead (in the To-dos tab).
function routineCardFor(today, { compact = false, setup = true } = {}) {
  const part = routinePartAt(nowMinutes())
  if (!part) return ''
  const doc = store.getDoc()
  const any = Object.values(doc.habits || {}).some((h) => !h.deleted)
  const ofPart = Object.values(doc.habits || {}).some((h) => !h.deleted && h.part === part)
  if (!ofPart && (any || !setup)) return ''
  return routineCardHtml(doc, part, today, { compact })
}
const routineCallbacks = { onToggleHabit: toggleHabit, onOpenRoutines: (part, edit) => openRoutines(part, edit) }

// Checking off asks how long it took (one tap); unchecking never asks.
const toggleDone = (id) => {
  const todo = store.getTodo(id)
  if (!todo) return
  if (todo.done) { store.updateTodo(id, { done: false }, todayKey()); return }
  const at = lastPointer
  openActualTimePrompt({
    todo,
    onPick: (actualMinutes) => {
      if (!todoIsLive(id)) { showToast(TODO_GONE); return }
      const before = progressNow().xp
      store.updateTodo(id, { done: true, actualMinutes }, todayKey())
      const gained = progressNow().xp - before
      if (gained > 0) flashXp(plusXp(gained), { ...at, sub: todoBonuses(store.getTodo(id)).join(' · ') })
    },
    // The checkbox already shows a tick: draw it again from the store.
    onCancel: () => render(),
  })
}

function renderDay(today) {
  const root = document.getElementById('root')
  const mode = layoutMode()
  const scrollTop = root.querySelector('.tlwrap')?.scrollTop
  const day = state.dayKey
  const content = renderLayout(root, {
    mode,
    title: dayTitle(day),
    ...viewOptions(),
    onBack: () => showMonthOf(day),
    onPrev: () => openDay(addDays(day, -1)),
    onNext: () => openDay(addDays(day, 1)),
    onToday: () => openDay(today),
    onAddTodo: addTodoFlow,
    onAddEvent: () => addEventFlow(),
    onAddFocus: addFocusFlow,
    status: statusLabel(),
    statusShort: statusShort(),
    onStatusClick: statusClick(),
  })
  renderDayView(content, {
    store,
    dayKey: day,
    today,
    mode,
    ...(scrollTop === undefined ? {} : { scrollTop }),
    onEditTodo: editTodoFlow,
    onEditEvent: (eventId, date) => {
      const event = store.getDoc().events[eventId]
      if (event && !event.deleted) editEventFlow(event, date)
    },
    onToggleDone: toggleDone,
    onAddFocus: addFocusFlow,
    routineHtml: day === today ? routineCardFor(today, { compact: mode === 'phone', setup: false }) : '',
  })
  wireRoutineCards(content, routineCallbacks)
}

// To-dos tab. Keeps its scroll position across re-renders (store changes, syncs).
function renderTodos(today) {
  const root = document.getElementById('root')
  const mode = layoutMode()
  const prevScroll = root.querySelector('.todo-list') ? root.querySelector('.content').scrollTop : 0
  const content = renderLayout(root, {
    mode,
    title: 'To-dos',
    ...viewOptions(),
    onAddTodo: addTodoFlow,
    onAddEvent: () => addEventFlow(),
    onAddFocus: addFocusFlow,
    status: statusLabel(),
    statusShort: statusShort(),
    onStatusClick: statusClick(),
  })
  renderTodoList(content, {
    store,
    today,
    mode,
    onEditTodo: editTodoFlow,
    onToggleDone: toggleDone,
    onOpenDay: openDay,
    onAddTodo: addTodoFlow,
    top: routineCardFor(today),
  })
  wireRoutineCards(content, routineCallbacks)
  content.scrollTop = prevScroll
}

// Rank up: a toast and a celebration when the level goes up (not on the first render).
let shownLevel = null
function checkRankUp() {
  const p = progressNow()
  if (shownLevel !== null && p.level > shownLevel) {
    showToast(`Rank up! ${p.rank.label}`)
    celebrate(appearance.celebrate)
  }
  shownLevel = p.level
}

// A store change or sync during a drag would replace the dragged element: wait for the drag to end.
let renderDeferred = false
function render() {
  renderView()
  if (store) checkRankUp()
}
function renderView() {
  if (isDragging()) {
    if (!renderDeferred) {
      renderDeferred = true
      afterDrag(() => { renderDeferred = false; render() })
    }
    return
  }
  const today = todayKey()
  shownDay = today
  shownPart = routinePartAt(nowMinutes())
  if (state.view === 'day') {
    renderDay(today)
    return
  }
  if (state.view === 'todos') {
    renderTodos(today)
    return
  }
  if (state.view === 'schedule') {
    renderSchedulePage(today)
    return
  }
  const mode = layoutMode()
  const phone = mode === 'phone'
  const root = document.getElementById('root')
  const prevScroll = resetMonthScroll ? 0 : root.querySelector('.month-phone') ? root.querySelector('.content').scrollTop : 0
  resetMonthScroll = false
  const content = renderLayout(root, {
    mode,
    title: `${MONTH_TITLES[state.month0]} ${state.year}`,
    ...viewOptions(),
    onPrev: () => showMonth(state.year, state.month0 - 1),
    onNext: () => showMonth(state.year, state.month0 + 1),
    onToday: () => {
      state.selectedDay = today
      showMonth(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1)
    },
    onAddTodo: addTodoFlow,
    onAddEvent: () => addEventFlow(),
    onAddFocus: addFocusFlow,
    ...(phone ? {} : { onPrint: () => printMonth(store, state.year, state.month0, today) }),
    status: statusLabel(),
    statusShort: statusShort(),
    onStatusClick: statusClick(),
  })
  if (phone) {
    renderMonthPhone(content, {
      store,
      year: state.year,
      month0: state.month0,
      today,
      selectedDay: state.selectedDay,
      onSelect: (key) => { state.selectedDay = key; render() },
      onOpenDay: openDay,
      onEditTodo: editTodoFlow,
      onToggleDone: toggleDone,
      onSwipe: (n) => showMonth(state.year, state.month0 + n),
    })
    content.scrollTop = prevScroll
    return
  }
  renderMonthPc(content, {
    store,
    year: state.year,
    month0: state.month0,
    today,
    onOpenDay: openDay,
    onEditTodo: editTodoFlow,
    onMoveTodo: (id, dayKey) => store.updateTodo(id, { planned: dayKey, start: null }, todayKey()),
    onToggleDone: toggleDone,
  })
}

// A new day, or the routine card's part of the day changing (noon, 6 PM), re-renders.
let shownPart = null
function checkDayChange() {
  const part = routinePartAt(nowMinutes())
  if (todayKey() !== shownDay || part !== shownPart) render()
}

async function boot() {
  appearance = applyAppearance(document, appearance)
  const db = await openLocalDb()
  // Finish a Dropbox sign-in redirect before the sync engine looks for a token.
  try { await handleRedirect(db) } catch (err) { console.error('Dropbox sign-in failed', err) }
  store = createStore((await db.loadDoc()) ?? emptyDoc())

  let timer = null
  let lastSave = Promise.resolve(true)
  // Resolves to whether the save worked.
  const save = () => {
    clearTimeout(timer)
    timer = null
    lastSave = db.saveDoc(store.getDoc()).then(
      () => {
        if (saveFailed) { saveFailed = false; refreshStatus() }
        return true
      },
      (err) => {
        console.error('Saving to local storage failed', err)
        saveFailed = true
        refreshStatus()
        return false
      },
    )
    return lastSave
  }
  store.subscribe(() => {
    clearTimeout(timer)
    timer = setTimeout(save, SAVE_DEBOUNCE_MS)
  })
  // Saves now if a save is waiting; resolves once the latest save is done.
  const flush = () => (timer !== null ? save() : lastSave)
  flushSave = flush
  window.addEventListener('pagehide', flush)
  store.subscribe(render)

  const t0 = todayKey()
  state.year = Number(t0.slice(0, 4))
  state.month0 = Number(t0.slice(5, 7)) - 1
  state.selectedDay = t0
  for (const q of PHONE_MEDIA_QUERIES) mediaQuery?.(q).addEventListener('change', render)
  render()
  setInterval(checkDayChange, DAY_CHECK_MS)

  const engine = createSyncEngine({
    store,
    db,
    onStatus: (s) => { syncStatus = s; refreshStatus() },
  })
  onConnect = async () => {
    try {
      if (await startSignIn(db)) await engine.syncNow()
    } catch (err) {
      console.error('Dropbox sign-in failed', err)
    }
  }
  onSyncNow = () => engine.syncNow()
  onDisconnect = () => engine.disconnect().catch((err) => console.error('Disconnecting Dropbox failed', err))
  engine.start()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush()
    else checkDayChange()
  })
}

// Before boot finishes there is nothing to save.
let flushSave = () => Promise.resolve(true)

// Precache the app shell so it opens offline. A new version is applied by a reload only
// when it can't interrupt anything (see appUpdate.js).
const updates = createUpdateApplier({
  applyUpdate: () => updateSW(true),
  flush: () => flushSave(),
  isDragging,
})
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh: () => updates.onNeedRefresh(),
  // Look for a new version whenever the app comes back to the front, not only at launch.
  onRegisteredSW(_url, reg) {
    if (!reg) return
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {})
    })
  },
})
// When another open window switches to the new version, follow it so no window keeps
// showing the old one.
if ('serviceWorker' in navigator) {
  let hadController = !!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) { hadController = true; return }
    updates.onNeedRefresh(() => { location.reload(); return Promise.resolve() })
  })
}

boot().catch((err) => {
  console.error('Boot failed', err)
  document.getElementById('root').textContent = "Couldn't open local storage"
})
