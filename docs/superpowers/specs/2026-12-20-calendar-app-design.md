# Calendar app with to-dos and printable months: design

Date: 2026-12-20
Status: approved by the user 2026-12-20 (revision 2: switched from Electron to an installable web app with Dropbox sync and an iPhone layout)
Visual reference: the approved mockups ("Calendar app looks" artifact, version 1797804443-8096), with the dark month grid and due-date ovals and the day view. The phone layout is described below.

## Intent

A personal calendar that looks clean and good, used on a Windows PC and an iPhone 17. Its main job is planning to-dos: each to-do has a time estimate and a due date, and you place it on the day (and, if you like, the time) you plan to do it. Repeating events such as a 9–5 work shift sit on the same calendar, so you can see whether the to-dos fit around them. Any month can be printed from the PC on one page showing every to-do on its day, for a wall or desk. The same app and the same data are available on the phone, with no paid server.

One person uses it, on their own PC and phone.

## Goals

- At a glance, see what you plan to do each day, how long it takes, and how soon each thing is due.
- Make urgent work stand out through color.
- Make sure no unfinished to-do gets lost.
- Show events (work shifts, classes and so on) so you can plan to-dos around them.
- Print a clean month page that shows every to-do on its day.
- Use the same app with the same data on PC and iPhone, with nothing to pay for.

## Non-goals (version 1)

- A paid or self-run server, or accounts of the app's own.
- Sharing calendars with other people, or more than one user.
- Importing from or exporting to Google or Outlook calendars.
- Notifications or reminders. *(designer call: not discussed)*
- More than one calendar.
- Week view.
- Printing from the phone.

## Anti-goals (failures even if it technically works)

- A cluttered or generic look. The dark, minimal style from the mockup is the standard on both PC and phone.
- A printout that leaves out to-dos or cuts their names off so they can't be read.
- To-dos that quietly disappear or sit forgotten on past days.
- Losing or overwriting changes when both devices were used.
- Having to sign in over and over. Signing in to Dropbox once per device is the limit.
- Becoming unusable without internet. It must work offline and sync later.

## Constraints

- Costs nothing to run: free static hosting (GitHub Pages) and the user's free Dropbox account.
- Runs as an installable web app (PWA). On Windows it's installed from Edge or Chrome and runs in its own window. On iPhone it's added to the Home Screen from Safari and runs full screen.
- There's no backend, so all logic runs in the browser.
- Data is stored locally on each device first and synced through one file in the app's own Dropbox app folder.
- Dropbox access uses OAuth 2 with PKCE and `token_access_type=offline`, which lets a browser-only app get a refresh token without an app secret. This is what makes signing in once workable.

## Approaches considered

1. **Installable web app (PWA) plus Dropbox file sync**: chosen. The approved HTML/CSS mockups carry straight over. One codebase covers PC and iPhone, printing uses the browser's print dialog on the PC, and it's free to host and run. Trade-offs: a phone layout to design, a sign-in and sync step to build, and some iOS home-screen web app limits.
2. **Electron on the PC** (chosen first, now replaced): the simplest PC app with great printing. It can't run on the phone, so the user would need a second app or a server.
3. **Electron plus a separate phone app, or a hosted backend**: real phone support, but it means two apps, or a server that costs money or needs looking after.
4. **Google Drive instead of Dropbox for storage**: rejected. Without a server, Google gives a web app only short-lived sign-ins (about an hour), which would mean signing in again constantly, especially on iPhone.

The user picked option 1 with Dropbox.

## What the app does

### Items

**To-do**
- Name (any length)
- Time estimate in hours (quarter-hour steps, at least 0.25)
- Due date
- Planned day: the day you plan to do it
- Optional start time on the planned day (set by placing it on the day view timeline)
- Done or not done

**Event**
- Title, start time and end time (on one day; an event never crosses midnight in version 1 *(designer call)*)
- Repeats: never, every day, weekdays, or chosen days of the week (for example Mon/Wed/Fri), with an optional end date
- A single day of a repeating event can be skipped or changed (time or title). When editing or deleting a repeating event, the user chooses "this day only" or "this day and later". "This day and later" splits the series at that date, so earlier days (and reprints of earlier months) keep the old details. Skipped or changed single days after the split carry over to the new part when they still match. *(designer call)*

