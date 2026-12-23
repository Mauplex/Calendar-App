// Focus Rank chip (header) and the Progress sheet: rank card, the Commitment Points shop
// (My rewards, Power-ups, Looks) and badges. Everything shown is derived from the doc.

import { escapeHtml } from './chip.js'
import { openDialog, confirmDialog } from './forms.js'
import { formatTime, formatRange, addDays, parseKey, todayKey } from '../lib/dates.js'
import { computeProgress, rankFor } from '../model/progress.js'
import {
  PRICES, UNLOCK_PRICES, buy, freezeOptions, upcomingFocusBlocks, passableTodos, canUndo, rewardHistory,
} from '../model/shop.js'
import { displayTitle } from '../model/recurrence.js'

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const num = (n) => Number(n).toLocaleString('en-US')
const cp = (n) => `${num(n)} CP`

export const rankKey = (rank) => rank.name.toLowerCase()

function dayLabel(key, today) {
  if (key === today) return 'Today'
  if (key === addDays(today, 1)) return 'Tomorrow'
  if (key === addDays(today, -1)) return 'Yesterday'
  const d = parseKey(key)
  return `${DAY[d.getDay()]}, ${MON[d.getMonth()]} ${d.getDate()}`
}

const pct = (p) => Math.max(0, Math.min(100, Math.round((p.xpIntoLevel / p.xpForLevel) * 100)))

export const emblemHtml = (rank, big = false) =>
  `<span class="rk-emblem${big ? ' big' : ''}" data-rank="${rankKey(rank)}" aria-hidden="true">` +
  `${rank.tier ? `<span>${['I', 'II', 'III', 'IV', 'V'][rank.tier - 1]}</span>` : ''}</span>`

// The header chip: rank, a thin XP bar, and the points balance. Opens the Progress sheet.
export function rankChipHtml(p) {
  const short = p.rank.label.replace(/ · Lv \d+$/, '')
  return `<button type="button" class="rank-chip" data-act="progress" ` +
    `title="${escapeHtml(`${p.rank.label} · ${num(p.xp)} XP · ${cp(p.balance)}`)}" aria-label="Progress: ${escapeHtml(p.rank.label)}, ${cp(p.balance)}">` +
    `${emblemHtml(p.rank)}<span class="rk-text"><b class="rk-label">${escapeHtml(short)}</b>` +
    `<span class="rk-cp">${cp(p.balance)}</span></span>` +
    `<span class="rk-bar" aria-hidden="true"><i style="width:${pct(p)}%"></i></span></button>`
}

function rankCardHtml(p) {
  const next = rankFor(p.level + 1).label
  return `<section class="pg-rank">${emblemHtml(p.rank, true)}<div class="pg-rank-main">` +
    `<div class="pg-rank-top"><h3>${escapeHtml(p.rank.label)}</h3><span class="pg-level">Level ${p.level}</span></div>` +
    `<div class="pg-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${p.xpForLevel}" aria-valuenow="${p.xpIntoLevel}">` +
    `<i style="width:${pct(p)}%"></i></div>` +
    `<p class="pg-next">${num(p.xpIntoLevel)} / ${num(p.xpForLevel)} XP to ${escapeHtml(next)}</p>` +
    `<div class="pg-stats"><span><b>${num(p.xp)}</b> XP total</span>` +
    `<span class="pg-streak"><b>🔥 ${p.streak}</b> day streak${p.bestStreak ? ` · best ${p.bestStreak}` : ''}</span>` +
    `<span class="pg-bal"><b>${cp(p.balance)}</b> to spend</span></div></div></section>`
}

const buyBtn = (label, cost, balance, attrs) =>
  `<button type="button" class="btn buy" ${attrs}${balance < cost ? ' disabled title="Not enough points yet"' : ''}>` +
  `${escapeHtml(label)} · ${cp(cost)}</button>`

