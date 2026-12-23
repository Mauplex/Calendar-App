// Lightweight celebrations: plain DOM + CSS animations, no libraries. Every element removes
// itself. With prefers-reduced-motion only the text shows (no particles, no movement).

export const CELEBRATIONS = ['confetti', 'sparks', 'fireworks']
export const CELEBRATION_LABELS = { confetti: 'Confetti', sparks: 'Sparks', fireworks: 'Fireworks' }
// Commitment Points to unlock each style (Confetti is free).
export const CELEBRATION_PRICES = { confetti: 0, sparks: 300, fireworks: 600 }

const LIFE_MS = 1600
const COLORS = ['var(--focus)', 'var(--acc)', '#f5b942', '#ff7a8a', '#5fd38d']

const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

const centre = () => ({ x: (window.innerWidth || 800) / 2, y: (window.innerHeight || 600) / 3 })

function layer() {
  const el = document.createElement('div')
  el.className = 'fx-layer'
  el.setAttribute('aria-hidden', 'true')
  document.body.appendChild(el)
  setTimeout(() => el.remove(), LIFE_MS + 200)
  return el
}

// "+45 XP" rising from a point (the checkbox that was tapped), with an optional small line
// of bonuses under it.
export function flashXp(text, { x, y, sub } = {}) {
  const w = window.innerWidth || 800
  // Kept clear of the screen edges so the bonus line is never cut off.
  const at = x === undefined ? centre() : { x: Math.min(Math.max(x, 110), Math.max(110, w - 110)), y: Math.max(y, 60) }
  const el = document.createElement('div')
  el.className = `xp-fly${reducedMotion() ? ' still' : ''}`
  el.setAttribute('role', 'status')
  el.style.left = `${at.x}px`
  el.style.top = `${at.y}px`
  el.innerHTML = '<b></b>' + (sub ? '<small></small>' : '')
  el.querySelector('b').textContent = text
  if (sub) el.querySelector('small').textContent = sub
  document.body.appendChild(el)
  setTimeout(() => el.remove(), LIFE_MS)
  return el
}

function particle(parent, cls, x, y, vars) {
  const p = document.createElement('i')
  p.className = cls
  p.style.left = `${x}px`
  p.style.top = `${y}px`
  for (const [k, v] of Object.entries(vars)) p.style.setProperty(k, v)
  parent.appendChild(p)
}

const rand = (a, b) => a + Math.random() * (b - a)

// A burst in the chosen style at a point (default: upper middle of the screen).
export function celebrate(style = 'confetti', at = centre()) {
  if (reducedMotion()) return null
  const root = layer()
  const kind = CELEBRATIONS.includes(style) ? style : 'confetti'
  if (kind === 'confetti') {
    for (let i = 0; i < 28; i++) {
      particle(root, 'fx-confetti', at.x, at.y, {
        '--dx': `${rand(-160, 160)}px`, '--dy': `${rand(60, 260)}px`, '--rot': `${rand(-540, 540)}deg`,
        '--c': COLORS[i % COLORS.length], '--d': `${rand(0, 120)}ms`,
      })
    }
  } else if (kind === 'sparks') {
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2
      const r = rand(60, 120)
      particle(root, 'fx-spark', at.x, at.y, {
        '--dx': `${Math.cos(a) * r}px`, '--dy': `${Math.sin(a) * r}px`, '--ang': `${(a * 180) / Math.PI}deg`,
        '--c': COLORS[i % 2 ? 1 : 2], '--d': `${rand(0, 80)}ms`,
      })
    }
  } else {
    // Fireworks: three shells bursting around the point, one after another.
    for (let s = 0; s < 3; s++) {
      const cx = at.x + rand(-120, 120)
      const cy = at.y + rand(-50, 40)
      const c = COLORS[(s * 2) % COLORS.length]
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2
        particle(root, 'fx-firework', cx, cy, {
          '--dx': `${Math.cos(a) * 90}px`, '--dy': `${Math.sin(a) * 90}px`, '--c': c, '--d': `${s * 260}ms`,
        })
      }
    }
  }
  return root
}
