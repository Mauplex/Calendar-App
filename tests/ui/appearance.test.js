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

test('three color schemes and three skins', () => {
  expect(COLORS).toEqual(['midnight', 'paper', 'ocean'])
  expect(SKINS).toEqual(['cards', 'classic', 'minimal'])
  expect(DEFAULT_APPEARANCE).toEqual({ color: 'midnight', skin: 'cards' })
  expect(STORAGE_KEY).toBe('calendar.appearance')
})

test('save then load round-trips', () => {
  const s = memStorage()
  expect(saveAppearance(s, { color: 'paper', skin: 'minimal' })).toEqual({ color: 'paper', skin: 'minimal' })
  expect(JSON.parse(s.data[STORAGE_KEY])).toEqual({ color: 'paper', skin: 'minimal' })
  expect(loadAppearance(s)).toEqual({ color: 'paper', skin: 'minimal' })
})

test('missing, broken or invalid values fall back to the defaults', () => {
  expect(loadAppearance(memStorage())).toEqual(DEFAULT_APPEARANCE)
  expect(loadAppearance(null)).toEqual(DEFAULT_APPEARANCE)
  expect(loadAppearance(memStorage({ [STORAGE_KEY]: '{not json' }))).toEqual(DEFAULT_APPEARANCE)
  expect(loadAppearance(memStorage({ [STORAGE_KEY]: 'null' }))).toEqual(DEFAULT_APPEARANCE)
  expect(loadAppearance(memStorage({ [STORAGE_KEY]: '{"color":"neon","skin":"classic"}' })))
    .toEqual({ color: 'midnight', skin: 'classic' })
  expect(loadAppearance(memStorage({ [STORAGE_KEY]: '{"color":"ocean","skin":42}' })))
    .toEqual({ color: 'ocean', skin: 'cards' })
  expect(saveAppearance(memStorage(), { color: 'x' })).toEqual(DEFAULT_APPEARANCE)
})

test('storage that throws is ignored', () => {
  const bad = { getItem() { throw new Error('denied') }, setItem() { throw new Error('full') } }
  expect(loadAppearance(bad)).toEqual(DEFAULT_APPEARANCE)
  expect(() => saveAppearance(bad, { color: 'paper', skin: 'cards' })).not.toThrow()
  expect(saveAppearance(bad, { color: 'paper', skin: 'cards' })).toEqual({ color: 'paper', skin: 'cards' })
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
  expect(THEME_COLORS).toEqual({ midnight: '#12161a', paper: '#f4f1ea', ocean: '#0a1a24' })
})

test('apply adds a theme-color meta when there is none', () => {
  document.head.innerHTML = ''
  applyAppearance(document, { color: 'midnight', skin: 'cards' })
  expect(document.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1)
  expect(document.querySelector('meta[name="theme-color"]').content).toBe('#12161a')
})
