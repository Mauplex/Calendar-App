import { actualTimeChoices, openActualTimePrompt } from '../../src/ui/actualTime.js'

const q = (sel) => document.querySelector(sel)
const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
afterEach(() => { document.body.innerHTML = '' })

test('choices: the estimate (planned) with -15m, +15m, +30m, +1h around it, ascending', () => {
  expect(actualTimeChoices(1.5)).toEqual([
    { minutes: 75, label: '1h 15m', planned: false },
    { minutes: 90, label: '1h 30m', planned: true },
    { minutes: 105, label: '1h 45m', planned: false },
    { minutes: 120, label: '2h', planned: false },
    { minutes: 150, label: '2h 30m', planned: false },
  ])
})

test('choices are clamped to at least 15 minutes with no duplicates', () => {
  expect(actualTimeChoices(0.25).map((c) => c.minutes)).toEqual([15, 30, 45, 75])
  expect(actualTimeChoices(0.25)[0].planned).toBe(true)
})

test('one tap on a chip completes with those minutes; the planned chip is marked', () => {
  const onPick = vi.fn()
  const onCancel = vi.fn()
  openActualTimePrompt({ todo: { name: 'Essay', hours: 1.5 }, onPick, onCancel })
  expect(q('dialog').textContent).toContain('How long did it take?')
  expect(q('dialog').textContent).toContain('Essay')
  expect(q('.at-chip.planned').textContent).toContain('1h 30m')
  expect(q('.at-chip.planned').textContent).toContain('planned')
  click(q('.at-chip[data-min="105"]'))
  expect(onPick).toHaveBeenCalledWith(105)
  expect(onCancel).not.toHaveBeenCalled()
  expect(q('dialog')).toBeNull()
})

test('Not sure completes with null (the estimate stands)', () => {
  const onPick = vi.fn()
  openActualTimePrompt({ todo: { name: 'A', hours: 1 }, onPick })
  click(q('[data-act="unsure"]'))
  expect(onPick).toHaveBeenCalledWith(null)
})

test('custom time: hours and minutes, at least 5 minutes', () => {
  const onPick = vi.fn()
  openActualTimePrompt({ todo: { name: 'A', hours: 1 }, onPick })
  click(q('[data-act="custom"]'))
  expect(q('.at-custom').hidden).toBe(false)
  q('[name=ah]').value = '3'
  q('[name=am]').value = '20'
  click(q('[data-act="custom-save"]'))
  expect(onPick).toHaveBeenCalledWith(200)
})

test('Cancel and Esc cancel the check-off', () => {
  const onPick = vi.fn()
  const onCancel = vi.fn()
  openActualTimePrompt({ todo: { name: 'A', hours: 1 }, onPick, onCancel })
  click(q('[data-act="cancel"]'))
  expect(onCancel).toHaveBeenCalledTimes(1)
  openActualTimePrompt({ todo: { name: 'A', hours: 1 }, onPick, onCancel })
  q('dialog').dispatchEvent(new Event('cancel', { cancelable: true }))
  expect(onCancel).toHaveBeenCalledTimes(2)
  expect(onPick).not.toHaveBeenCalled()
})

test('chips show "took" in place of the estimate only when asked and only for done to-dos with an actual time', async () => {
  const { chipHtml } = await import('../../src/ui/chip.js')
  const done = { id: 'a', name: 'A', hours: 1, due: '2026-12-23', done: true, actualMinutes: 70 }
  const el = document.createElement('div')
  el.innerHTML = chipHtml(done, '2026-12-23', '2026-12-23', { took: true })
  expect(el.querySelector('.hrs').textContent).toBe('took 1h 10m')
  expect(el.querySelector('.hrs').title).toBe('Planned 1h')
  el.innerHTML = chipHtml(done, '2026-12-23', '2026-12-23')
  expect(el.querySelector('.hrs').textContent).toBe('1h')
  el.innerHTML = chipHtml({ ...done, actualMinutes: null }, '2026-12-23', '2026-12-23', { took: true })
  expect(el.querySelector('.hrs').textContent).toBe('1h')
})
