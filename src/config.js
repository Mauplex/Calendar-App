// The user fills this in after registering a Dropbox app (App folder access).
export const DROPBOX_APP_KEY = 'c8jukqnk9dj38tk'

// Computed lazily so importing this module never touches `location`.
export function redirectUri() {
  return location.origin + location.pathname.replace(/index\.html$/, '')
}