### Urgency colors (due-date oval)

Counted in calendar days from **today** to the due date, not from the planned day:

| Days until due | Oval |
|---|---|
| Past due, not done | solid red, text "Overdue" |
| 0–1 (today or tomorrow) | red `#e5484d` |
| 2–3 | orange `#f08c2e` |
| 4–7 | yellow `#e2b714` |
| 8 or more | gray `#9aa5ad` |

The oval shows the due date as short text ("Mon 21", or "Jan 5" when it falls in another month), in dark text on the colored fill. Colors update when the date changes, including while the app is left open overnight.

### Month view on the PC (the main screen)

- Dark theme, as in the mockup. The week starts on Sunday, and today is highlighted.
- Each day cell shows, from top to bottom:
  - the day number, with the total to-do hours for that day in the corner (to-dos only)
  - one thin line per event, for example "Work 9–5"
  - the to-dos planned for that day. Each to-do shows the time estimate on the left and the due-date oval on the right of its top line, with the name below at full width, wrapping onto more lines (never cut off).
- Columns stretch to fill the window.
- If a cell has more than fits, it scrolls inside itself or the row grows taller, so nothing is hidden with no way to reach it. *(builder call which of the two)*
- Clicking empty space in a day opens its day view. Clicking a to-do opens it for editing. Dragging a to-do to another day changes its planned day and clears its start time.
- Toolbar: previous/next month, a jump back to today, "+ To-do", "+ Event", "Print month", and a sync status indicator.

### Day view on the PC

- Opened by clicking a day. It has a "‹ Month" back button and previous/next day buttons.
- An hourly timeline that scrolls through the whole day and opens scrolled to about 7 AM. Times use the 12-hour format.
- Events show as blue-gray blocks.
- To-dos with a start time show as blocks whose height equals the time estimate, with the same hours and oval top line.
- A side panel, "Not on the timeline yet", lists the day's to-dos that have no start time. Dragging one onto the timeline sets its start time, and dragging a block back to the panel clears it.
- Dragging a block's bottom edge changes the time estimate. Dragging the block moves its start time. Times snap to 15 minutes.
- Overlaps are allowed but get a warning outline.
- The panel ends with a summary: hours of events, hours of to-dos (and how many of those are placed), and when the day is free.

### iPhone layout (iPhone 17 portrait; works on other phone widths)

- The same dark theme, colors and ovals. It respects the safe areas (Dynamic Island and home bar) and has no browser bars when launched from the Home Screen.
- **Month:** a compact 7-column grid. Each day shows its number and a row of small dots, one per not-done to-do, in its urgency color (with a "+N" if there are too many to fit). Today and the selected day are highlighted. Below the grid is a list of the selected day's events and to-dos, with full names, the hours, the oval and a done checkbox, plus that day's total hours.
- Tapping a day selects it. Tapping it again, or tapping "Open day", opens the day view. Swiping left or right changes the month.
- **Day view:** a full-width timeline. The day's unplaced to-dos sit in a horizontal strip across the top. Press and hold a to-do or block to drag it, and drag a block's bottom edge to resize it. Times snap to 15 minutes.
- Controls sit in a bottom bar within thumb reach: previous/next, Today, "+ To-do", "+ Event". The forms open as bottom sheets.
- No print button on the phone.
- Tap targets are at least 44 pt, and form inputs use at least 16 px text so iOS doesn't zoom in.

### Adding and editing (both devices)

- "+ To-do" asks for name, time estimate, due date and planned day. The planned day defaults to the selected or clicked day (today if none), and the due date defaults to the planned day.
- "+ Event" asks for title, start and end time, and repeat options.
- Editing uses the same forms, plus Delete, which asks for confirmation.
- A to-do has a checkbox to mark it done. A done to-do stays on its day, dimmed and crossed out, and its oval turns neutral. It doesn't count toward the phone's dots.

