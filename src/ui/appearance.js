// Color scheme and skin (layout), saved per device. index.html has a tiny inline copy of
// loadAppearance + applyAppearance so the page never flashes the wrong colors: keep them in step.

import { CELEBRATIONS } from './celebrate.js'

// Sunset, Forest and Neon are unlocked with Commitment Points (ledger 'unlock' 'color:<id>').
export const COLORS = ['midnight', 'paper', 'ocean', 'sunset', 'forest', 'neon']
export const FREE_COLORS = ['midnight', 'paper', 'ocean']
export const SKINS = ['cards', 'classic', 'minimal']
export const COLOR_LABELS = { midnight: 'Midnight', paper: 'Paper', ocean: 'Ocean', sunset: 'Sunset', forest: 'Forest', neon: 'Neon' }
export const COLOR_DESCS = {
  midnight: 'Calm charcoal', paper: 'Warm light planner', ocean: 'Deep blue and aqua',
  sunset: 'Warm coral and peach', forest: 'Deep green and moss', neon: 'Near-black, magenta and cyan',
}
export const SKIN_LABELS = { cards: 'Cards', classic: 'Classic grid', minimal: 'Minimal' }
// <meta name="theme-color"> for each scheme: its page background.
export const THEME_COLORS = {
  midnight: '#12161a', paper: '#f4f1ea', ocean: '#0a1a24', sunset: '#1f1416', forest: '#0f1a14', neon: '#0a0a10',
}
export const STORAGE_KEY = 'calendar.appearance'
export const DEFAULT_APPEARANCE = Object.freeze({ color: 'midnight', skin: 'cards', celebrate: 'confetti' })

export const colorRef = (id) => `color:${id}`
export const celebrateRef = (id) => `celebrate:${id}`

// Any value in, a valid { color, skin, celebrate } out (unknown parts fall back to the defaults).
export function normalizeAppearance(a) {
  const color = COLORS.includes(a?.color) ? a.color : DEFAULT_APPEARANCE.color
  const skin = SKINS.includes(a?.skin) ? a.skin : DEFAULT_APPEARANCE.skin
  const celebrate = CELEBRATIONS.includes(a?.celebrate) ? a.celebrate : DEFAULT_APPEARANCE.celebrate
  return { color, skin, celebrate }
}

export function loadAppearance(storage) {
  try {
    const raw = storage?.getItem(STORAGE_KEY)
    return normalizeAppearance(raw ? JSON.parse(raw) : null)
  } catch {
    return { ...DEFAULT_APPEARANCE }
  }
}

// Returns the normalized value that was (or would have been) saved.
export function saveAppearance(storage, a) {
  const value = normalizeAppearance(a)
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(value))
  } catch {
    // Private mode or storage full: the choice still applies until the page closes.
  }
  return value
}

// Sets data-color / data-skin on <html> and the browser's theme color.
export function applyAppearance(doc, a) {
  const value = normalizeAppearance(a)
  const root = doc.documentElement
  root.setAttribute('data-color', value.color)
  root.setAttribute('data-skin', value.skin)
  let meta = doc.querySelector('meta[name="theme-color"]')
  if (!meta) {
    meta = doc.createElement('meta')
    meta.setAttribute('name', 'theme-color')
    doc.head.appendChild(meta)
  }
  meta.setAttribute('content', THEME_COLORS[value.color])
  return value
}
