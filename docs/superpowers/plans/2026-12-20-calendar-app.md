# Calendar App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an installable web app (PC and iPhone) for to-dos and repeating events, with dark month and day views, urgency-colored due-date ovals, a printable light month page, offline use, and Dropbox sync. It needs no server.

**Architecture:** A plain-JavaScript single-page app (ES modules, no UI framework), built with Vite. Pure logic modules (dates, urgency, recurrence, store, merge, print fitting) carry the unit tests. UI modules render from store state, and the app re-renders on every store change. Data lives in IndexedDB on each device and syncs through one JSON file in the Dropbox app folder. A service worker caches the app shell for offline use, and GitHub Pages hosts the built files.

**Tech Stack:** Vite 8, Vitest 5 with jsdom, `fake-indexeddb` (tests only), `idb` (IndexedDB wrapper), `vite-plugin-pwa` 2 (manifest and Workbox service worker; supports Vite 8), and `@fontsource/inter` plus `@fontsource/space-grotesk` (bundled fonts). Dropbox is called with plain `fetch`, with no SDK.

**Spec:** `docs/superpowers/specs/2026-12-20-calendar-app-design.md`

## Global Constraints

- Costs nothing to run: GitHub Pages hosting and the user's free Dropbox account. No backend.
- Works fully offline. Fonts are bundled, nothing is loaded from Google Fonts, and the app shell is precached.
- Dropbox: "App folder" access type, OAuth 2 with PKCE (`code_challenge_method=S256`) and `token_access_type=offline`. No app secret ever appears in the code. The data file is `/calendar.json`.
- The week starts on Sunday. Times use the 12-hour format ("9 AM", "5:30 PM"). Snapping is 15 minutes. Time estimates are in quarter-hour steps, at least 0.25.
- Urgency is counted in calendar days from today to the due date: past due and not done is solid red with "Overdue"; 0–1 days `#e5484d`; 2–3 days `#f08c2e`; 4–7 days `#e2b714`; 8 or more `#9aa5ad`. A done to-do gets a neutral oval.
- Due-date oval text: `"Mon 21"`, or `"Jan 5"` when the due date is in a different month from the day being viewed.
- Dates are local calendar dates stored as `"YYYY-MM-DD"` strings. Never use `toISOString()` for "today".
- Dark screen theme colors (from the mockup): background `#15181c`, chip `#1f2429`, grid lines `#22272d`, muted text `#9aa4ad`, event block `#2a3340` with border `#3a4656`.
- Phone: respect safe areas (`viewport-fit=cover` plus `env(safe-area-inset-*)`), tap targets of at least 44 pt, form inputs at least 16 px, and no print button.
- Print: light theme, one landscape US Letter page by default, every to-do with its full name. Minimum font size 7 pt before a row grows, and a second page only as a last resort.

## Plan decision on rolling forward (refines the spec)

The spec asks for rolling forward to "give the same result on both devices". The plan meets that by **deriving** the roll at read time instead of writing it as an edit:

- `effectivePlanned(todo, today) = (!todo.done && todo.planned < today) ? today : todo.planned`
- The start time is ignored when rolled.

The stored values only change when the user edits or moves the to-do. At that point the edit stores the effective values. This keeps a device that has been offline for days from overwriting newer edits with mass "roll" writes. What the user sees is identical to the spec.

## Review Focus

1. **A device that was offline for days syncs.** Its stale copy must not overwrite edits made since on the other device, such as a to-do checked off on the phone. The fix is that roll-forward is derived and merging is per item by `updatedAt`. The tests go in Task 3 and Task 11.
2. **The Dropbox file is missing, empty or corrupt JSON.** Local data must never be wiped. Missing means upload the local data. Corrupt means don't upload, and show the "Sync error" status. The test goes in Task 13.
3. **On iPhone, the Dropbox sign-in redirect opens outside the installed app.** Home Screen apps and Safari keep separate storage, so a redirect back can't finish the sign-in. The fix is a "paste the code" flow when running standalone on iOS. The test goes in Task 12.
4. **Date maths across daylight saving time and the year boundary.** For example, `daysBetween("2027-03-13","2027-03-15") === 2` in America/Los_Angeles, and due dates in January viewed from December. The test goes in Task 1.
5. **A crowded day on the printout.** The text shrinks down to 7 pt, then the row grows, and nothing is dropped. The test goes in Task 9.

---

## File Structure

```
index.html                 app shell (viewport-fit=cover, root div, module script)
vite.config.js             Vite + vite-plugin-pwa + Vitest (jsdom), base: './'
package.json
.github/workflows/pages.yml  build and deploy to GitHub Pages
README.md                  setup: Dropbox app registration, GitHub Pages, install on PC/iPhone
src/
  main.js                  boot: load db, start store, render, start sync, day-change timer
  config.js                DROPBOX_APP_KEY, REDIRECT_URI derived from location
  lib/dates.js             date keys, day maths, formatting
  model/urgency.js         urgency(due, today, done)
  model/store.js           state, CRUD, tombstones, subscribe, effectivePlanned
  model/recurrence.js      event occurrences and series edits
  storage/localDb.js       IndexedDB load/save of the whole doc + auth tokens
  sync/merge.js            mergeDocs(local, remote)
  sync/dropboxAuth.js      PKCE sign-in, paste-code flow, token refresh
  sync/dropboxFile.js      download/upload /calendar.json with rev
  sync/syncEngine.js       when to sync, status
  ui/chip.js               to-do chip + oval markup (shared)
  ui/monthPc.js            PC month grid
  ui/dayView.js            day timeline (PC + phone), drag/resize
  ui/timeline.js           pure geometry: blocks, overlaps, summary
  ui/forms.js              to-do / event forms, confirm and "this day / later" dialogs
  ui/monthPhone.js         phone month: dots grid + selected-day list
  ui/layout.js             toolbar / bottom bar, breakpoint, status indicator
  print/fit.js             pure font-fit decision
  print/printMonth.js      builds print DOM, runs fit, calls window.print()
  styles/theme.css  styles/phone.css  styles/print.css
public/icons/              192 and 512 px PNG icons, apple-touch-icon 180 px
tests/                     mirrors src/ (e.g. tests/lib/dates.test.js)
```

## Data shapes (used by every task)

