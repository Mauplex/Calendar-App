import { flashXp, celebrate, CELEBRATIONS } from '../../src/ui/celebrate.js'

afterEach(() => { document.body.innerHTML = '' })

test('flashXp shows the text and the bonus line, kept clear of the screen edge, and removes itself', () => {
  vi.useFakeTimers()
  const el = flashXp('+45 XP', { x: 5, y: 300, sub: 'Early +25%' })
  expect(el.querySelector('b').textContent).toBe('+45 XP')
  expect(el.querySelector('small').textContent).toBe('Early +25%')
  expect(parseFloat(el.style.left)).toBeGreaterThanOrEqual(110)
  expect(el.getAttribute('role')).toBe('status')
  vi.advanceTimersByTime(2000)
  expect(document.querySelector('.xp-fly')).toBeNull()
  vi.useRealTimers()
})

test('celebrate draws particles for each style; none with reduced motion', () => {
  for (const style of CELEBRATIONS) {
    const layer = celebrate(style, { x: 100, y: 100 })
    expect(layer.querySelectorAll('i').length).toBeGreaterThan(10)
  }
  const mm = window.matchMedia
  window.matchMedia = (q) => ({ matches: q.includes('reduce'), addEventListener() {}, removeEventListener() {} })
  expect(celebrate('confetti')).toBeNull()
  expect(flashXp('+1 XP').className).toContain('still')
  window.matchMedia = mm
})
