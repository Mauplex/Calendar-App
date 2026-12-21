// Picks the largest font size (in pt) at which a cell's content fits.
// If even minPt does not fit, returns minPt with grow: true (the row gets taller).
export function fitCell(measure, available, { maxPt = 9, minPt = 7, step = 0.5 } = {}) {
  for (let pt = maxPt; pt > minPt; pt -= step) {
    if (measure(pt) <= available) return { pt, grow: false }
  }
  return { pt: minPt, grow: measure(minPt) > available }
}

// Row heights from measured needs. Each row gets its need (plus a small
// tolerance for integer rounding) and an equal share of any leftover, so a month
// that fits fills the page. fits: false means the rows must take their needs
// and flow onto more pages.
export function allocateRows(needs, available, tolerance = 2) {
  const padded = needs.map((n) => n + tolerance)
  const total = padded.reduce((a, b) => a + b, 0)
  if (total > available) return { heights: padded, fits: false }
  const extra = (available - total) / needs.length
  return { heights: padded.map((h) => h + extra), fits: true }
}

// Steps down the font of the neediest row(s) that are still above minPt.
// Returns the new sizes, or null when nothing can shrink further.
export function shrinkStep(needs, pts, { minPt = 7, step = 0.5 } = {}) {
  const open = needs.map((n, i) => i).filter((i) => pts[i] > minPt)
  if (open.length === 0) return null
  const top = Math.max(...open.map((i) => needs[i]))
  return pts.map((p, i) => (open.includes(i) && needs[i] === top ? Math.max(minPt, p - step) : p))
}
