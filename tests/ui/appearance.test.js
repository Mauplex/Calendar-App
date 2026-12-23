import {
  COLORS, SKINS, STORAGE_KEY, DEFAULT_APPEARANCE, THEME_COLORS,
  loadAppearance, saveAppearance, applyAppearance,
} from '../../src/ui/appearance.js'

const memStorage = (init = {}) => {
  const data = { ...init }
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v) },
  }
}

test('six color schemes (three to unlock), three skins, a celebration style', () => {
  expect(COLORS).toEqual(['midnight', 'paper', 'ocean', 'sunset', 'forest', 'neon'])
  expect(SKINS).toEqual(['cards', 'classic', 'minimal'])
  expect(DEFAULT_APPEARANCE).toEqual({ color: 'midnight', skin: 'cards', celebrate: 'confetti' })
  expect(STORAGE_KEY).toBe('calendar.appearance')
})

test('save then load round-trips', () => {
  const s = memStorage()
  const v = { color: 'neon', skin: 'minimal', celebrate: 'sparks' }
  expect(saveAppearance(s, v)).toEqual(v)
  expect(JSON.parse(s.data[STORAGE_KEY])).toEqual(v)
  expect(loadAppearance(s)).toEqual(v)
  // Older saved values (no celebrate) still load.
  expect(loadAppearance(memStorage({ [STORAGE_KEY]: '{"color":"paper","skin":"minimal"}' })))
    .toEqual({ color: 'paper', skin: 'minimal', celebrate: 'confetti' })
})

test('missing, broken or invalid values fall back to the defaults', () => {
  expect(loadAppearance(memStorage())).toEqual(DEFAULT_APPEARANCE)
  expect(loadAppearance(null)).toEqual(DEFAULT_APPEARANCE)
  expect(loadAppearance(memStorage({ [STORAGE_KEY]: '{not json' }))).toEqual(DEFAULT_APPEARANCE)
  expect(loadAppearance(memStorage({ [STORAGE_KEY]: 'null' }))).toEqual(DEFAULT_APPEARANCE)
  expect(loadAppearance(memStorage({ [STORAGE_KEY]: '{"color":"lava","skin":"classic","celebrate":"x"}' })))
    .toEqual({ color: 'midnight', skin: 'classic', celebrate: 'confetti' })
  expect(loadAppearance(memStorage({ [STORAGE_KEY]: '{"color":"ocean","skin":42}' })))
    .toEqual({ color: 'ocean', skin: 'cards', celebrate: 'confetti' })
  expect(saveAppearance(memStorage(), { color: 'x' })).toEqual(DEFAULT_APPEARANCE)
})

test('storage that throws is ignored', () => {
  const bad = { getItem() { throw new Error('denied') }, setItem() { throw new Error('full') } }
  expect(loadAppearance(bad)).toEqual(DEFAULT_APPEARANCE)
  expect(() => saveAppearance(bad, { color: 'paper', skin: 'cards' })).not.toThrow()
  expect(saveAppearance(bad, { color: 'paper', skin: 'cards' })).toEqual({ color: 'paper', skin: 'cards', celebrate: 'confetti' })
})

test('apply sets data-color, data-skin and the theme color', () => {
  document.head.innerHTML = '<meta name="theme-color" content="#000000">'
  applyAppearance(document, { color: 'ocean', skin: 'classic' })
  expect(document.documentElement.getAttribute('data-color')).toBe('ocean')
  expect(document.documentElement.getAttribute('data-skin')).toBe('classic')
  expect(document.querySelector('meta[name="theme-color"]').content).toBe('#0a1a24')
  applyAppearance(document, { color: 'paper', skin: 'bogus' })
  expect(document.documentElement.getAttribute('data-color')).toBe('paper')
  expect(document.documentElement.getAttribute('data-skin')).toBe('cards')
  expect(document.querySelector('meta[name="theme-color"]').content).toBe(THEME_COLORS.paper)
  expect(Object.keys(THEME_COLORS)).toEqual(COLORS)
  applyAppearance(document, { color: 'forest', skin: 'cards' })
  expect(document.querySelector('meta[name="theme-color"]').content).toBe(THEME_COLORS.forest)
})

test('apply adds a theme-color meta when there is none', () => {
  document.head.innerHTML = ''
  applyAppearance(document, { color: 'midnight', skin: 'cards' })
  expect(document.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1)
  expect(document.querySelector('meta[name="theme-color"]').content).toBe('#12161a')
})

test('every color scheme in theme.css sets the same CSS variables as Midnight (incl. --focus)', async () => {
  const { readFileSync } = await import('node:fs')
  const css = readFileSync(`${process.cwd()}/src/styles/theme.css`, 'utf8')
  const varsOf = (selector) => {
    const start = css.indexOf(`${selector} {`)
    const body = css.slice(start, css.indexOf('}', start))
    return [...body.matchAll(/--([\w-]+):/g)].map((m) => m[1]).sort()
  }
  const base = varsOf(':root')
  expect(base).toContain('focus')
  for (const c of COLORS.filter((x) => x !== 'midnight')) expect(varsOf(`:root[data-color=${c}]`)).toEqual(base)
})