```js
// Doc stored in IndexedDB and in /calendar.json
{ version: 1, todos: { [id]: Todo }, events: { [id]: Event }, exceptions: { [id]: Exception } }

Todo      { id, name, hours, due: 'YYYY-MM-DD', planned: 'YYYY-MM-DD',
            start: number|null /* minutes after midnight */, done: boolean,
            updatedAt: number /* ms epoch */, deleted?: true }
Event     { id, title, start: number, end: number /* minutes, end > start, same day */,
            repeat: { kind: 'none'|'daily'|'weekdays'|'days', days: number[] /* 0=Sun, only for 'days' */ },
            from: 'YYYY-MM-DD', until: 'YYYY-MM-DD'|null,
            updatedAt: number, deleted?: true }
Exception { id: `${eventId}@${date}`, eventId, date: 'YYYY-MM-DD',
            skip: boolean, title?: string, start?: number, end?: number,
            updatedAt: number, deleted?: true }
Occurrence { eventId, date, title, start, end, isException: boolean }
```

IDs come from `crypto.randomUUID()`. Deleting sets `deleted: true` and bumps `updatedAt`, which leaves a tombstone. Every read function skips deleted items.

---

### Task 1: Project scaffold and date helpers

**Files:**
- Create: `package.json`, `vite.config.js`, `index.html`, `src/main.js` (placeholder render), `src/lib/dates.js`
- Test: `tests/lib/dates.test.js`

**Interfaces:**
- Produces (`src/lib/dates.js`):
  - `todayKey(now?: Date) => string`
  - `parseKey(key) => Date` (local midnight)
  - `toKey(date: Date) => string`
  - `addDays(key, n) => string`
  - `daysBetween(fromKey, toKey) => number`, calculated on Y/M/D so it's DST-safe
  - `weekday(key) => 0..6`
  - `monthGrid(year, month0) => string[]`: whole Sunday-to-Saturday weeks covering the month
  - `formatDue(dueKey, viewKey) => string`
  - `formatTime(minutes) => string`, for example 540 → `"9 AM"`, 1050 → `"5:30 PM"`
  - `formatRange(start, end) => string`, for example 540, 1020 → `"9–5"`

- [ ] **Step 1: Scaffold.** Set up `npm init`, then dev dependencies `vite vitest jsdom fake-indexeddb vite-plugin-pwa` and dependencies `idb @fontsource/inter @fontsource/space-grotesk`. Scripts: `dev`, `build`, `preview`, `test` = `vitest run`. In `vite.config.js`: `base: './'`, `test: { environment: 'jsdom', globals: true, setupFiles: ['fake-indexeddb/auto'] }`.
- [ ] **Step 2: Write the failing tests**

```js
import { daysBetween, addDays, formatDue, formatTime, formatRange, monthGrid, todayKey } from '../../src/lib/dates.js'
test('daysBetween across DST', () => { expect(daysBetween('2027-03-13','2027-03-15')).toBe(2) })
test('daysBetween across year end', () => { expect(daysBetween('2026-12-30','2027-01-02')).toBe(3) })
test('negative when past', () => { expect(daysBetween('2026-12-21','2026-12-20')).toBe(-1) })
test('addDays over month end', () => { expect(addDays('2026-12-31', 1)).toBe('2027-01-01') })
test('formatDue same month', () => { expect(formatDue('2026-12-21','2026-12-20')).toBe('Mon 21') })
test('formatDue other month', () => { expect(formatDue('2027-01-05','2026-12-30')).toBe('Jan 5') })
test('formatTime', () => { expect(formatTime(540)).toBe('9 AM'); expect(formatTime(1050)).toBe('5:30 PM'); expect(formatTime(0)).toBe('12 AM'); expect(formatTime(720)).toBe('12 PM') })
test('formatRange', () => { expect(formatRange(540,1020)).toBe('9–5'); expect(formatRange(570,1050)).toBe('9:30–5:30') })
test('monthGrid Dec 2026 starts Sun Nov 29, 35 days', () => { const g = monthGrid(2026, 11); expect(g[0]).toBe('2026-11-29'); expect(g.length).toBe(35); expect(g.at(-1)).toBe('2027-01-02') })
test('todayKey uses local date', () => { expect(todayKey(new Date(2026, 11, 20, 23, 30))).toBe('2026-12-20') })
```

- [ ] **Step 3: Run** `npx vitest run tests/lib/dates.test.js`. Expected: FAIL (module not found).
- [ ] **Step 4: Implement `src/lib/dates.js`.** `daysBetween` uses `Date.UTC(y, m, d)` differences divided by 86400000.
- [ ] **Step 5: Run** the same command. Expected: 10 passed.
- [ ] **Step 6: Commit** with `git add -A && git commit -m "Scaffold Vite project and date helpers"`.

### Task 2: Urgency

**Files:** Create `src/model/urgency.js`. Test: `tests/model/urgency.test.js`.

**Interfaces:**
- Consumes: `daysBetween` (Task 1).
- Produces: `urgency(dueKey, todayKey, done) => { level: 'overdue'|'red'|'orange'|'yellow'|'gray'|'done', color: string, overdue: boolean }`
- Exported constants: `COLORS = { red:'#e5484d', orange:'#f08c2e', yellow:'#e2b714', gray:'#9aa5ad', done:'#3a4249' }`. Overdue uses `COLORS.red`.

- [ ] **Step 1: Write the failing tests**

```js
import { urgency, COLORS } from '../../src/model/urgency.js'
const T = '2026-12-20'
test.each([
  ['2026-12-20','red'], ['2026-12-21','red'], ['2026-12-22','orange'], ['2026-12-23','orange'],
  ['2026-12-24','yellow'], ['2026-12-27','yellow'], ['2026-12-28','gray'],
])('due %s → %s', (due, level) => { expect(urgency(due, T, false).level).toBe(level) })
test('past due not done is overdue red', () => { const u = urgency('2026-12-19', T, false); expect(u.level).toBe('overdue'); expect(u.overdue).toBe(true); expect(u.color).toBe(COLORS.red) })
test('done is neutral even if past due', () => { expect(urgency('2026-12-19', T, true).level).toBe('done') })
```

