import { showToast } from '../../src/ui/toast.js'

afterEach(() => { vi.useRealTimers(); document.body.innerHTML = '' })

test('a toast shows its message and removes itself after 4 s', () => {
  vi.useFakeTimers()
  showToast('This to-do was deleted on another device.')
  const el = document.querySelector('.toast')
  expect(el.textContent).toBe('This to-do was deleted on another device.')
  expect(el.getAttribute('role')).toBe('status')
  vi.advanceTimersByTime(3999)
  expect(document.querySelector('.toast')).not.toBeNull()
  vi.advanceTimersByTime(1)
  expect(document.querySelector('.toast')).toBeNull()
})