function rewardsHtml(doc, p, today, editing) {
  const rewards = Object.values(doc.rewards || {}).filter((r) => !r.deleted).sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name))
  const list = rewards.length
    ? `<ul class="pg-rewards">${rewards.map((r) => editing
      ? `<li class="pg-reward editing" data-id="${escapeHtml(r.id)}"><input class="rw-name" type="text" value="${escapeHtml(r.name)}" aria-label="Reward name">` +
        `<input class="rw-cost" type="number" min="1" step="1" inputmode="numeric" value="${r.cost}" aria-label="Cost in CP">` +
        `<button type="button" class="rs-btn del" data-act="del-reward" aria-label="Delete">×</button></li>`
      : `<li class="pg-reward" data-id="${escapeHtml(r.id)}"><span class="rw-title">${escapeHtml(r.name)}</span>` +
        buyBtn('Redeem', r.cost, p.balance, `data-act="redeem"`) + `</li>`).join('')}</ul>`
    : `<p class="pg-empty">Treat yourself: add rewards you can buy with your points, like "Movie night".</p>`
  const add = `<form class="pg-add"><input name="rname" type="text" placeholder="New reward" aria-label="Reward name" autocomplete="off">` +
    `<input name="rcost" type="number" min="1" step="1" inputmode="numeric" placeholder="CP" aria-label="Cost in CP">` +
    `<button type="submit" class="btn primary">Add</button></form><div class="err" data-error="reward"></div>`
  const hist = rewardHistory(doc)
  const histHtml = hist.length
    ? `<h4>Redeemed</h4><ul class="pg-hist">${hist.map((l) =>
      `<li data-id="${escapeHtml(l.id)}"><span>${escapeHtml(l.label ?? 'Reward')}</span><span class="pg-when">${dayLabel(l.at, today)} · ${cp(l.cost)}</span>` +
      (canUndo(l, today) ? `<button type="button" class="btn pg-undo" data-act="undo">Undo</button>` : '') + `</li>`).join('')}</ul>`
    : ''
  return list +
    (rewards.length ? `<button type="button" class="btn pg-edit" data-act="edit-rewards">${editing ? 'Done editing' : 'Edit rewards'}</button>` : '') +
    add + histHtml
}

function powerHtml(doc, p, today, nowMin) {
  const freezes = freezeOptions(doc, today)
  const freeze = `<section class="pg-item"><div class="pg-item-head"><span class="pg-ico">🧊</span><div><h4>Streak freeze</h4>` +
    `<p>Covers a day you missed so your streak keeps going.</p></div></div>` +
    (freezes.length
      ? `<div class="pg-opts">${freezes.map((f) => buyBtn(`Freeze ${f.label.toLowerCase()}`, PRICES.freeze, p.balance, `data-act="freeze" data-date="${f.date}"`)).join('')}</div>`
      : `<p class="pg-ok">Yesterday and today are covered. Nice.</p>`) + `</section>`

  const todos = passableTodos(doc)
  const pass = `<section class="pg-item"><div class="pg-item-head"><span class="pg-ico">🎟️</span><div><h4>Due-date pass</h4>` +
    `<p>Push a to-do's due date without breaking your word.</p></div></div>` +
    (todos.length
      ? `<div class="pg-pass"><select name="passTodo" aria-label="To-do">${todos.map((t) =>
        `<option value="${escapeHtml(t.id)}" data-due="${t.due}">${escapeHtml(t.name)} (due ${dayLabel(t.due, today)})</option>`).join('')}</select>` +
        `<input name="passDue" type="date" aria-label="New due date" value="${addDays(todos[0].due < today ? today : todos[0].due, 1)}">` +
        buyBtn('Push due date', PRICES.pass, p.balance, 'data-act="pass"') + `</div>`
      : `<p class="pg-ok">No open to-dos to push.</p>`) + `</section>`

  const blocks = upcomingFocusBlocks(doc, today, nowMin).slice(0, 4)
  const boost = `<section class="pg-item"><div class="pg-item-head"><span class="pg-ico">⚡</span><div><h4>Double-XP Focus session</h4>` +
    `<p>To-dos you finish that start inside the block earn double base XP.</p></div></div>` +
    (blocks.length
      ? `<ul class="pg-blocks">${blocks.map((b) => `<li><span>${escapeHtml(displayTitle(b))} · ${dayLabel(b.date, today)} ${formatRange(b.start, b.end)}</span>` +
        buyBtn('Boost', PRICES.boost, p.balance, `data-act="boost" data-key="${escapeHtml(b.key)}" data-label="${escapeHtml(`${displayTitle(b)} ${dayLabel(b.date, today)} ${formatTime(b.start)}`)}"`) + `</li>`).join('')}</ul>`
      : `<p class="pg-ok">No Focus time coming up. Add some to boost it.</p>`) + `</section>`
  return freeze + pass + boost
}