- [ ] **Step 2: Run** `npx vitest run tests/model/urgency.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: 9 passed.
- [ ] **Step 5: Commit** with `git commit -am "Add urgency colors"` (after `git add`).

### Task 3: Store with tombstones and derived roll-forward

**Files:** Create `src/model/store.js`. Test: `tests/model/store.test.js`.

**Interfaces:**
- Consumes: `todayKey`, `addDays` (Task 1).
- Produces:
  - `createStore(doc?, { now = () => Date.now() } = {}) => Store`
  - `Store.getDoc() => Doc`
  - `Store.replaceDoc(doc)` (used by sync; notifies)
  - `Store.subscribe(fn) => unsubscribe`, where `fn(doc)` is called after every change
  - `Store.addTodo({ name, hours, due, planned, start = null }) => Todo`
  - `Store.updateTodo(id, patch, today) => Todo`: before applying the patch, writes the effective planned day and start into the stored values
  - `Store.deleteTodo(id)`
  - `Store.addEvent(fields) => Event`, `Store.putEvent(event)`, `Store.putException(exc)`
  - `Store.todosFor(dayKey, today) => Todo[]`: by effective planned day, not deleted, sorted with placed ones by start, then unplaced by name
  - `effectivePlanned(todo, today) => string` and `effectiveStart(todo, today) => number|null` (exported functions)
- Validation in `addTodo` and `updateTodo`: throw `Error('name required')` on a blank name, and `Error('hours must be a positive multiple of 0.25')`.

- [ ] **Step 1: Write the failing tests**

```js
import { createStore, effectivePlanned, effectiveStart } from '../../src/model/store.js'
let t = 1000; const now = () => ++t
test('unfinished past to-do rolls to today and loses start (derived)', () => {
  const s = createStore(undefined, { now })
  const td = s.addTodo({ name: 'Lab report', hours: 2, due: '2026-12-21', planned: '2026-12-18', start: 600 })
  expect(effectivePlanned(td, '2026-12-20')).toBe('2026-12-20')
  expect(effectiveStart(td, '2026-12-20')).toBe(null)
  expect(s.todosFor('2026-12-20', '2026-12-20').map(x => x.id)).toEqual([td.id])
  expect(s.getDoc().todos[td.id].planned).toBe('2026-12-18') // nothing written
})
test('done past to-do stays on its day', () => {
  const s = createStore(undefined, { now })
  const td = s.addTodo({ name: 'A', hours: 1, due: '2026-12-19', planned: '2026-12-18' })
  s.updateTodo(td.id, { done: true }, '2026-12-18')
  expect(s.todosFor('2026-12-18', '2026-12-20')).toHaveLength(1)
  expect(s.todosFor('2026-12-20', '2026-12-20')).toHaveLength(0)
})
test('editing a rolled to-do stores the effective planned day', () => {
  const s = createStore(undefined, { now })
  const td = s.addTodo({ name: 'A', hours: 1, due: '2026-12-25', planned: '2026-12-18', start: 600 })
  s.updateTodo(td.id, { name: 'B' }, '2026-12-20')
  expect(s.getDoc().todos[td.id]).toMatchObject({ name: 'B', planned: '2026-12-20', start: null })
})
test('delete leaves tombstone and bumps updatedAt', () => {
  const s = createStore(undefined, { now })
  const td = s.addTodo({ name: 'A', hours: 1, due: '2026-12-25', planned: '2026-12-20' })
  const before = s.getDoc().todos[td.id].updatedAt
  s.deleteTodo(td.id)
  expect(s.getDoc().todos[td.id]).toMatchObject({ deleted: true })
  expect(s.getDoc().todos[td.id].updatedAt).toBeGreaterThan(before)
  expect(s.todosFor('2026-12-20', '2026-12-20')).toHaveLength(0)
})
test('rejects bad hours', () => {
  const s = createStore()
  expect(() => s.addTodo({ name: 'A', hours: 0.3, due: '2026-12-20', planned: '2026-12-20' })).toThrow('hours must be a positive multiple of 0.25')
})
test('subscribe is notified', () => { const s = createStore(); const fn = vi.fn(); s.subscribe(fn); s.addTodo({ name: 'A', hours: 1, due: '2026-12-20', planned: '2026-12-20' }); expect(fn).toHaveBeenCalledTimes(1) })
```

- [ ] **Step 2: Run** `npx vitest run tests/model/store.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** Every write sets `updatedAt: now()`. The store keeps the doc immutable per change (shallow copies), so subscribers can compare.
- [ ] **Step 4: Run.** Expected: 6 passed.
- [ ] **Step 5: Commit** with message "Add store with tombstones and derived roll-forward".

### Task 4: Recurrence and series edits

**Files:** Create `src/model/recurrence.js`. Test: `tests/model/recurrence.test.js`.

**Interfaces:**
- Consumes: Data shapes; `weekday`, `addDays` (Task 1).
- Produces (all pure; they return new objects for the caller to `putEvent`/`putException`):
  - `occursOn(event, dayKey) => boolean`. Respects `from`, `until`, `repeat.kind` (`weekdays` = Mon–Fri) and `deleted`.
  - `occurrencesOn(doc, dayKey) => Occurrence[]`: sorted by start, skipped exceptions removed, override fields applied.
  - `editThisDay(event, dayKey, changes, now) => Exception`
  - `skipThisDay(event, dayKey, now) => Exception`
  - `editThisAndLater(doc, event, dayKey, changes, now) => { oldEvent, newEvent, exceptions: Exception[] }`. `oldEvent.until = addDays(dayKey, -1)`. `newEvent` gets a fresh id, `from = dayKey`, and the changes applied. Exceptions dated on or after `dayKey` are re-keyed to `newEvent.id` when their date still `occursOn(newEvent)`; otherwise they get a tombstone.
  - `deleteThisAndLater(event, dayKey, now) => Event`. Sets `until = addDays(dayKey, -1)`, or sets `deleted: true` when `dayKey <= event.from`.

- [ ] **Step 1: Write the failing tests**

