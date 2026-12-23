import { createStore, emptyDoc } from '../../src/model/store.js'
import { createSyncEngine, STATUS_LABELS } from '../../src/sync/syncEngine.js'
import { downloadDoc, uploadDoc } from '../../src/sync/dropboxFile.js'
import { signOut } from '../../src/sync/dropboxAuth.js'

const todo = (id, name, updatedAt) => ({
  id, name, hours: 1, due: '2026-12-25', planned: '2026-12-21', start: null, done: false, updatedAt,
})
const docWith = (...todos) => ({ ...emptyDoc(), todos: Object.fromEntries(todos.map((t) => [t.id, t])) })

function memDb(initial = {}) {
  const kv = new Map(Object.entries(initial))
  return {
    kv,
    getKv: async (k) => kv.get(k),
    setKv: async (k, v) => { if (v === undefined) kv.delete(k); else kv.set(k, v) },
  }
}
const authedDb = (extra = {}) =>
  memDb({ dropboxAuth: { accessToken: 'TOKEN', refreshToken: 'R', expiresAt: Date.now() + 3_600_000 }, ...extra })

// A fake Dropbox: a stub fetchFn holding { body, rev }.
function fakeDropbox({ body = null } = {}) {
  const fake = {
    body, rev: body === null ? null : 1, calls: [], uploads: 0, beforeUpload: null,
    fetchFn: async (url, init = {}) => {
      const arg = JSON.parse(init.headers?.['Dropbox-API-Arg'] ?? '{}')
      fake.calls.push({ url, init, arg })
      const res = (status, text, headers = {}) => ({
        status, ok: status >= 200 && status < 300,
        headers: { get: (k) => headers[k] ?? null },
        text: async () => text, json: async () => JSON.parse(text),
      })
      if (url === 'https://content.dropboxapi.com/2/files/download') {
        if (fake.body === null) return res(409, '{"error_summary":"path/not_found/.."}')
        return res(200, fake.body, { 'Dropbox-API-Result': JSON.stringify({ rev: String(fake.rev) }) })
      }
      if (url === 'https://content.dropboxapi.com/2/files/upload') {
        fake.uploads++
        fake.beforeUpload?.(fake)
        const conflict = arg.mode === 'add' ? fake.body !== null : String(fake.rev) !== arg.mode.update
        if (conflict) return res(409, '{"error_summary":"path/conflict/file/.."}')
        fake.body = init.body
        fake.rev = (fake.rev ?? 0) + 1
        return res(200, JSON.stringify({ rev: String(fake.rev) }))
      }
      throw new Error(`unexpected url ${url}`)
    },
  }
  return fake
}

const setup = ({ local = emptyDoc(), remote = null, db = authedDb() } = {}) => {
  const store = createStore(local)
  const fake = fakeDropbox({ body: remote === null ? null : typeof remote === 'string' ? remote : JSON.stringify(remote) })
  const statuses = []
  const engine = createSyncEngine({ store, db, fetchFn: fake.fetchFn, onStatus: (s) => statuses.push(s) })
  return { store, fake, db, engine, statuses, last: () => statuses.at(-1) }
}