### Rolling forward

When the app starts, comes back to the foreground, or passes midnight while open, every **not done** to-do whose planned day is before today moves its planned day to today and loses its start time, so it shows among today's unplaced to-dos. It keeps rolling until it's done, deleted or moved. Done to-dos never move. Rolling forward is an ordinary edit and syncs like any other change, and doing it on both devices must give the same result.

### Printing a month (PC)

- "Print month" prints the month currently shown, using the browser's print dialog (which also offers Save as PDF), via a print stylesheet.
- A light version of the month view: white background, black text and grid lines, the same layout (event lines plus to-dos with colored ovals). On a black-and-white printer the ovals print as grays and stay readable.
- One page, landscape, US Letter by default. The month name and year are at the top.
- Every to-do planned in that month appears with its full name. A crowded day shrinks its text to fit. If that still isn't enough at a minimum readable size (about 7 pt), the row grows, and only as a last resort does the month go onto a second page. Nothing may be dropped. *(builder call on the method)*
- Done to-dos print dimmed and crossed out. *(designer call)*
- Oval colors are calculated as of the print date.

### Data, offline use and sync

- **Local first:** every change is saved right away on the device (IndexedDB), and the app works fully offline. The app files are cached by a service worker so it opens with no connection.
- **Dropbox:** the user connects Dropbox once per device. The app uses the Dropbox "App folder" access type and can only see its own folder. It stores one data file there (for example `calendar.json`).
- **When it syncs:** at startup, when the app comes back to the foreground, a few seconds after a change, and when the connection returns.
- **Merging:** every to-do, event and single-day exception has a stable ID and a last-changed time. Deletions are kept as markers ("tombstones") so they sync too. When both devices changed things, merge item by item: the most recent change to each item wins, and changes to different items never overwrite each other. Uploads use Dropbox's revision check (update only if the file hasn't changed since it was read); if the check fails, download, merge again and retry.
- **Status:** a small indicator shows synced, syncing, offline (changes waiting) or "Reconnect Dropbox" if the sign-in is ever lost. Not being connected never blocks using the app.
- **First run:** the app works right away without Dropbox, and connecting later uploads whatever is already there.

## Decided by the user

- An installable web app on PC and iPhone 17, with sync and no paid server.
- Dropbox for storage.
- To-dos appear on the day you plan to do them, showing their due date. The oval is colored by how soon it's due: red within 1 day, orange within 3, yellow within 7.
- The dark focus look. The due date sits in a colored oval at the top right, and names get room to wrap.
- Unfinished to-dos roll forward.
- Clicking a day opens a day view with a timeline, events can repeat (for example work 9–5 every day), and to-dos take slots on the timeline.
- The printout is a month page showing every to-do on its day.
- The phone layout as sketched: a dot grid plus the selected day's list, and controls at the bottom.

## Designer calls the user hasn't explicitly confirmed (flagged in conversation, not objected to)

- Total to-do hours in each day's corner.
- Color ovals on the light printout.
- Done to-dos stay visible, dimmed and crossed out. Overdue to-dos get a red "Overdue" oval.
- A rolled-forward to-do loses its start time.
- Overlaps are allowed but get a warning outline. Resizing a block changes the time estimate.
- The repeat options, with "this day only" or "this day and later" edits.
- Event lines on the month view and the printout.
- Merging by most recent change per item.

## What the user provides at build time

- A free Dropbox account and a registered Dropbox app (App folder access, PKCE, with the GitHub Pages address and a local development address as redirect URIs). The app key is public and goes in the code.
- A free GitHub account and repository for GitHub Pages hosting.

## Left to the builder

- Front-end framework (or none), build tooling, project structure and the test setup.
- The exact data schema and IndexedDB wrapper.
- Fonts, exact spacing and animation, within the mockup's look. Fonts are bundled, not loaded from Google Fonts, so the app works offline.
- How a crowded month cell handles overflow on the PC.
- Where in the layout the switch between phone and PC happens (a width breakpoint), and how tablets and narrow PC windows look, within the two layouts above.
- Keyboard shortcuts, nice to have.