```js
import { occursOn, occurrencesOn, editThisDay, skipThisDay, editThisAndLater, deleteThisAndLater } from '../../src/model/recurrence.js'
const work = { id: 'w', title: 'Work', start: 540, end: 1020, repeat: { kind: 'daily', days: [] }, from: '2026-12-01', until: null, updatedAt: 1 }
const doc = (events, exceptions = {}) => ({ version: 1, todos: {}, events: Object.fromEntries(events.map(e => [e.id, e])), exceptions })
test('daily occurs every day from start', () => { expect(occursOn(work, '2026-12-20')).toBe(true); expect(occursOn(work, '2026-11-30')).toBe(false) })
test('weekdays skips Sat/Sun', () => { const e = { ...work, repeat: { kind: 'weekdays', days: [] } }; expect(occursOn(e, '2026-12-19')).toBe(false); expect(occursOn(e, '2026-12-21')).toBe(true) })
test('chosen days', () => { const e = { ...work, repeat: { kind: 'days', days: [1,3,5] } }; expect(occursOn(e, '2026-12-23')).toBe(true); expect(occursOn(e, '2026-12-22')).toBe(false) })
test('none occurs only on from', () => { const e = { ...work, repeat: { kind: 'none', days: [] }, from: '2026-12-20' }; expect(occursOn(e, '2026-12-20')).toBe(true); expect(occursOn(e, '2026-12-21')).toBe(false) })
test('skip removes one day', () => { const x = skipThisDay(work, '2026-12-25', 2); expect(occurrencesOn(doc([work], { [x.id]: x }), '2026-12-25')).toEqual([]) })
test('edit one day overrides time', () => { const x = editThisDay(work, '2026-12-24', { start: 480, end: 720 }, 2); const [o] = occurrencesOn(doc([work], { [x.id]: x }), '2026-12-24'); expect(o).toMatchObject({ start: 480, end: 720, isException: true }) })
test('this day and later keeps the past unchanged', () => {
  const x = editThisDay(work, '2027-01-12', { title: 'Inventory' }, 2)
  const r = editThisAndLater(doc([work], { [x.id]: x }), work, '2027-01-10', { start: 600, end: 1080 }, 3)
  const d = doc([r.oldEvent, r.newEvent], Object.fromEntries(r.exceptions.map(e => [e.id, e])))
  expect(occurrencesOn(d, '2027-01-09')[0]).toMatchObject({ start: 540, end: 1020 })
  expect(occurrencesOn(d, '2027-01-10')[0]).toMatchObject({ start: 600, end: 1080 })
  expect(occurrencesOn(d, '2027-01-12')[0]).toMatchObject({ title: 'Inventory' })
})
test('delete this and later ends the series', () => { const e = deleteThisAndLater(work, '2027-01-01', 2); expect(e.until).toBe('2026-12-31') })
```

- [ ] **Step 2: Run** `npx vitest run tests/model/recurrence.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: 8 passed.
- [ ] **Step 5: Commit** with message "Add event recurrence and series edits".

### Task 5: Local persistence and app boot

**Files:** Create `src/storage/localDb.js`. Modify `src/main.js`. Test: `tests/storage/localDb.test.js`.

**Interfaces:**
- Consumes: `createStore` (Task 3).
- Produces:
  - `openLocalDb(name = 'calendar') => Promise<LocalDb>`
  - `LocalDb.loadDoc() => Promise<Doc|null>`
  - `LocalDb.saveDoc(doc) => Promise<void>`
  - `LocalDb.getKv(key) => Promise<any>`
  - `LocalDb.setKv(key, value) => Promise<void>`. Keys used later: `'dropboxAuth'`, `'remoteRev'`, `'pkceVerifier'`.
- `main.js` boot: open the db, `createStore(await loadDoc() ?? emptyDoc())`, subscribe `saveDoc` (debounced 300 ms), then render (Task 6). It also starts a day-change check that re-renders when `todayKey()` changes, polling every 60 s plus on the `visibilitychange` event when the app becomes visible.

- [ ] **Step 1: Write the failing test.** `saveDoc` then `loadDoc` round-trips a doc with one todo. `getKv('x')` is `undefined`, and after `setKv('x', {a:1})` it equals `{a:1}`. A fresh db's `loadDoc()` resolves `null`.
- [ ] **Step 2: Run** `npx vitest run tests/storage/localDb.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** with `idb` `openDB(name, 1, { upgrade(db){ db.createObjectStore('kv') } })`. The doc is stored under the kv key `'doc'`.
- [ ] **Step 4: Run.** Expected: 3 passed.
- [ ] **Step 5: Commit** with message "Persist doc in IndexedDB".

### Task 6: Theme, chip and PC month view

**Files:** Create `src/styles/theme.css`, `src/ui/chip.js`, `src/ui/monthPc.js`, `src/ui/layout.js`. Modify `src/main.js`. Test: `tests/ui/monthPc.test.js`.

**Interfaces:**
- Consumes: `urgency` (Task 2), `Store.todosFor` (Task 3), `occurrencesOn` (Task 4), `formatDue`, `formatRange`, `monthGrid` (Task 1).
- Produces:
  - `chipHtml(todo, viewKey, today) => string`. Top row: `${hours}h` on the left, `<span class="pill" style="--c:…">` on the right with the text `formatDue` or `"Overdue"`. Name below in `<b>`. Class `done` when done. All text escaped.
  - `renderMonthPc(root, { store, year, month0, today, onOpenDay(dayKey), onEditTodo(id), onMoveTodo(id, dayKey) })`
  - `renderLayout(root, { mode: 'pc'|'phone', title, onPrev, onNext, onToday, onAddTodo, onAddEvent, onPrint, status })`
  - `escapeHtml(s) => string` (exported from `chip.js`)
- Rendering rules from the spec:
  - Each day cell has the day number (`"Jan 1"` on the 1st), and in the corner the to-do hours total (not-done and done, not events) when greater than 0.
  - One `.evl` line per occurrence, `"Work 9–5"`.
  - Chips via `chipHtml`. Today's cell has class `today`, and past days have class `past`. Columns use `repeat(7, minmax(0, 1fr))`.
  - A crowded cell scrolls inside itself (`overflow-y: auto`, cell height fixed per row). This was a builder call; scrolling is chosen.
- Look: copy the chip, pill, event line and grid values from the approved mockup ("Calendar app looks" artifact, version 1797804443-8096). Fonts are Inter for the body and Space Grotesk for titles, imported from `@fontsource`.

- [ ] **Step 1: Write the failing tests** (jsdom)

