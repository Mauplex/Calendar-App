import { openLocalDb } from '../../src/storage/localDb.js'
import {
  authorizeUrl, makePkce, finishSignIn, getAccessToken, handleRedirect, signOut, isIosStandalone,
  showPasteCodePrompt, startSignIn,
} from '../../src/sync/dropboxAuth.js'

let n = 0
const freshDb = () => openLocalDb(`auth-test-${++n}-${Math.random()}`)
const jsonRes = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })
const bodyOf = (call) => Object.fromEntries(new URLSearchParams(call[1].body))

afterEach(() => {
  document.body.innerHTML = ''
  history.replaceState(null, '', '/')
  vi.restoreAllMocks()
})

test('authorizeUrl asks for offline S256 and omits redirect_uri when redirect is false', () => {
  const url = authorizeUrl({ challenge: 'c', redirect: false })
  expect(url).toContain('https://www.dropbox.com/oauth2/authorize?')
  expect(url).toContain('token_access_type=offline')
  expect(url).toContain('code_challenge_method=S256')
  expect(url).not.toContain('redirect_uri')
  expect(authorizeUrl({ challenge: 'c', redirect: true })).toContain('redirect_uri=')
})

test('makePkce challenge is base64url SHA-256 of a 64-char URL-safe verifier', async () => {
  const { verifier, challenge } = await makePkce()
  expect(verifier).toMatch(/^[A-Za-z0-9_-]{64}$/)
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  const expected = btoa(String.fromCharCode(...hash)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  expect(challenge).toBe(expected)
})

test('finishSignIn sends code_verifier, no client_secret, stores tokens and clears verifier', async () => {
  const db = await freshDb()
  await db.setKv('pkceVerifier', 'ver')
  const fetchFn = vi.fn(async () => jsonRes(200, { access_token: 'A', refresh_token: 'R', expires_in: 14400 }))
  const before = Date.now()
  await finishSignIn(db, 'the-code', { redirect: false }, fetchFn)
  const [url] = fetchFn.mock.calls[0]
  expect(url).toBe('https://api.dropboxapi.com/oauth2/token')
  const body = bodyOf(fetchFn.mock.calls[0])
  expect(body).toMatchObject({ code: 'the-code', grant_type: 'authorization_code', code_verifier: 'ver' })
  expect(body.client_id).toBeTruthy()
  expect(body).not.toHaveProperty('client_secret')
  expect(body).not.toHaveProperty('redirect_uri')
  const auth = await db.getKv('dropboxAuth')
  expect(auth.accessToken).toBe('A')
  expect(auth.refreshToken).toBe('R')
  expect(auth.expiresAt).toBeGreaterThanOrEqual(before + 14400 * 1000)
  expect(await db.getKv('pkceVerifier')).toBeUndefined()
})

test('finishSignIn with redirect sends redirect_uri; failure throws and clears verifier', async () => {
  const db = await freshDb()
  await db.setKv('pkceVerifier', 'ver')
  const fetchFn = vi.fn(async () => jsonRes(400, {}))
  await expect(finishSignIn(db, 'bad', { redirect: true }, fetchFn)).rejects.toThrow()
  expect(bodyOf(fetchFn.mock.calls[0]).redirect_uri).toBeTruthy()
  expect(await db.getKv('pkceVerifier')).toBeUndefined()
  expect(await db.getKv('dropboxAuth')).toBeUndefined()
})

test('getAccessToken returns a fresh token without fetching', async () => {
  const db = await freshDb()
  await db.setKv('dropboxAuth', { accessToken: 'A', refreshToken: 'R', expiresAt: Date.now() + 3600e3 })
  const fetchFn = vi.fn()
  expect(await getAccessToken(db, fetchFn)).toBe('A')
  expect(fetchFn).not.toHaveBeenCalled()
  expect(await getAccessToken(await freshDb(), fetchFn)).toBeNull()
})

test('getAccessToken refreshes an expired token, keeps the refresh token, saves expiresAt', async () => {
  const db = await freshDb()
  await db.setKv('dropboxAuth', { accessToken: 'old', refreshToken: 'R', expiresAt: Date.now() + 30e3 })
  const fetchFn = vi.fn(async () => jsonRes(200, { access_token: 'new', expires_in: 14400 }))
  expect(await getAccessToken(db, fetchFn)).toBe('new')
  expect(bodyOf(fetchFn.mock.calls[0])).toMatchObject({ grant_type: 'refresh_token', refresh_token: 'R' })
  const saved = await db.getKv('dropboxAuth')
  expect(saved.refreshToken).toBe('R')
  expect(saved.accessToken).toBe('new')
  expect(saved.expiresAt).toBeGreaterThan(Date.now() + 14000 * 1000)
})

test('getAccessToken clears auth and returns null on a 400 refresh', async () => {
  const db = await freshDb()
  await db.setKv('dropboxAuth', { accessToken: 'old', refreshToken: 'R', expiresAt: 1 })
  const fetchFn = vi.fn(async () => jsonRes(400, { error: 'invalid_grant' }))
  expect(await getAccessToken(db, fetchFn)).toBeNull()
  expect(await db.getKv('dropboxAuth')).toBeUndefined()
})

test('handleRedirect finishes sign-in from ?code= and strips the query', async () => {
  const db = await freshDb()
  await db.setKv('pkceVerifier', 'ver')
  history.replaceState(null, '', '/app/?code=abc&x=1')
  const fetchFn = vi.fn(async () => jsonRes(200, { access_token: 'A', refresh_token: 'R', expires_in: 100 }))
  expect(await handleRedirect(db, fetchFn)).toBe(true)
  expect(bodyOf(fetchFn.mock.calls[0])).toMatchObject({ code: 'abc' })
  expect(location.search).toBe('')
  expect((await db.getKv('dropboxAuth')).accessToken).toBe('A')
})

test('handleRedirect with ?error= clears the query and returns false; no code returns false', async () => {
  const db = await freshDb()
  const fetchFn = vi.fn()
  history.replaceState(null, '', '/?error=access_denied')
  expect(await handleRedirect(db, fetchFn)).toBe(false)
  expect(location.search).toBe('')
  expect(await handleRedirect(db, fetchFn)).toBe(false)
  expect(fetchFn).not.toHaveBeenCalled()
})

test('signOut clears stored auth', async () => {
  const db = await freshDb()
  await db.setKv('dropboxAuth', { accessToken: 'A' })
  await signOut(db)
  expect(await db.getKv('dropboxAuth')).toBeUndefined()
})

test('isIosStandalone is false in a plain browser, true with navigator.standalone', () => {
  expect(isIosStandalone()).toBe(false)
  Object.defineProperty(navigator, 'standalone', { value: true, configurable: true })
  expect(isIosStandalone()).toBe(true)
  delete navigator.standalone
})

test('showPasteCodePrompt: Connect passes the trimmed code, Cancel does not', () => {
  HTMLDialogElement.prototype.showModal ??= function () { this.open = true }
  HTMLDialogElement.prototype.close ??= function () { this.open = false }
  const onCode = vi.fn()
  showPasteCodePrompt(onCode)
  const dlg = document.querySelector('dialog.sheet')
  expect(dlg.textContent).toContain('Approve in Dropbox, then paste the code it shows you here.')
  const input = dlg.querySelector('input')
  expect(input.style.fontSize || getComputedStyle(input).fontSize).toBe('16px')
  input.value = '  xyz  '
  ;[...dlg.querySelectorAll('button')].find((b) => b.textContent === 'Connect').click()
  expect(onCode).toHaveBeenCalledWith('xyz')
  expect(document.querySelector('dialog.sheet')).toBeNull()
  showPasteCodePrompt(onCode)
  document.querySelector('dialog.sheet [data-cancel]').click()
  expect(onCode).toHaveBeenCalledTimes(1)
})

test('startSignIn on desktop stores the verifier and navigates with redirect', async () => {
  const db = await freshDb()
  const nav = vi.fn()
  await startSignIn(db, { navigate: nav })
  expect(typeof (await db.getKv('pkceVerifier'))).toBe('string')
  expect(nav.mock.calls[0][0]).toContain('redirect_uri=')
})

test('finishSignIn without a pending verifier throws and makes no request; handleRedirect returns false', async () => {
  const db = await freshDb()
  const fetchFn = vi.fn()
  await expect(finishSignIn(db, 'c', { redirect: true }, fetchFn)).rejects.toThrow('no pending sign-in')
  history.replaceState(null, '', '/?code=abc')
  expect(await handleRedirect(db, fetchFn)).toBe(false)
  expect(location.search).toBe('')
  expect(fetchFn).not.toHaveBeenCalled()
})

test('token responses missing fields are rejected', async () => {
  const db = await freshDb()
  await db.setKv('pkceVerifier', 'v')
  await expect(
    finishSignIn(db, 'c', { redirect: false }, async () => jsonRes(200, { access_token: 'A', expires_in: 5 })),
  ).rejects.toThrow()
  expect(await db.getKv('dropboxAuth')).toBeUndefined()
  await db.setKv('dropboxAuth', { accessToken: 'o', refreshToken: 'R', expiresAt: 1 })
  await expect(getAccessToken(db, async () => jsonRes(200, { access_token: 'A' }))).rejects.toThrow()
})

describe('startSignIn on iOS standalone', () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal ??= function () { this.open = true }
    HTMLDialogElement.prototype.close ??= function () { this.open = false }
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true })
    window.open = vi.fn()
  })
  const realOpen = window.open
  afterEach(() => {
    delete navigator.standalone
    window.open = realOpen
    document.body.innerHTML = ''
  })
  const sheet = () => vi.waitFor(() => {
    const d = document.querySelector('dialog.sheet')
    if (!d) throw new Error('sheet not shown yet')
    return d
  })
  const connect = () => [...document.querySelectorAll('dialog.sheet button')].find((b) => b.textContent === 'Connect')

  test('shows the Open Dropbox link, exchanges the pasted code without redirect_uri, resolves true', async () => {
    const db = await freshDb()
    const fetchFn = vi.fn(async () => jsonRes(200, { access_token: 'A', refresh_token: 'R', expires_in: 100 }))
    const nav = vi.fn()
    const done = startSignIn(db, { navigate: nav, fetchFn })
    await sheet()
    const link = document.querySelector('dialog.sheet a[data-open-dropbox]')
    expect(link.textContent).toBe('Open Dropbox')
    expect(link.getAttribute('href')).toContain('token_access_type=offline')
    expect(link.getAttribute('href')).not.toContain('redirect_uri')
    expect(nav).not.toHaveBeenCalled()
    document.querySelector('dialog.sheet input').value = ' pasted '
    connect().click()
    expect(await done).toBe(true)
    const body = bodyOf(fetchFn.mock.calls[0])
    expect(body.code).toBe('pasted')
    expect(body).not.toHaveProperty('redirect_uri')
    expect((await db.getKv('dropboxAuth')).accessToken).toBe('A')
    expect(document.querySelector('dialog.sheet')).toBeNull()
  })

  test('Cancel resolves false', async () => {
    const db = await freshDb()
    const done = startSignIn(db, { fetchFn: vi.fn() })
    await sheet()
    document.querySelector('dialog.sheet [data-cancel]').click()
    expect(await done).toBe(false)
  })

  test('a wrong code keeps the sheet open with an error and a fresh link', async () => {
    const db = await freshDb()
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(jsonRes(400, {}))
      .mockResolvedValueOnce(jsonRes(200, { access_token: 'A', refresh_token: 'R', expires_in: 100 }))
    const done = startSignIn(db, { fetchFn })
    await sheet()
    const before = document.querySelector('dialog.sheet a').getAttribute('href')
    document.querySelector('dialog.sheet input').value = 'bad'
    connect().click()
    await vi.waitFor(() => expect(document.querySelector('dialog.sheet [role=alert]').hidden).toBe(false))
    expect(document.querySelector('dialog.sheet [role=alert]').textContent)
      .toBe("That code didn't work. Try again from Open Dropbox.")
    expect(document.querySelector('dialog.sheet a').getAttribute('href')).not.toBe(before)
    await vi.waitFor(async () => expect(typeof (await db.getKv('pkceVerifier'))).toBe('string'))
    document.querySelector('dialog.sheet input').value = 'good'
    connect().click()
    expect(await done).toBe(true)
    expect(bodyOf(fetchFn.mock.calls[1]).code).toBe('good')
  })
})