let errSpy
beforeEach(() => { errSpy = vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

test('missing remote file: uploads local doc and ends synced', async () => {
  const local = docWith(todo('y', 'Local', 5))
  const { fake, engine, last, statuses } = setup({ local })
  await engine.syncNow()
  expect(JSON.parse(fake.body)).toEqual(local)
  expect(fake.calls.at(-1).arg).toEqual({ path: '/calendar.json', mode: 'add', autorename: false, mute: true })
  expect(statuses).toEqual(['syncing', 'synced'])
  expect(last()).toBe('synced')
})

test('remote newer edit to x and local new y: both end up in store and remote', async () => {
  const remote = docWith(todo('x', 'X remote', 20))
  const local = docWith(todo('x', 'X old', 10), todo('y', 'Y', 15))
  const { store, fake, engine, db, last } = setup({ local, remote })
  await engine.syncNow()
  for (const doc of [store.getDoc(), JSON.parse(fake.body)]) {
    expect(doc.todos.x.name).toBe('X remote')
    expect(doc.todos.y.name).toBe('Y')
  }
  expect(fake.calls.at(-1).arg.mode).toEqual({ '.tag': 'update', update: '1' })
  expect(await db.getKv('remoteRev')).toBe('2')
  expect(last()).toBe('synced')
})

test('upload conflict on first try, success on second: result has both sides', async () => {
  const local = docWith(todo('y', 'Y', 15))
  const remote = docWith(todo('x', 'X', 10))
  const { store, fake, engine, last } = setup({ local, remote })
  fake.beforeUpload = (f) => {
    if (f.uploads !== 1) return
    // Another device writes z between our download and upload.
    f.body = JSON.stringify(docWith(todo('x', 'X', 10), todo('z', 'Z', 30)))
    f.rev += 1
  }
  await engine.syncNow()
  expect(fake.uploads).toBe(2)
  for (const doc of [store.getDoc(), JSON.parse(fake.body)]) {
    expect(Object.keys(doc.todos).sort()).toEqual(['x', 'y', 'z'])
  }
  expect(last()).toBe('synced')
})

test('three conflicts in a row: error status, nothing lost locally', async () => {
  const local = docWith(todo('y', 'Y', 15))
  const { store, fake, engine, last } = setup({ local, remote: docWith(todo('x', 'X', 10)) })
  fake.beforeUpload = (f) => { f.rev += 1 }
  await engine.syncNow()
  expect(fake.uploads).toBe(3)
  expect(last()).toBe('error')
  expect(errSpy).toHaveBeenCalled()
  expect(Object.keys(store.getDoc().todos).sort()).toEqual(['x', 'y']) // merged remote content kept, y never lost
})

test('corrupt remote JSON: error status, remote and local untouched, no upload', async () => {
  const local = docWith(todo('y', 'Y', 15))
  const { store, fake, engine, last } = setup({ local, remote: '{oops' })
  await engine.syncNow()
  expect(last()).toBe('error')
  expect(errSpy).toHaveBeenCalled()
  expect(fake.body).toBe('{oops')
  expect(fake.uploads).toBe(0)
  expect(store.getDoc()).toBe(local)
})

test.each([
  ['empty file', ''],
  ['wrong version', JSON.stringify({ version: 2, todos: {}, events: {} })],
  ['todos is an array', JSON.stringify({ version: 1, todos: [], events: {} })],
  ['events missing', JSON.stringify({ version: 1, todos: {} })],
  ['null', 'null'],
  ['array', '[]'],
  ['null item', JSON.stringify({ version: 1, todos: { x: null }, events: {} })],
  ['mismatched id', JSON.stringify({ version: 1, todos: { x: { id: 'other', updatedAt: 5 } }, events: {} })],
  ['missing updatedAt', JSON.stringify({ version: 1, todos: {}, events: { e: { id: 'e' } } })],
  ['non-finite updatedAt', JSON.stringify({ version: 1, todos: {}, events: {}, exceptions: { q: { id: 'q', updatedAt: 'now' } } })],
  ['routines is an array', JSON.stringify({ version: 1, todos: {}, events: {}, routines: [] })],
  ['bad routine item', JSON.stringify({ version: 1, todos: {}, events: {}, routines: { r: { id: 'other', updatedAt: 1 } } })],
  ['habits is an array', JSON.stringify({ version: 1, todos: {}, events: {}, habits: [] })],
  ['bad habit check', JSON.stringify({ version: 1, todos: {}, events: {}, habitChecks: { 'a@2026-12-23': { id: 'x', updatedAt: 1 } } })],
  ['bad reward', JSON.stringify({ version: 1, todos: {}, events: {}, rewards: { r: { id: 'r' } } })],
  ['ledger is null', JSON.stringify({ version: 1, todos: {}, events: {}, ledger: null })],
])('invalid remote shape (%s): error, never uploads, local unchanged', async (_n, body) => {
  const local = docWith(todo('y', 'Y', 15))
  const { store, fake, engine, last } = setup({ local, remote: body })
  await engine.syncNow()
  expect(last()).toBe('error')
  expect(errSpy).toHaveBeenCalled()
  expect(fake.uploads).toBe(0)
  expect(fake.body).toBe(body)
  expect(store.getDoc()).toBe(local)
})

test('remote with routines is valid and they are kept', async () => {
  const routines = { r: { id: 'r', name: 'Review notes', hours: 0.5, repeat: { kind: 'daily', days: [] }, from: '2026-12-20', until: null, auto: true, updatedAt: 3 } }
  const { store, engine, last } = setup({ remote: JSON.stringify({ version: 1, todos: {}, events: {}, exceptions: {}, routines }) })
  await engine.syncNow()
  expect(last()).toBe('synced')
  expect(store.getDoc().routines).toEqual(routines)
})

test('remote with habits, checks, rewards and ledger is valid and they are kept', async () => {
  const extra = {
    habits: { h: { id: 'h', name: 'Stretch', part: 'morning', order: 0, updatedAt: 2 } },
    habitChecks: { 'h@2026-12-23': { id: 'h@2026-12-23', habitId: 'h', date: '2026-12-23', done: true, updatedAt: 2 } },
    rewards: { r: { id: 'r', name: 'Movie', cost: 100, updatedAt: 2 } },
    ledger: { l: { id: 'l', kind: 'reward', cost: 100, at: '2026-12-23', ref: 'r', updatedAt: 2 } },
  }
  const { store, engine, last } = setup({ remote: JSON.stringify({ version: 1, todos: {}, events: {}, ...extra }) })
  await engine.syncNow()
  expect(last()).toBe('synced')
  expect(store.getDoc()).toMatchObject(extra)
})

test('remote without exceptions is valid (exceptions optional)', async () => {
  const { fake, engine, last } = setup({ remote: JSON.stringify({ version: 1, todos: {}, events: {} }) })
  await engine.syncNow()
  expect(last()).toBe('synced')
  expect(fake.uploads).toBe(1)
})

test('fetch rejecting with TypeError: offline, local unchanged', async () => {
  const local = docWith(todo('y', 'Y', 15))
  const store = createStore(local)
  const statuses = []
  const engine = createSyncEngine({
    store, db: authedDb(), onStatus: (s) => statuses.push(s),
    fetchFn: async () => { throw new TypeError('Failed to fetch') },
  })
  await engine.syncNow()
  expect(statuses.at(-1)).toBe('offline')
  expect(store.getDoc()).toBe(local)
})

test('navigator.onLine === false: offline without hitting the network', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const { fake, engine, last } = setup()
  await engine.syncNow()
  expect(last()).toBe('offline')
  expect(fake.calls).toEqual([])
})

test('a server error (5xx) is an error status, not offline', async () => {
  const store = createStore(emptyDoc())
  const statuses = []
  const engine = createSyncEngine({
    store, db: authedDb(), onStatus: (s) => statuses.push(s),
    fetchFn: async () => ({ ok: false, status: 503, headers: { get: () => null }, text: async () => 'down' }),
  })
  await engine.syncNow()
  expect(statuses.at(-1)).toBe('error')
  expect(errSpy).toHaveBeenCalled()
})

test('offline error from the token refresh is offline', async () => {
  const db = memDb({ dropboxAuth: { accessToken: 'A', refreshToken: 'R', expiresAt: 0 } })
  const store = createStore(emptyDoc())
  const statuses = []
  const engine = createSyncEngine({
    store, db, onStatus: (s) => statuses.push(s),
    fetchFn: async () => { throw new TypeError('Failed to fetch') },
  })
  await engine.syncNow()
  expect(statuses.at(-1)).toBe('offline')
})

test('null remote item with the same id in local: error (not offline), nothing uploaded or changed', async () => {
  const local = docWith(todo('x', 'X', 10))
  const { store, fake, engine, last } = setup({ local, remote: '{"version":1,"todos":{"x":null},"events":{}}' })
  await engine.syncNow()
  expect(last()).toBe('error')
  expect(fake.uploads).toBe(0)
  expect(store.getDoc()).toBe(local)
})

test('a bug-type TypeError (broken fetch response) is error, not offline', async () => {
  const local = docWith(todo('y', 'Y', 15))
  const store = createStore(local)
  const statuses = []
  const engine = createSyncEngine({
    store, db: authedDb(), onStatus: (s) => statuses.push(s),
    fetchFn: async () => undefined, // resolves to a broken response; res.status throws TypeError
  })
  await engine.syncNow()
  expect(statuses.at(-1)).toBe('error')
  expect(errSpy).toHaveBeenCalled()
  expect(store.getDoc()).toBe(local)
})

test('401 on download: forces one token refresh, retries and syncs', async () => {
  const db = authedDb()
  const { fake } = setup({ db })
  const inner = fake.fetchFn
  let first = true
  let refreshes = 0
  fake.fetchFn = async (url, init) => {
    if (url === 'https://api.dropboxapi.com/oauth2/token') {
      refreshes++
      return { ok: true, status: 200, json: async () => ({ access_token: 'NEW', expires_in: 14400 }) }
    }
    if (first && url.endsWith('/download')) {
      first = false
      return { ok: false, status: 401, headers: { get: () => null }, text: async () => 'expired' }
    }
    return inner(url, init)
  }
  const eng = createSyncEngine({ store: createStore(emptyDoc()), db, fetchFn: fake.fetchFn, onStatus: () => {} })
  await eng.syncNow()
  expect(refreshes).toBe(1)
  expect(db.kv.get('dropboxAuth').accessToken).toBe('NEW')
  expect(fake.calls.at(-1).init.headers.Authorization).toBe('Bearer NEW')
  expect(fake.uploads).toBe(1)
})

test('401 then refresh rejected (400): auth cleared, status reconnect', async () => {
  const db = authedDb()
  const store = createStore(emptyDoc())
  const statuses = []
  const engine = createSyncEngine({
    store, db, onStatus: (s) => statuses.push(s),
    fetchFn: async (url) => url.includes('oauth2/token')
      ? { ok: false, status: 400, json: async () => ({}) }
      : { ok: false, status: 401, headers: { get: () => null }, text: async () => '' },
  })
  await engine.syncNow()
  expect(statuses.at(-1)).toBe('reconnect')
  expect(db.kv.has('dropboxAuth')).toBe(false)
})

test('401 persisting after one refresh is an error (no loop)', async () => {
  const db = authedDb()
  let tokenCalls = 0
  const engine = createSyncEngine({
    store: createStore(emptyDoc()), db, onStatus: () => {},
    fetchFn: async (url) => {
      if (url.includes('oauth2/token')) { tokenCalls++; return { ok: true, status: 200, json: async () => ({ access_token: 'N', expires_in: 14400 }) } }
      return { ok: false, status: 401, headers: { get: () => null }, text: async () => '' }
    },
  })
  await engine.syncNow()
  expect(tokenCalls).toBe(1)
  expect(errSpy).toHaveBeenCalled()
})

test('no-change sync makes no upload call but saves rev and is synced', async () => {
  const doc = docWith(todo('x', 'X', 10))
  const { fake, engine, db, last } = setup({ local: doc, remote: doc })
  await engine.syncNow()
  expect(fake.uploads).toBe(0)
  expect(await db.getKv('remoteRev')).toBe('1')
  expect(last()).toBe('synced')
})

test('never connected and offline: still Connect Dropbox', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const { engine, last } = setup({ db: memDb() })
  await engine.syncNow()
  expect(last()).toBe('not-connected')
})