```js
import { chipHtml, escapeHtml } from '../../src/ui/chip.js'
import { renderMonthPc } from '../../src/ui/monthPc.js'
import { createStore } from '../../src/model/store.js'
test('chip shows hours, due oval and full name', () => {
  const el = document.createElement('div')
  el.innerHTML = chipHtml({ id:'a', name:'Study for data structures final', hours:3, due:'2026-12-22', planned:'2026-12-21', start:null, done:false }, '2026-12-21', '2026-12-20')
  expect(el.querySelector('.pill').textContent).toBe('Tue 22')
  expect(el.querySelector('.pill').style.getPropertyValue('--c')).toBe('#f08c2e')
  expect(el.querySelector('b').textContent).toBe('Study for data structures final')
})
test('overdue chip says Overdue', () => { const el = document.createElement('div'); el.innerHTML = chipHtml({ id:'a', name:'x', hours:1, due:'2026-12-19', planned:'2026-12-20', start:null, done:false }, '2026-12-20', '2026-12-20'); expect(el.querySelector('.pill').textContent).toBe('Overdue') })
test('escapes names', () => { expect(escapeHtml('<b>&')).toBe('&lt;b&gt;&amp;') })
test('month cell shows event line, chips and hour total', () => {
  const s = createStore()
  s.addTodo({ name:'Lab report', hours:2, due:'2026-12-21', planned:'2026-12-20' })
  s.addTodo({ name:'Groceries', hours:1, due:'2026-12-26', planned:'2026-12-20' })
  s.addEvent({ title:'Work', start:540, end:1020, repeat:{ kind:'daily', days:[] }, from:'2026-12-01', until:null })
  const root = document.createElement('div')
  renderMonthPc(root, { store:s, year:2026, month0:11, today:'2026-12-20', onOpenDay(){}, onEditTodo(){}, onMoveTodo(){} })
  const cell = root.querySelector('[data-day="2026-12-20"]')
  expect(cell.classList.contains('today')).toBe(true)
  expect(cell.querySelector('.tot').textContent).toBe('3h')
  expect(cell.querySelector('.evl').textContent).toBe('Work 9–5')
  expect(cell.querySelectorAll('.chip')).toHaveLength(2)
})
```

- [ ] **Step 2: Run** `npx vitest run tests/ui/monthPc.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** the chip, month and layout, and wire them into `main.js` (app state: `view: 'month'|'day'`, `year`, `month0`, `selectedDay`). The toolbar has previous/next, Today, "+ To-do", "+ Event", "Print month" and a status slot.
- [ ] **Step 4: Run.** Expected: 4 passed. Then run `npm run dev`, add sample data from the console and compare against the mockup.
- [ ] **Step 5: Commit** with message "Add PC month view".

### Task 7: Forms and dialogs

**Files:** Create `src/ui/forms.js`. Modify `src/main.js`. Test: `tests/ui/forms.test.js`.

**Interfaces:**
- Consumes: Store (Task 3), recurrence edits (Task 4).
- Produces:
  - `openTodoForm({ todo?, defaultDay, onSave(fields), onDelete? })`. Fields: name, hours (`<input type="number" step="0.25" min="0.25">`), due date, planned day, and a Done checkbox when editing. The planned day defaults to `defaultDay`, and the due date defaults to the planned day.
  - `openEventForm({ event?, occurrenceDate?, defaultDay, onSave(fields, scope), onDelete(scope) })`. Fields: title, start, end, repeat (none, every day, weekdays, chosen days with 7 day toggles), and an optional until date. When editing a repeating event, `scope` is `'day'` or `'later'`, chosen in a second dialog with buttons "This day only" and "This day and later".
  - `confirmDialog(message, confirmLabel) => Promise<boolean>`
  - All dialogs are an in-page `<dialog>`; they render as a bottom sheet on phone (Task 10 CSS). Inputs use a font size of at least 16 px.
- Validation messages appear inline under the field: "Give it a name", "Use quarter hours, like 1.25", "End must be after start".

- [ ] **Step 1: Write the failing tests.**
  - Saving the to-do form with name `"A"` and hours `"1.5"` calls `onSave` with `{ name:'A', hours:1.5, due:defaultDay, planned:defaultDay }`.
  - Hours `"0.3"` shows "Use quarter hours, like 1.25" and doesn't call `onSave`.
  - An event form with end before start shows "End must be after start".
  - Editing a repeating event and clicking "This day and later" calls `onSave(fields, 'later')`.
  - `confirmDialog` resolves `false` on Cancel.
- [ ] **Step 2: Run** `npx vitest run tests/ui/forms.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** In `main.js`:
  - `'day'` scope maps to `editThisDay`/`skipThisDay`, and `'later'` maps to `editThisAndLater`/`deleteThisAndLater`.
  - A non-repeating event is edited directly with `putEvent`.
  - Deleting a to-do asks "Delete this to-do?".
  - Clicking a chip opens the to-do form, and the chip's checkbox toggles done.
- [ ] **Step 4: Run.** Expected: 5 passed.
- [ ] **Step 5: Commit** with message "Add to-do and event forms".

### Task 8: Day view with timeline, drag and resize (PC and phone)

**Files:** Create `src/ui/timeline.js`, `src/ui/dayView.js`. Modify `src/main.js`, and `src/ui/monthPc.js` for drag between days. Test: `tests/ui/timeline.test.js`, `tests/ui/dayView.test.js`.

**Interfaces:**
- Consumes: Store (Task 3), `occurrencesOn` (Task 4), `chipHtml` (Task 6), forms (Task 7).
- Produces:
  - `snap(minutes) => number`: nearest 15.
  - `pxToMinutes(px, hourPx) => number` and `minutesToPx(min, hourPx) => number`
  - `overlaps(blocks: {id,start,end}[]) => Set<id>`: ids of to-do blocks that overlap any other block.
  - `daySummary(occurrences, todos) => { eventHours, todoHours, placedHours, freeAfter: number|null }`. `freeAfter` is the end of the latest block, in minutes, or null if there are none.
  - `renderDayView(root, { store, dayKey, today, mode, onBack, onPrevDay, onNextDay })`
