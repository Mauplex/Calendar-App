// Shared pointer-event drag helper (mouse and touch use the same code path).
//
// pick(e) returns null (not draggable) or a context object { el, hold?, ... }.
// With hold: true and holdMs set, the drag begins after a press-and-hold; moving more than
// HOLD_SLOP px first cancels it so the page can scroll. Otherwise it begins after SLOP px.
// onStart(ctx, e), onMove(ctx, dx, dy, e), onEnd(ctx, e, cancelled).
// A click that follows a real drag is swallowed.

const SLOP = 4
const HOLD_SLOP = 8
const SUPPRESS_MS = 400

// Drags under way across every attached root, so the app can hold re-renders until they end.
let activeDrags = 0
let idleCallbacks = []

export function isDragging() {
  return activeDrags > 0
}

// Runs fn once no drag is under way: at once when idle, else after the drag's onEnd.
export function afterDrag(fn) {
  if (!isDragging()) fn()
  else idleCallbacks.push(fn)
}

function dragEnded() {
  activeDrags = Math.max(0, activeDrags - 1)
  if (activeDrags > 0) return
  const fns = idleCallbacks
  idleCallbacks = []
  for (const fn of fns) {
    try { fn() } catch (err) { console.error('After-drag callback failed', err) }
  }
}

export function attachDrag(root, { pick, holdMs = 400, onStart, onMove, onEnd }) {
  let s = null
  let suppressUntil = 0

  const stop = () => {
    if (s?.timer) clearTimeout(s.timer)
    s = null
  }
  const begin = () => {
    s.active = true
    s.timer = null
    activeDrags++
    try { s.ctx.el.setPointerCapture?.(s.id) } catch { /* pointer already gone */ }
    onStart?.(s.ctx, s.last)
  }

  root.addEventListener('pointerdown', (e) => {
    if (s || e.button > 0) return
    const ctx = pick(e)
    if (!ctx) return
    s = { ctx, id: e.pointerId, x0: e.clientX, y0: e.clientY, last: e, active: false, timer: null }
    if (ctx.hold && holdMs > 0) s.timer = setTimeout(begin, holdMs)
  })

  root.addEventListener('pointermove', (e) => {
    if (!s || e.pointerId !== s.id) return
    s.last = e
    const dx = e.clientX - s.x0
    const dy = e.clientY - s.y0
    if (!s.active) {
      const dist = Math.hypot(dx, dy)
      if (s.ctx.hold && holdMs > 0) {
        if (dist > HOLD_SLOP) stop()
      } else if (dist >= SLOP) {
        begin()
        onMove?.(s.ctx, dx, dy, e)
      }
      return
    }
    onMove?.(s.ctx, dx, dy, e)
  })

  const finish = (cancelled) => (e) => {
    if (!s || e.pointerId !== s.id) return
    const { ctx, active } = s
    stop()
    if (active) {
      suppressUntil = Date.now() + SUPPRESS_MS
      try { onEnd?.(ctx, e, cancelled) } finally { dragEnded() }
    }
  }
  root.addEventListener('pointerup', finish(false))
  root.addEventListener('pointercancel', finish(true))

  // Keep the page from scrolling once a touch drag is under way.
  root.addEventListener('touchmove', (e) => { if (s?.active) e.preventDefault() }, { passive: false })
  // No context menu or text selection from the long press.
  root.addEventListener('contextmenu', (e) => { if (s) e.preventDefault() })

  root.addEventListener('click', (e) => {
    if (Date.now() < suppressUntil) {
      e.stopImmediatePropagation()
      e.preventDefault()
    }
  }, true)
}

export function inRect(r, x, y) {
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
}

// Lifts an element out of its (possibly clipping) container so it can follow the pointer.
// Returns a function that restores the element's original inline style.
export function lift(el) {
  const saved = el.style.cssText
  const r = el.getBoundingClientRect()
  Object.assign(el.style, {
    position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, right: 'auto',
    width: `${r.width}px`, height: `${r.height}px`, zIndex: '30', pointerEvents: 'none', touchAction: 'none',
  })
  el.classList.add('dragging')
  return () => {
    el.style.cssText = saved
    el.classList.remove('dragging')
  }
}
