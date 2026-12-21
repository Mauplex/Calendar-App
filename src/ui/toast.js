const TOAST_MS = 4000

// A short in-page notice that removes itself.
export function showToast(message, ms = TOAST_MS) {
  const el = document.createElement('div')
  el.className = 'toast'
  el.setAttribute('role', 'status')
  el.textContent = message
  document.body.appendChild(el)
  setTimeout(() => el.remove(), ms)
  return el
}
