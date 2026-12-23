const DOWNLOAD_URL = 'https://content.dropboxapi.com/2/files/download'
const UPLOAD_URL = 'https://content.dropboxapi.com/2/files/upload'
const PATH = '/calendar.json'

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

// Only a rejected fetch is a network failure. Anything else that throws is a bug or a bad
// response and must not be reported as "offline".
export class NetworkError extends Error {
  constructor(cause) {
    super(`Network request failed: ${cause?.message ?? cause}`)
    this.name = 'NetworkError'
    this.isNetworkError = true
    this.cause = cause
  }
}

export function networkFetch(fetchFn) {
  return async (...args) => {
    try {
      return await fetchFn(...args)
    } catch (e) {
      throw new NetworkError(e)
    }
  }
}

const httpError = (what, status, detail = '') => {
  const err = new Error(`Dropbox ${what} failed (${status})${detail}`)
  err.status = status
  return err
}

// Every item must be an object whose id matches its key and which has a finite updatedAt,
// otherwise merge would throw or a broken item would be saved and uploaded.
function validCollection(col) {
  return Object.entries(col).every(
    ([key, item]) => isObject(item) && item.id === key && Number.isFinite(item.updatedAt),
  )
}

// A remote doc is only trusted (merged, or replacing anything) when it has the exact shape
// we write. Every collection after todos and events is optional: older files lack them (merge
// treats a missing collection as empty).
const OPTIONAL = ['exceptions', 'routines', 'habits', 'habitChecks', 'rewards', 'ledger']
function isValidDoc(doc) {
  return isObject(doc) && doc.version === 1 && isObject(doc.todos) && isObject(doc.events) &&
    OPTIONAL.every((k) => doc[k] === undefined || isObject(doc[k])) &&
    [doc.todos, doc.events, ...OPTIONAL.map((k) => doc[k] ?? {})].every(validCollection)
}

// -> { doc, rev } | { missing: true }. Throws Error('corrupt remote') for an unreadable,
// empty or wrongly shaped file, so the caller never uploads over it.
export async function downloadDoc(token, fetchFn = fetch) {
  const res = await networkFetch(fetchFn)(DOWNLOAD_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Dropbox-API-Arg': JSON.stringify({ path: PATH }) },
  })
  if (res.status === 409) {
    const body = await res.text()
    if (body.includes('path/not_found')) return { missing: true }
    throw httpError('download', 409, `: ${body.slice(0, 200)}`)
  }
  if (!res.ok) throw httpError('download', res.status)
  let rev
  try { rev = JSON.parse(res.headers.get('Dropbox-API-Result')).rev } catch { rev = undefined }
  if (typeof rev !== 'string' || rev === '') throw new Error('Unexpected Dropbox download response')
  let doc
  try { doc = JSON.parse(await res.text()) } catch { throw new Error('corrupt remote') }
  if (!isValidDoc(doc)) throw new Error('corrupt remote')
  return { doc, rev }
}

// -> { rev } | { conflict: true } (the file changed, or already exists, since we downloaded).
export async function uploadDoc(token, doc, rev, fetchFn = fetch) {
  const arg = {
    path: PATH,
    mode: rev === null ? 'add' : { '.tag': 'update', update: rev },
    autorename: false,
    mute: true,
  }
  const res = await networkFetch(fetchFn)(UPLOAD_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Dropbox-API-Arg': JSON.stringify(arg),
      'Content-Type': 'application/octet-stream',
    },
    body: JSON.stringify(doc),
  })
  if (res.status === 409) return { conflict: true }
  if (!res.ok) throw httpError('upload', res.status)
  const data = await res.json()
  if (typeof data?.rev !== 'string') throw new Error('Unexpected Dropbox upload response')
  return { rev: data.rev }
}