test('never connected: not-connected, no network calls', async () => {
  const { fake, engine, last } = setup({ db: memDb() })
  await engine.syncNow()
  expect(last()).toBe('not-connected')
  expect(fake.calls).toEqual([])
})

test('kv flag dropboxWasConnected with no auth: reconnect', async () => {
  const { engine, last } = setup({ db: memDb({ dropboxWasConnected: true }) })
  await engine.syncNow()
  expect(last()).toBe('reconnect')
})

test('first token sets the flag; auth cleared later in the session gives reconnect; signOut clears the flag', async () => {
  const db = authedDb()
  const { engine, last } = setup({ db })
  await engine.syncNow()
  expect(db.kv.get('dropboxWasConnected')).toBe(true)
  db.kv.delete('dropboxAuth')
  db.kv.delete('dropboxWasConnected') // even if the flag were lost, this session knows auth existed
  await engine.syncNow()
  expect(last()).toBe('reconnect')

  const db2 = authedDb({ dropboxWasConnected: true })
  await signOut(db2)
  expect(db2.kv.has('dropboxWasConnected')).toBe(false)
  expect(db2.kv.has('dropboxAuth')).toBe(false)
})

test('does not call replaceDoc when the merge changes nothing', async () => {
  const doc = docWith(todo('x', 'X', 10))
  const { store, engine } = setup({ local: doc, remote: doc })
  const spy = vi.spyOn(store, 'replaceDoc')
  await engine.syncNow()
  expect(spy).not.toHaveBeenCalled()
})