- Behavior:
  - The timeline covers 0:00–24:00 at 44 px per hour and opens scrolled to 7 AM.
  - Events are `.blk.ev` blocks and to-dos are `.blk.td` blocks with a chip header. Overlapping to-dos get class `clash` (outline `#e5484d`).
  - Unplaced to-dos are in a side panel on PC and a horizontal strip on phone. The panel ends with the summary text `Events 8h · To-dos 5.5h (4h placed) · Free after 10 PM`.
- Pointer events, one code path for mouse and touch:
  - On phone, a drag starts after a 400 ms press-and-hold. On PC it starts immediately after moving 4 px.
  - Dropping on the timeline calls `updateTodo(id, { start: snap(...) })`, and dropping on the panel or strip calls `{ start: null }`.
  - Dragging the bottom edge (a 10 px handle) calls `{ hours: max(0.25, snap(duration)/60) }`.
  - A to-do block running past midnight is clamped to end at 24:00 visually.
  - In the month view, dragging a chip to another day calls `updateTodo(id, { planned: dayKey, start: null })`.
- Clicking empty space in a month cell opens the day view.

- [ ] **Step 1: Write the failing tests**

```js
import { snap, overlaps, daySummary } from '../../src/ui/timeline.js'
test('snap', () => { expect(snap(1052)).toBe(1050); expect(snap(1058)).toBe(1065) })
test('overlap flags clashing to-do', () => { expect([...overlaps([{ id:'ev', start:540, end:1020 }, { id:'t', start:960, end:1080 }, { id:'u', start:1080, end:1140 }])].sort()).toEqual(['ev','t']) // touching blocks (t ends 1080, u starts 1080) do not overlap })
test('summary', () => {
  const s = daySummary([{ start:540, end:1020 }], [{ hours:1, start:1050 }, { hours:3, start:1140 }, { hours:1.5, start:null }])
  expect(s).toEqual({ eventHours:8, todoHours:5.5, placedHours:4, freeAfter:1320 })
})
```

In `dayView.test.js`, render a day with one placed to-do and one unplaced to-do. Assert that the placed to-do's block has `style.top === '792px'` (18:00 at 44 px per hour) and `style.height` of `${3*44-3}px`, and that the panel holds the unplaced chip.

- [ ] **Step 2: Run** `npx vitest run tests/ui`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** Only to-do blocks get the `clash` class, even though `overlaps` returns every id involved.
- [ ] **Step 4: Run.** Expected: all pass. Then check drag, resize and dragging back to the panel by hand in `npm run dev`.
- [ ] **Step 5: Commit** with message "Add day view with timeline drag and resize".

### Task 9: Print month

**Files:** Create `src/print/fit.js`, `src/print/printMonth.js`, `src/styles/print.css`. Modify `src/ui/layout.js` (Print button, PC only). Test: `tests/print/fit.test.js`, `tests/print/printMonth.test.js`.

**Interfaces:**
- Consumes: `monthGrid`, `formatDue`, `formatRange` (Task 1), `urgency` (Task 2), Store (Task 3), `occurrencesOn` (Task 4).
- Produces:
  - `fitCell(measure: (pt) => number, available: number, { maxPt = 9, minPt = 7, step = 0.5 }) => { pt: number, grow: boolean }`. Returns the largest `pt` with `measure(pt) <= available`. If even `minPt` doesn't fit, returns `{ pt: minPt, grow: true }`.
  - `buildPrintMonth(store, year, month0, today) => HTMLElement`: the light-theme grid with a `"December 2026"` title, event lines, every to-do planned in the month (by effective planned day), and done to-dos with class `done`.
  - `printMonth(store, year, month0, today)`: appends a `#print-root`, runs `fitCell` on each cell using the real `scrollHeight`, sets rows to `auto` height where `grow` is true, then calls `window.print()` and removes the root on `afterprint`.
- In `print.css`:
  - `@page { size: letter landscape; margin: 0.4in }`
  - `@media print` hides `#app` and shows `#print-root`.
  - White background, `#111` text, `1px solid #111` grid lines, ovals keep their color with `print-color-adjust: exact`.
  - `break-inside: avoid` on rows.

- [ ] **Step 1: Write the failing tests**

```js
import { fitCell } from '../../src/print/fit.js'
test('largest size that fits', () => { expect(fitCell(pt => pt * 10, 80)).toEqual({ pt: 8, grow: false }) })
test('max when roomy', () => { expect(fitCell(pt => pt, 1000)).toEqual({ pt: 9, grow: false }) })
test('grows at minimum, never drops content', () => { expect(fitCell(pt => pt * 100, 80)).toEqual({ pt: 7, grow: true }) })
```

In `printMonth.test.js`, a month where Dec 20 has 12 to-dos must give `buildPrintMonth(...).querySelectorAll('[data-day="2026-12-20"] .chip').length === 12`, and the title text must be `"December 2026"`.

- [ ] **Step 2: Run** `npx vitest run tests/print`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: 4 passed. Then do a manual check: in Edge, "Print month" with a crowded day and Save as PDF should give one landscape page with every name readable.
- [ ] **Step 5: Commit** with message "Add printable month".

### Task 10: Phone layout

**Files:** Create `src/ui/monthPhone.js`, `src/styles/phone.css`. Modify `index.html` (`<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`, `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style=black-translucent`, `theme-color #15181c`), `src/ui/layout.js`, `src/main.js`. Test: `tests/ui/monthPhone.test.js`.

**Interfaces:**
- Consumes: Store (Task 3), `urgency` (Task 2), `occurrencesOn` (Task 4), `chipHtml` (Task 6), `renderDayView` with `mode: 'phone'` (Task 8), forms (Task 7).
- Produces:
  - `renderMonthPhone(root, { store, year, month0, today, selectedDay, onSelect(dayKey), onOpenDay(dayKey) })`
  - `layoutMode() => 'pc'|'phone'`: `'phone'` when `matchMedia('(max-width: 640px)').matches`. Re-render on change.
- Behavior:
  - The grid cell shows the day number and up to 4 dots (`.dot`, 6 px, in urgency colors) for not-done to-dos, then `+N`.
  - Today has a filled circle and the selected day has an outline.
  - Below the grid is the selected day's header (`"Sun, Dec 20"`, total hours, event lines), then chips with checkboxes.
  - Tapping the selected day again, or the "Open day" button, opens the day view. Swiping horizontally more than 60 px changes the month.
  - The bottom bar has ‹, Today, ›, "+ To-do" and "+ Event", with padding-bottom `env(safe-area-inset-bottom)`. The header has padding-top `env(safe-area-inset-top)`.
  - There's no Print button. Forms show as bottom sheets.