// Looks: color schemes and celebration styles to unlock (the Appearance sheet shows them too).
function looksHtml(p, looks) {
  const card = ({ ref, kind, id, label, desc, price, preview }) => {
    const owned = !price || p.unlocked.has(ref)
    const inUse = looks.current[kind] === id
    return `<li class="pg-look${owned ? ' owned' : ''}">${preview}<div class="pg-look-main"><b>${escapeHtml(label)}</b><span>${escapeHtml(desc)}</span></div>` +
      (owned
        ? `<button type="button" class="btn${inUse ? ' using' : ''}" data-act="use" data-kind="${kind}" data-id="${id}"${inUse ? ' disabled' : ''}>${inUse ? 'In use' : 'Use'}</button>`
        : `<button type="button" class="btn buy" data-act="unlock" data-ref="${ref}" data-kind="${kind}" data-id="${id}" ` +
          `data-label="${escapeHtml(label)}" aria-label="Unlock ${escapeHtml(label)} for ${cp(price)}"` +
          `${p.balance < price ? ' disabled title="Not enough points yet"' : ''}>🔒 ${cp(price)}</button>`) + `</li>`
  }
  return `<h4>Color schemes</h4><ul class="pg-looks">${looks.colors.map(card).join('')}</ul>` +
    `<h4>Celebrations</h4><ul class="pg-looks">${looks.celebrations.map(card).join('')}</ul>`
}

function badgesHtml(p) {
  return `<ul class="pg-badges">${p.badges.map((b) =>
    `<li class="pg-badge${b.earned ? ' earned' : ''}" title="${escapeHtml(b.desc)}">` +
    (b.rank ? `<span class="bd-icon emb">${emblemHtml({ name: b.rank, tier: 0 })}</span>` : `<span class="bd-icon">${b.icon}</span>`) +
    `<b>${escapeHtml(b.name)}</b><span class="bd-desc">${escapeHtml(b.desc)}</span>` +
    (b.earned ? `<span class="bd-prog done">Earned</span>`
      : `<span class="bd-prog"><span class="bd-bar"><i style="width:${Math.round((b.progress / b.goal) * 100)}%"></i></span>${b.progress}/${b.goal}</span>`) +
    `</li>`).join('')}</ul>`
}

const TABS = [['rewards', 'My rewards'], ['power', 'Power-ups'], ['looks', 'Looks']]
let lastTab = 'rewards'

