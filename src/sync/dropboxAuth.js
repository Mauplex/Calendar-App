import { DROPBOX_APP_KEY, redirectUri } from '../config.js'

const AUTHORIZE_URL = 'https://www.dropbox.com/oauth2/authorize'
const TOKEN_URL = 'https://api.dropboxapi.com/oauth2/token'
const VERIFIER_KEY = 'pkceVerifier'
export const AUTH_KEY = 'dropboxAuth'
export const WAS_CONNECTED_KEY = 'dropboxWasConnected'
const REFRESH_MARGIN_MS = 60_000

export function isIosStandalone() {
  if (navigator.standalone === true) return true
  const iosUa = /iPhone|iPad|iPod/.test(navigator.userAgent)
  const standalone = typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches
  return iosUa && standalone
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function makePkce() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  const rand = globalThis.crypto.getRandomValues(new Uint8Array(64))
  const verifier = Array.from(rand, (b) => chars[b & 63]).join('')
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return { verifier, challenge: base64url(new Uint8Array(digest)) }
}

export function authorizeUrl({ challenge, redirect }) {
  const params = new URLSearchParams({
    client_id: DROPBOX_APP_KEY,
    response_type: 'code',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    token_access_type: 'offline',
  })
  if (redirect) params.set('redirect_uri', redirectUri())
  return `${AUTHORIZE_URL}?${params}`
}

// Shows a sheet with an "Open Dropbox" link (a real tap target, so the popup blocker cannot
// interfere) and a field for the code Dropbox displays. onCode(trimmedCode) may return a
// promise; resolving false keeps the sheet open with an error. Returns the dialog, which
// has setHref(url) and showError(message).
export function showPasteCodePrompt(onCode, { href = null, onCancel = () => {} } = {}) {
  document.querySelector('dialog.sheet[data-paste-code]')?.remove()
  const dlg = document.createElement('dialog')
  dlg.className = 'sheet'
  dlg.dataset.pasteCode = ''
  const p = document.createElement('p')
  p.textContent = 'Approve in Dropbox, then paste the code it shows you here.'
  const link = document.createElement('a')
  link.textContent = 'Open Dropbox'
  link.target = '_blank'
  link.rel = 'noopener'
  link.dataset.openDropbox = ''
  link.style.cssText =
    'display:flex;align-items:center;justify-content:center;min-height:44px;border-radius:10px;' +
    'background:#2a3340;border:1px solid #3a4656;color:inherit;text-decoration:none;margin:8px 0'
  if (href) link.href = href
  const input = document.createElement('input')
  input.type = 'text'
  input.autocomplete = 'off'
  input.autocapitalize = 'off'
  input.spellcheck = false
  input.setAttribute('aria-label', 'Dropbox code')
  input.style.fontSize = '16px'
  const error = document.createElement('p')
  error.setAttribute('role', 'alert')
  error.hidden = true
  const connect = document.createElement('button')
  connect.type = 'button'
  connect.textContent = 'Connect'
  const cancel = document.createElement('button')
  cancel.type = 'button'
  cancel.textContent = 'Cancel'
  cancel.dataset.cancel = ''
  const close = () => {
    if (dlg.open) dlg.close()
    dlg.remove()
  }
  connect.addEventListener('click', async () => {
    const code = input.value.trim()
    if (!code) return
    const result = onCode(code)
    if (result && typeof result.then === 'function') {
      connect.disabled = true
      let ok = false
      try { ok = (await result) !== false } catch { ok = false }
      connect.disabled = false
      if (!ok) return
    }
    close()
  })
  cancel.addEventListener('click', () => {
    close()
    onCancel()
  })
  dlg.addEventListener('cancel', () => {
    dlg.remove()
    onCancel()
  })
  dlg.setHref = (url) => { link.href = url }
  dlg.showError = (msg) => {
    error.textContent = msg
    error.hidden = false
    input.value = ''
  }
  dlg.append(p, link, input, error, connect, cancel)
  document.body.append(dlg)
  dlg.showModal()
  return dlg
}

