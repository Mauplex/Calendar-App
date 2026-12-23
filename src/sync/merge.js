const COLLECTIONS = ['todos', 'events', 'exceptions', 'routines', 'habits', 'habitChecks', 'rewards', 'ledger']

// Newer updatedAt wins. On a tie, the item whose JSON sorts higher wins,
// so mergeDocs(a, b) and mergeDocs(b, a) always agree.
function pickItem(x, y) {
  if (x.updatedAt !== y.updatedAt) return x.updatedAt > y.updatedAt ? x : y
  return JSON.stringify(x) >= JSON.stringify(y) ? x : y
}

function mergeCollection(a = {}, b = {}) {
  const out = {}
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (!(id in a)) out[id] = b[id]
    else if (!(id in b)) out[id] = a[id]
    else out[id] = pickItem(a[id], b[id])
  }
  return out
}

// Pure: returns a new doc and never mutates a or b.
// A missing collection in either input is treated as empty.
export function mergeDocs(a, b) {
  const merged = { version: 1 }
  for (const key of COLLECTIONS) {
    merged[key] = mergeCollection(a[key], b[key])
  }
  return merged
}