// looks(): { colors: [...], celebrations: [...], current: { color, celebrate } } (Looks tab data);
// onUse(kind, id) applies a look; onBought(entry, { kind, id }) runs after a purchase
// (celebration, applying an unlocked look).
export function openProgressSheet({ store, today, nowMinutes = 0, looks, onUse, onBought, tab }) {
  let shown = tab ?? lastTab
  let editingRewards = false
  const { dlg, close } = openDialog(`<div class="sheet-form pg"></div>`, { onClose: () => unsubscribe(), dismissOnOutsideTap: true })
  dlg.classList.add('pg-sheet')
  const box = dlg.querySelector('.pg')

  const draw = () => {
    const doc = store.getDoc()
    const p = computeProgress(doc, today)
    const scroll = dlg.scrollTop
    const body = shown === 'rewards' ? rewardsHtml(doc, p, today, editingRewards)
      : shown === 'power' ? powerHtml(doc, p, today, nowMinutes) : looksHtml(p, looks())
    box.innerHTML = `<div class="pg-headrow"><h2>Progress</h2><button type="button" class="btn pg-close" data-act="close" aria-label="Close">✕</button></div>` +
      rankCardHtml(p) +
      `<section class="pg-shop"><div class="pg-shop-head"><h3>Shop</h3><span class="pg-bal-mini">${cp(p.balance)}</span></div>` +
      `<div class="ap-seg pg-tabs" role="tablist">${TABS.map(([id, label]) =>
        `<button type="button" class="ap-btn" role="tab" data-tab="${id}" aria-pressed="${id === shown}" aria-selected="${id === shown}">${label}</button>`).join('')}</div>` +
      `<div class="pg-tab">${body}</div></section>` +
      `<section class="pg-badges-wrap"><h3>Badges <span class="pg-count">${p.badges.filter((b) => b.earned).length}/${p.badges.length}</span></h3>${badgesHtml(p)}</section>` +
      `<p class="pg-foot">Earn Commitment XP by finishing to-dos (10 XP per 15 min planned, more when early or spot-on) and routines. Every 10 XP is 1 CP.</p>`
    dlg.scrollTop = scroll
  }
  const unsubscribe = store.subscribe(() => { if (dlg.isConnected) draw() })
  draw()

  const spend = async (message, label, entry, after) => {
    if (!(await confirmDialog(message, label, 'primary'))) return
    const made = buy(store, today, entry)
    if (!made) return
    if (after?.pass) store.updateTodo(after.pass.id, { due: after.pass.due }, todayKey())
    onBought?.(made, after ?? {})
  }

  box.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tab]')
    if (t) { shown = lastTab = t.dataset.tab; draw(); return }
    const b = e.target.closest('[data-act]')
    if (!b || b.disabled) return
    const act = b.dataset.act
    const li = b.closest('[data-id]')
    if (act === 'close') close()
    else if (act === 'edit-rewards') { editingRewards = !editingRewards; draw() }
    else if (act === 'redeem') {
      const r = store.getDoc().rewards[li.dataset.id]
      await spend(`Redeem ${r.name} for ${cp(r.cost)}?`, 'Redeem', { kind: 'reward', cost: r.cost, ref: r.id, label: r.name })
    } else if (act === 'undo') store.deleteLedger(li.dataset.id)
    else if (act === 'del-reward') {
      const r = store.getDoc().rewards[li.dataset.id]
      if (await confirmDialog(`Delete the reward "${r.name}"?`, 'Delete')) store.deleteReward(r.id)
    } else if (act === 'freeze') {
      const date = b.dataset.date
      await spend(`Freeze your streak for ${dayLabel(date, today).toLowerCase()} for ${cp(PRICES.freeze)}?`, 'Freeze',
        { kind: 'freeze', cost: PRICES.freeze, ref: date, label: `Streak freeze ${date}` })
    } else if (act === 'pass') {
      const id = box.querySelector('[name=passTodo]').value
      const due = box.querySelector('[name=passDue]').value
      const todo = store.getTodo(id)
      if (!todo || !due) return
      if (due <= todo.due) { showErr('The new due date must be after the current one'); return }
      await spend(`Push "${todo.name}" to ${dayLabel(due, today)} for ${cp(PRICES.pass)}?`, 'Push', { kind: 'pass', cost: PRICES.pass, ref: id, label: todo.name },
        { pass: { id, due } })
    } else if (act === 'boost') {
      await spend(`Double XP in ${b.dataset.label} for ${cp(PRICES.boost)}?`, 'Boost', { kind: 'boost', cost: PRICES.boost, ref: b.dataset.key, label: b.dataset.label })
    } else if (act === 'unlock') {
      await spend(`Unlock ${b.dataset.label} for ${cp(UNLOCK_PRICES[b.dataset.ref])}?`, 'Unlock',
        { kind: 'unlock', cost: UNLOCK_PRICES[b.dataset.ref], ref: b.dataset.ref, label: b.dataset.label }, { kind: b.dataset.kind, id: b.dataset.id })
    } else if (act === 'use') { onUse?.(b.dataset.kind, b.dataset.id); draw() }
  })
  const showErr = (msg) => {
    const el = box.querySelector('.pg-tab .pg-pass')
    if (!el) return
    let err = box.querySelector('[data-error="pass"]')
    if (!err) { err = document.createElement('div'); err.className = 'err'; err.dataset.error = 'pass'; el.after(err) }
    err.textContent = msg
  }
  // The pass's date follows the picked to-do (its due date + 1 day).
  box.addEventListener('change', (e) => {
    if (e.target.name === 'passTodo') {
      const due = e.target.selectedOptions[0]?.dataset.due
      if (due) box.querySelector('[name=passDue]').value = addDays(due < today ? today : due, 1)
      return
    }
    const li = e.target.closest('.pg-reward.editing')
    if (!li) return
    const r = store.getDoc().rewards[li.dataset.id]
    const name = li.querySelector('.rw-name').value.trim()
    const cost = Number(li.querySelector('.rw-cost').value)
    if (r && name && Number.isInteger(cost) && cost > 0) store.putReward({ ...r, name, cost })
    else draw()
  })
  box.addEventListener('submit', (e) => {
    e.preventDefault()
    const f = e.target
    const name = f.elements.rname.value.trim()
    const cost = Number(f.elements.rcost.value)
    const err = box.querySelector('[data-error="reward"]')
    if (!name) { err.textContent = 'Give it a name'; return }
    if (!Number.isInteger(cost) || cost <= 0) { err.textContent = 'Set a cost in CP (a whole number)'; return }
    store.addReward({ name, cost })
    box.querySelector('.pg-add input')?.focus()
  })
  return { close }
}