- [ ] **Step 1: Write the failing tests.**
  - With 6 not-done to-dos on Dec 20 (one done extra), the cell has 4 `.dot` elements and the text `+2`.
  - The dot colors match urgency.
  - With `selectedDay` Dec 20, the list shows 7 chips (done included).
  - Clicking a different day calls `onSelect`, and clicking the selected day calls `onOpenDay`.
- [ ] **Step 2: Run** `npx vitest run tests/ui/monthPhone.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: all pass. Manual check in Chrome device mode with iPhone dimensions (402×874), then on the real iPhone in Task 14.
- [ ] **Step 5: Commit** with message "Add phone layout".

### Task 11: Merge

**Files:** Create `src/sync/merge.js`. Test: `tests/sync/merge.test.js`.

**Interfaces:**
- Produces: `mergeDocs(a: Doc, b: Doc) => Doc`. For each collection (`todos`, `events`, `exceptions`), take the union of ids. Per id, the item with the larger `updatedAt` wins. On a tie, the one whose `JSON.stringify` sorts higher wins, so the result is deterministic. Tombstones take part like any item. `mergeDocs(a, b)` deep-equals `mergeDocs(b, a)`.

- [ ] **Step 1: Write the failing tests**

```js
import { mergeDocs } from '../../src/sync/merge.js'
const d = (todos) => ({ version: 1, todos, events: {}, exceptions: {} })
test('newer edit wins per item, other items untouched', () => {
  const a = d({ x: { id:'x', name:'A', updatedAt: 5 }, y: { id:'y', name:'Y', updatedAt: 1 } })
  const b = d({ x: { id:'x', name:'B', updatedAt: 9 }, z: { id:'z', name:'Z', updatedAt: 2 } })
  expect(Object.keys(mergeDocs(a, b).todos).sort()).toEqual(['x','y','z'])
  expect(mergeDocs(a, b).todos.x.name).toBe('B')
})
test('stale device cannot undo a newer done', () => {
  const phone = d({ x: { id:'x', name:'Lab', done:true, updatedAt: 200 } })
  const stalePc = d({ x: { id:'x', name:'Lab', done:false, updatedAt: 100 } })
  expect(mergeDocs(stalePc, phone).todos.x.done).toBe(true)
})
test('tombstone wins when newer', () => { expect(mergeDocs(d({ x:{ id:'x', updatedAt:1 } }), d({ x:{ id:'x', deleted:true, updatedAt:2 } })).todos.x.deleted).toBe(true) })
test('symmetric', () => { const a = d({ x:{ id:'x', n:1, updatedAt:3 } }), b = d({ x:{ id:'x', n:2, updatedAt:3 } }); expect(mergeDocs(a,b)).toEqual(mergeDocs(b,a)) })
```

- [ ] **Step 2: Run** `npx vitest run tests/sync/merge.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: 4 passed.
- [ ] **Step 5: Commit** with message "Add per-item merge".

### Task 12: Dropbox sign-in (PKCE, with paste-code fallback on iOS)

**Files:** Create `src/config.js`, `src/sync/dropboxAuth.js`. Test: `tests/sync/dropboxAuth.test.js`.

**Interfaces:**
- Consumes: `LocalDb.getKv`/`setKv` (Task 5).
- Produces:
  - `config.js`: `export const DROPBOX_APP_KEY = '<filled in by the user, Task 14>'` and `export const REDIRECT_URI = location.origin + location.pathname`.
  - `isIosStandalone() => boolean`: `navigator.standalone === true`, or `matchMedia('(display-mode: standalone)')` combined with an iOS user agent.
  - `makePkce() => Promise<{ verifier, challenge }>`. The verifier is 64 random URL-safe characters, and the challenge is the base64url SHA-256 of it.
  - `authorizeUrl({ challenge, redirect: boolean }) => string`: `https://www.dropbox.com/oauth2/authorize?client_id=…&response_type=code&code_challenge=…&code_challenge_method=S256&token_access_type=offline`, plus `&redirect_uri=…` only when `redirect` is true.
  - `startSignIn(db)`: stores the verifier under the `'pkceVerifier'` kv key. On iOS standalone, it opens `authorizeUrl({ redirect:false })` in a new window and shows a "Paste the code from Dropbox" field. Otherwise it sets `location.href` to the redirect URL.
  - `finishSignIn(db, code, { redirect: boolean }) => Promise<void>`: POSTs `https://api.dropboxapi.com/oauth2/token` with form body `code, grant_type=authorization_code, code_verifier, client_id` (plus `redirect_uri` when `redirect` is true), then stores `{ accessToken, refreshToken, expiresAt }` under the `'dropboxAuth'` kv key.
  - `handleRedirect(db) => Promise<boolean>`: when the URL has `?code=`, finishes sign-in and removes the query with `history.replaceState`.
  - `getAccessToken(db, fetchFn = fetch) => Promise<string|null>`: refreshes when less than 60 s remain, by POSTing `grant_type=refresh_token, refresh_token, client_id`. On a 400 or 401 it clears `'dropboxAuth'` and returns null (which shows the "Reconnect Dropbox" status).
  - `signOut(db)`

- [ ] **Step 1: Write the failing tests.** Use a stubbed `fetchFn` and the fake IndexedDB.
  - `authorizeUrl({challenge:'c', redirect:false})` contains `token_access_type=offline` and `code_challenge_method=S256` and does not contain `redirect_uri`.
  - `makePkce` gives a challenge that equals the base64url SHA-256 of the verifier (check with `crypto.subtle`).
  - `finishSignIn` sends `code_verifier` and no `client_secret`, and stores the tokens.
  - `getAccessToken` refreshes an expired token and saves the new `expiresAt`.
  - `getAccessToken` with a 400 refresh response clears auth and returns `null`.