test('a throwing onStatus never breaks the sync', async () => {
  const store = createStore(emptyDoc())
  const fake = fakeDropbox()
  const engine = createSyncEngine({ store, db: authedDb(), fetchFn: fake.fetchFn, onStatus: () => { throw new Error('ui') } })
  await engine.syncNow()
  expect(fake.uploads).toBe(1)
})

test('concurrent syncNow calls run one sync at a time and queue exactly one more', async () => {
  const { fake } = setup()
  let active = 0
  let maxActive = 0
  const inner = fake.fetchFn
  fake.fetchFn = async (...a) => {
    active++; maxActive = Math.max(maxActive, active)
    await new Promise((r) => setTimeout(r, 1))
    try { return await inner(...a) } finally { active-- }
  }
  const store = createStore(emptyDoc())
  const eng = createSyncEngine({ store, db: authedDb(), fetchFn: fake.fetchFn, onStatus: () => {} })
  await Promise.all([eng.syncNow(), eng.syncNow(), eng.syncNow(), eng.syncNow()])
  expect(maxActive).toBe(1)
  expect(fake.calls.filter((c) => c.url.endsWith('/download')).length).toBe(2)
})

describe('start()', () => {
  const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }

  test('syncs at startup, on visibility visible, and on online; stops when unsubscribed', async () => {
    const { fake, engine } = setup()
    const stop = engine.start()
    await vi.waitFor(() => expect(fake.uploads).toBe(1))
    const downloads = () => fake.calls.filter((c) => c.url.endsWith('/download')).length
    const before = downloads()
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => expect(downloads()).toBe(before + 1))
    window.dispatchEvent(new Event('online'))
    await vi.waitFor(() => expect(downloads()).toBe(before + 2))
    stop()
    window.dispatchEvent(new Event('online'))
    await new Promise((r) => setTimeout(r, 20))
    expect(downloads()).toBe(before + 2)
  })

  test('visibilitychange while hidden does not sync', async () => {
    const { fake, engine } = setup()
    const stop = engine.start()
    await vi.waitFor(() => expect(fake.uploads).toBe(1))
    const n = fake.calls.length
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    await new Promise((r) => setTimeout(r, 20))
    expect(fake.calls.length).toBe(n)
    stop()
  })

  test('store changes sync 3 s after the last change (debounced); its own replaceDoc does not retrigger', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const remote = docWith(todo('x', 'X', 10))
    const { store, fake, engine } = setup({ local: docWith(todo('y', 'Y', 12)), remote })
    const stop = engine.start()
    await vi.advanceTimersByTimeAsync(0); await flush()
    const startupUploads = fake.uploads
    expect(startupUploads).toBe(1)

    store.addTodo({ name: 'A', hours: 1, due: '2026-12-25', planned: '2026-12-21' })
    await vi.advanceTimersByTimeAsync(2000)
    store.addTodo({ name: 'B', hours: 1, due: '2026-12-25', planned: '2026-12-21' })
    await vi.advanceTimersByTimeAsync(2999)
    expect(fake.uploads).toBe(startupUploads)
    await vi.advanceTimersByTimeAsync(1); await flush()
    expect(fake.uploads).toBe(startupUploads + 1)
    expect(Object.keys(JSON.parse(fake.body).todos).length).toBe(4)

    // The sync's replaceDoc (if any) must not schedule another sync.
    await vi.advanceTimersByTimeAsync(10_000); await flush()
    expect(fake.uploads).toBe(startupUploads + 1)
    stop()
  })
})

