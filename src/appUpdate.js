// Applies a waiting app update (a reload) only when it can't interrupt anything: no open
// dialog, no active drag, and the page is hidden or has just become visible. Otherwise it
// waits for the next visibilitychange. The pending local save is flushed first; if that
// save fails, the reload is skipped.
//   flush(): Promise<boolean>   applyUpdate(): reloads into the new version
// An update found in the first few seconds after launch (before the user has started
// anything) is applied right away, so reopening the app always lands on the newest version.
export function createUpdateApplier({ applyUpdate, flush, isDragging, doc = document, now = () => Date.now(), startupGraceMs = 8000 }) {
  let ready = false
  let applying = false
  let apply = applyUpdate
  const startedAt = now()

  const canApply = (justVisible) =>
    !doc.querySelector('dialog[open]') && !isDragging() &&
    (doc.visibilityState === 'hidden' || justVisible || now() - startedAt < startupGraceMs)

  async function tryApply(justVisible) {
    if (!ready || applying || !canApply(justVisible)) return
    applying = true
    try {
      if ((await flush()) && canApply(justVisible)) {
        await apply()
        return
      }
    } catch (err) {
      console.error('Applying the app update failed', err)
    }
    applying = false
  }

  doc.addEventListener('visibilitychange', () => { tryApply(doc.visibilityState === 'visible') })

  return {
    onNeedRefresh(applyFn) {
      if (applyFn) apply = applyFn
      ready = true
      tryApply(false)
    },
  }
}
