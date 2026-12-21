import { createUpdateApplier } from '../src/appUpdate.js'

afterEach(() => { document.body.innerHTML = '' })

function setup({ visibility = 'visible', dragging = false, flushOk = true } = {}) {
  const doc = Object.assign(new EventTarget(), {
    visibilityState: visibility,
    querySelector: (sel) => document.querySelector(sel),
  })
  const calls = []
  const state = { dragging }
  const applier = createUpdateApplier({
    doc,
    isDragging: () => state.dragging,
    flush: async () => { calls.push('flush'); return flushOk },
    applyUpdate: () => { calls.push('reload') },
  })
  const setVisibility = (v) => {
    doc.visibilityState = v
    doc.dispatchEvent(new Event('visibilitychange'))
  }
  return { applier, calls, state, setVisibility }
}
const settle = () => new Promise((r) => setTimeout(r, 0))

test('an update found while the page is in use waits for the next visibility change', async () => {
  const { applier, calls, setVisibility } = setup()
  applier.onNeedRefresh()
  await settle()
  expect(calls).toEqual([])
  setVisibility('hidden')
  await settle()
  expect(calls).toEqual(['flush', 'reload'])
})

test('an update found while the page is hidden applies at once, saving first', async () => {
  const { applier, calls } = setup({ visibility: 'hidden' })
  applier.onNeedRefresh()
  await settle()
  expect(calls).toEqual(['flush', 'reload'])
})

test('just becoming visible applies the update', async () => {
  const { applier, calls, setVisibility } = setup()
  applier.onNeedRefresh()
  setVisibility('visible')
  await settle()
  expect(calls).toEqual(['flush', 'reload'])
})

test('no reload while a dialog is open or a drag is active', async () => {
  const { applier, calls, state, setVisibility } = setup({ visibility: 'hidden', dragging: true })
  applier.onNeedRefresh()
  await settle()
  expect(calls).toEqual([])
  state.dragging = false
  const dlg = document.createElement('dialog')
  dlg.setAttribute('open', '')
  document.body.appendChild(dlg)
  setVisibility('visible')
  await settle()
  expect(calls).toEqual([])
  dlg.remove()
  setVisibility('hidden')
  await settle()
  expect(calls).toEqual(['flush', 'reload'])
})

test('no reload when the pending save fails', async () => {
  const { applier, calls } = setup({ visibility: 'hidden', flushOk: false })
  applier.onNeedRefresh()
  await settle()
  expect(calls).toEqual(['flush'])
})

test('nothing happens on visibility changes before an update is ready', async () => {
  const { calls, setVisibility } = setup()
  setVisibility('hidden')
  await settle()
  expect(calls).toEqual([])
})