describe('dropboxFile', () => {
  test('downloadDoc sends the exact endpoint, auth and arg headers and reads rev from Dropbox-API-Result', async () => {
    const fake = fakeDropbox({ body: JSON.stringify(emptyDoc()) })
    const out = await downloadDoc('TOK', fake.fetchFn)
    expect(out).toEqual({ doc: emptyDoc(), rev: '1' })
    const { url, init } = fake.calls[0]
    expect(url).toBe('https://content.dropboxapi.com/2/files/download')
    expect(init.method).toBe('POST')
    expect(init.headers.Authorization).toBe('Bearer TOK')
    expect(init.headers['Dropbox-API-Arg']).toBe('{"path":"/calendar.json"}')
  })

  test('downloadDoc accepts events with and without a kind (Focus time blocks)', async () => {
    const ev = (id, extra) => ({ id, title: 'x', start: 1080, end: 1200, repeat: { kind: 'weekdays', days: [] }, from: '2026-12-01', until: null, updatedAt: 1, ...extra })
    const doc = { ...emptyDoc(), events: { a: ev('a', { kind: 'focus' }), b: ev('b', {}), c: ev('c', { kind: 'event' }) } }
    const out = await downloadDoc('T', fakeDropbox({ body: JSON.stringify(doc) }).fetchFn)
    expect(out.doc).toEqual(doc)
  })

  test('downloadDoc: 409 not_found is missing; other 409 and 5xx throw', async () => {
    expect(await downloadDoc('T', fakeDropbox().fetchFn)).toEqual({ missing: true })
    const other = async () => ({ ok: false, status: 409, headers: { get: () => null }, text: async () => '{"error_summary":"other"}' })
    await expect(downloadDoc('T', other)).rejects.toThrow()
  })

  test('uploadDoc: add mode with null rev, update mode with rev, 409 is conflict', async () => {
    const fake = fakeDropbox()
    expect(await uploadDoc('T', emptyDoc(), null, fake.fetchFn)).toEqual({ rev: '1' })
    expect(fake.calls[0].arg).toEqual({ path: '/calendar.json', mode: 'add', autorename: false, mute: true })
    expect(fake.calls[0].init.headers['Content-Type']).toBe('application/octet-stream')
    expect(await uploadDoc('T', emptyDoc(), '1', fake.fetchFn)).toEqual({ rev: '2' })
    expect(fake.calls[1].arg.mode).toEqual({ '.tag': 'update', update: '1' })
    expect(await uploadDoc('T', emptyDoc(), '1', fake.fetchFn)).toEqual({ conflict: true })
  })

  test('STATUS_LABELS carry the exact texts', () => {
    expect(STATUS_LABELS).toEqual({
      synced: 'Synced',
      syncing: 'Syncing…',
      offline: 'Offline – changes saved here',
      reconnect: 'Reconnect Dropbox',
      error: 'Sync error – your data is safe on this device',
      'not-connected': 'Connect Dropbox',
      'save-error': "Couldn't save on this device",
    })
  })
})