- [ ] **Step 2: Run** `npx vitest run tests/sync/dropboxAuth.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: 5 passed.
- [ ] **Step 5: Commit** with message "Add Dropbox PKCE sign-in".

### Task 13: Dropbox file sync and status

**Files:** Create `src/sync/dropboxFile.js`, `src/sync/syncEngine.js`. Modify `src/ui/layout.js` (status indicator, Connect/Reconnect button) and `src/main.js`. Test: `tests/sync/syncEngine.test.js`.

**Interfaces:**
- Consumes: `getAccessToken` (Task 12), `mergeDocs` (Task 11), `Store.getDoc`/`replaceDoc`/`subscribe` (Task 3), `LocalDb` kv `'remoteRev'` (Task 5).
- Produces:
  - `downloadDoc(token, fetchFn) => Promise<{ doc, rev } | { missing: true }>`. POSTs `https://content.dropboxapi.com/2/files/download` with header `Dropbox-API-Arg: {"path":"/calendar.json"}`. The rev comes from the `Dropbox-API-Result` header. A 409 whose body includes `path/not_found` returns `{ missing: true }`. JSON that doesn't parse, or has no `version` or `todos`, throws `Error('corrupt remote')`.
  - `uploadDoc(token, doc, rev|null, fetchFn) => Promise<{ rev } | { conflict: true }>`. POSTs `https://content.dropboxapi.com/2/files/upload` with `Dropbox-API-Arg: {"path":"/calendar.json","mode":{".tag":"update","update":rev},"autorename":false,"mute":true}`, or `"mode":"add"` when rev is null. A 409 returns `{ conflict: true }`.
  - `createSyncEngine({ store, db, fetchFn = fetch, onStatus }) => { syncNow(): Promise<void>, start(): void }`
  - Status values: `'synced' | 'syncing' | 'offline' | 'reconnect' | 'error' | 'not-connected'`. Labels: "Synced", "Syncing…", "Offline – changes saved here", "Reconnect Dropbox", "Sync error – your data is safe on this device", "Connect Dropbox".
- `syncNow` algorithm:
  1. Get a token. With none, set `not-connected` (or `reconnect` if auth was just cleared) and stop.
  2. Download.
  3. Merge: `mergeDocs(local, remote)`, or use local when the file is missing.
  4. `store.replaceDoc(merged)` if anything changed.
  5. Upload with the downloaded rev. On a conflict, retry from step 2, up to 3 times.
  6. Save the new rev and set `synced`.
  7. On a network failure, set `offline`. On `corrupt remote`, set `error` and **never upload**.
- `start()` calls `syncNow` at startup, on the `visibilitychange` event when visible, on the `online` event, and 3 s after the last store change (debounced). Only one sync runs at a time, and a request during a sync queues one more.

- [ ] **Step 1: Write the failing tests.** Use a fake Dropbox implemented as a stub `fetchFn` that holds `{ body, rev }`.
  - Missing remote file: after `syncNow` the fake holds the local doc and the status is `synced`.
  - Remote has a newer edit to to-do x and local has a new to-do y: after sync both store and fake have x (remote version) and y.
  - The first upload returns 409 conflict and the second succeeds: the result contains both sides' items.
  - Corrupt remote (`"{oops"`): the status is `error`, the fake's body is unchanged, and the local doc is unchanged.
  - `fetchFn` rejects with a `TypeError`: the status is `offline` and the local doc is unchanged.
- [ ] **Step 2: Run** `npx vitest run tests/sync/syncEngine.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement**, and wire it into `main.js`. In the layout, a "Connect Dropbox" button appears in the status slot when not connected.
- [ ] **Step 4: Run.** Expected: 5 passed. Then run the full suite with `npm test`: all pass.
- [ ] **Step 5: Commit** with message "Add Dropbox file sync with status".

### Task 14: Install, offline and deploy

**Files:** Modify `vite.config.js` (`VitePWA`). Create `public/icons/*`, `.github/workflows/pages.yml`, `README.md`. Modify `src/config.js` (the user's app key).

**Interfaces:**
- Consumes: everything.
- Produces:
  - `VitePWA({ registerType: 'autoUpdate', workbox: { globPatterns: ['**/*.{js,css,html,woff2,png,svg}'] }, manifest: { name: 'Calendar', short_name: 'Calendar', display: 'standalone', background_color: '#15181c', theme_color: '#15181c', start_url: './', icons: [192, 512 PNG] } })`
  - The `apple-touch-icon` 180 px is linked in `index.html`.
- `pages.yml`: on push to `main`, run `npm ci`, `npm test` and `npm run build`, then upload `dist` with `actions/upload-pages-artifact` and deploy with `actions/deploy-pages`.
- `README.md` has the user's steps in plain words:
  1. **Register the Dropbox app.** In the Dropbox App Console, create an app with "Scoped access" and "App folder". In Permissions, tick `files.content.read` and `files.content.write`. In Settings, under "Redirect URIs", add `https://<user>.github.io/<repo>/` and `http://localhost:5173/`, and turn on "Allow public clients (Implicit Grant & PKCE)". Copy the App key into `src/config.js`.
  2. **Set up GitHub Pages.** Create the repo, push, and in Settings → Pages set the source to "GitHub Actions".
  3. **Install on the PC.** Open the site in Edge, then go to … → Apps → Install.
  4. **Install on the iPhone.** Open the site in Safari, tap Share → Add to Home Screen, then open it and tap "Connect Dropbox". Approve, copy the code Dropbox shows, and paste it in.

- [ ] **Step 1: Configure the PWA and icons.** Run `npm run build && npx vite preview`. Expected: Lighthouse in Chrome DevTools reports the app as installable. With DevTools set to Offline, a reload still opens the app with data.
- [ ] **Step 2: Add the workflow and README**, push, and confirm the Pages deploy succeeds.
- [ ] **Step 3: Device check, with the user.**
  - **PC:** install from Edge, add a to-do, and confirm the status reaches "Synced".
  - **iPhone:** add to the Home Screen, connect using the paste-code flow, and confirm the PC's to-do appears.
  - **Sync while offline:** check it off on the phone in Airplane Mode, turn Airplane Mode off, and confirm it shows done on the PC within a few seconds of focusing the PC window.
  - **Print:** print a month from the PC.
  - **Phone layout:** check the safe areas around the Dynamic Island and home bar.
- [ ] **Step 4: Commit** with message "Make installable, offline, and deployed".