// Desktop: navigates away. iOS standalone: shows the paste sheet and resolves true when
// connected, false if cancelled. `navigate` is injectable for tests.
export async function startSignIn(db, { navigate = (u) => { location.href = u }, fetchFn = fetch } = {}) {
  const begin = async () => {
    const { verifier, challenge } = await makePkce()
    await db.setKv(VERIFIER_KEY, verifier)
    return challenge
  }
  const challenge = await begin()
  if (!isIosStandalone()) {
    navigate(authorizeUrl({ challenge, redirect: true }))
    return false
  }
  const url = authorizeUrl({ challenge, redirect: false })
  // Best effort only: the sheet's link is the reliable way to open Dropbox on iOS.
  try { window.open(url, '_blank') } catch { /* popup blocked */ }
  return new Promise((resolve) => {
    const dlg = showPasteCodePrompt(
      async (code) => {
        try {
          await finishSignIn(db, code, { redirect: false }, fetchFn)
        } catch {
          // The verifier is spent; start a fresh one so the link can be used again.
          dlg.setHref(authorizeUrl({ challenge: await begin(), redirect: false }))
          dlg.showError("That code didn't work. Try again from Open Dropbox.")
          return false
        }
        resolve(true)
        return true
      },
      { href: url, onCancel: () => resolve(false) },
    )
  })
}

async function postToken(fetchFn, params) {
  return fetchFn(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
  })
}

export async function finishSignIn(db, code, { redirect }, fetchFn = fetch) {
  const verifier = await db.getKv(VERIFIER_KEY)
  if (!verifier) throw new Error('no pending sign-in')
  try {
    const params = {
      code,
      grant_type: 'authorization_code',
      code_verifier: verifier,
      client_id: DROPBOX_APP_KEY,
    }
    if (redirect) params.redirect_uri = redirectUri()
    const res = await postToken(fetchFn, params)
    if (!res.ok) throw new Error(`Dropbox sign-in failed (${res.status})`)
    const data = await res.json()
    if (!data?.access_token || !data.refresh_token || typeof data.expires_in !== 'number') {
      throw new Error('Unexpected Dropbox token response')
    }
    await db.setKv(AUTH_KEY, {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + data.expires_in * 1000,
    })
  } finally {
    await db.setKv(VERIFIER_KEY, undefined)
  }
}

export async function handleRedirect(db, fetchFn = fetch) {
  const params = new URLSearchParams(location.search)
  const code = params.get('code')
  const hasError = params.has('error')
  if (!code && !hasError) return false
  history.replaceState(null, '', location.pathname + location.hash)
  if (!code) return false
  try {
    await finishSignIn(db, code, { redirect: true }, fetchFn)
  } catch (e) {
    if (e.message === 'no pending sign-in') return false
    throw e
  }
  return true
}

export async function getAccessToken(db, fetchFn = fetch) {
  const auth = await db.getKv(AUTH_KEY)
  if (!auth) return null
  if (auth.expiresAt - Date.now() >= REFRESH_MARGIN_MS) return auth.accessToken
  const res = await postToken(fetchFn, {
    grant_type: 'refresh_token',
    refresh_token: auth.refreshToken,
    client_id: DROPBOX_APP_KEY,
  })
  if (res.status === 400 || res.status === 401) {
    await db.setKv(AUTH_KEY, undefined)
    return null
  }
  if (!res.ok) throw new Error(`Dropbox token refresh failed (${res.status})`)
  const data = await res.json()
  if (!data?.access_token || typeof data.expires_in !== 'number') {
    throw new Error('Unexpected Dropbox token response')
  }
  const next = {
    accessToken: data.access_token,
    refreshToken: auth.refreshToken,
    expiresAt: Date.now() + data.expires_in * 1000,
  }
  await db.setKv(AUTH_KEY, next)
  return next.accessToken
}

export async function signOut(db) {
  await db.setKv(AUTH_KEY, undefined)
  await db.setKv(WAS_CONNECTED_KEY, undefined)
}