import { STATUS_LABELS as FULL_LABELS, SHORT_STATUS_LABELS } from '../../src/sync/syncEngine.js'
test('every status has a short phone label', () => {
  expect(SHORT_STATUS_LABELS).toEqual({
    synced: 'Synced', syncing: 'Syncing…', offline: 'Offline', reconnect: 'Reconnect',
    error: 'Sync error', 'not-connected': 'Connect Dropbox', 'save-error': "Can't save",
  })
  expect(Object.keys(SHORT_STATUS_LABELS).sort()).toEqual(Object.keys(FULL_LABELS).sort())
})

test('disconnect waits for a running sync, signs out and shows Connect Dropbox', async () => {
  const db = authedDb()
  const { engine, fake, last } = setup({ db, remote: emptyDoc() })
  const running = engine.syncNow()
  const done = engine.disconnect()
  await running
  await done
  expect(db.kv.has('dropboxAuth')).toBe(false)
  expect(db.kv.has('dropboxWasConnected')).toBe(false)
  expect(last()).toBe('not-connected')
  // Later syncs say Connect Dropbox, not Reconnect, and make no Dropbox calls.
  const calls = fake.calls.length
  await engine.syncNow()
  expect(last()).toBe('not-connected')
  expect(fake.calls.length).toBe(calls)
})
