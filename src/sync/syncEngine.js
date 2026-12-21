import { mergeDocs } from './merge.js'
import { getAccessToken, signOut, AUTH_KEY, WAS_CONNECTED_KEY } from './dropboxAuth.js'
import { downloadDoc, uploadDoc, networkFetch } from './dropboxFile.js'

export const STATUS_LABELS = {
  synced: 'Synced',
  syncing: 'Syncing…',
  offline: 'Offline – changes saved here',
  reconnect: 'Reconnect Dropbox',
  error: 'Sync error – your data is safe on this device',
  'not-connected': 'Connect Dropbox',
  'save-error': "Couldn't save on this device",
}

// Shorter labels for the phone header, so the title keeps its room.
export const SHORT_STATUS_LABELS = {
  synced: 'Synced',
  syncing: 'Syncing…',
  offline: 'Offline',
  reconnect: 'Reconnect',
  error: 'Sync error',
  'not-connected': 'Connect Dropbox',
  'save-error': "Can't save",
}

const MAX_ATTEMPTS = 3
const DEBOUNCE_MS = 3000
const REV_KEY = 'remoteRev'

class NeedsReconnect extends Error {}

export function createSyncEngine({ store, db, fetchFn = fetch, onStatus = () => {} }) {
  const netFetch = networkFetch(fetchFn)
  let status = null
  let wasConnected = false // auth existed earlier in this session
  let running = null
  let queued = false
  let applying = false // true while we call replaceDoc ourselves
  let disconnecting = false // syncs requested during a disconnect do nothing

  const setStatus = (next) => {
    if (next === status) return
    status = next
    try { onStatus(next) } catch (e) { console.error('Status listener failed', e) }
  }

  async function syncOnce() {
    // Token first, so a never-connected device says "Connect Dropbox" even when offline.
    let token = await getAccessToken(db, netFetch)
    if (!token) {
      const flagged = wasConnected || (await db.getKv(WAS_CONNECTED_KEY)) === true
      setStatus(flagged ? 'reconnect' : 'not-connected')
      return
    }
    wasConnected = true
    if ((await db.getKv(WAS_CONNECTED_KEY)) !== true) await db.setKv(WAS_CONNECTED_KEY, true)
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { setStatus('offline'); return }
    setStatus('syncing')

    // On a 401, force one token refresh and retry the call once.
    let refreshed = false
    const authed = async (call) => {
      try {
        return await call(token)
      } catch (e) {
        if (e?.status !== 401 || refreshed) throw e
        refreshed = true
        const auth = await db.getKv(AUTH_KEY)
        if (auth) await db.setKv(AUTH_KEY, { ...auth, expiresAt: 0 })
        token = await getAccessToken(db, netFetch)
        if (!token) throw new NeedsReconnect()
        return call(token)
      }
    }

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const remote = await authed((t) => downloadDoc(t, netFetch)) // throws 'corrupt remote': nothing is uploaded
      // getDoc, merge and replaceDoc run with no await between, so no local edit is lost.
      const local = store.getDoc()
      const merged = remote.missing ? local : mergeDocs(local, remote.doc)
      const mergedJson = JSON.stringify(merged)
      if (mergedJson !== JSON.stringify(local)) {
        applying = true
        try { store.replaceDoc(merged) } finally { applying = false }
      }
      if (!remote.missing && mergedJson === JSON.stringify(remote.doc)) {
        await db.setKv(REV_KEY, remote.rev) // remote already has everything: no upload needed
        setStatus('synced')
        return
      }
      const up = await authed((t) => uploadDoc(t, merged, remote.missing ? null : remote.rev, netFetch))
      if (up.conflict) continue
      await db.setKv(REV_KEY, up.rev)
      setStatus('synced')
      return
    }
    throw new Error('sync conflict: gave up after repeated conflicts')
  }

  async function runSafely() {
    try {
      await syncOnce()
    } catch (e) {
      if (e instanceof NeedsReconnect) setStatus('reconnect')
      else if (e?.isNetworkError) setStatus('offline')
      else {
        console.error('Dropbox sync failed', e)
        setStatus('error')
      }
    }
  }

  // Never rejects. One sync at a time; a request during a sync queues exactly one more.
  function syncNow() {
    if (disconnecting) return Promise.resolve()
    if (running) {
      queued = true
      return running
    }
    running = (async () => {
      try {
        do {
          queued = false
          await runSafely()
        } while (queued)
      } finally {
        running = null
      }
    })()
    return running
  }

  function start() {
    let timer = null
    const trigger = () => { syncNow() }
    const onChange = () => {
      try {
        if (applying) return
        clearTimeout(timer)
        timer = setTimeout(trigger, DEBOUNCE_MS)
      } catch (e) { console.error('Sync scheduling failed', e) }
    }
    const onVisible = () => { if (document.visibilityState === 'visible') trigger() }
    const unsubscribe = store.subscribe(onChange)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', trigger)
    trigger()
    return () => {
      clearTimeout(timer)
      unsubscribe()
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', trigger)
    }
  }

  // Signs out of Dropbox once any running sync is done (so a token refresh can't undo it).
  // The data stays on this device.
  async function disconnect() {
    disconnecting = true
    try {
      while (running) await running
      await signOut(db)
      wasConnected = false
      setStatus('not-connected')
    } finally {
      disconnecting = false
    }
  }

  return { syncNow, start, disconnect }
}
