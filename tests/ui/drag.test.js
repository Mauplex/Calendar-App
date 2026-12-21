import { attachDrag, isDragging, afterDrag } from '../../src/ui/drag.js'

function fire(el, type, x, y, id = 1) {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 })
  Object.defineProperty(e, 'pointerId', { value: id })
  el.dispatchEvent(e)
}

afterEach(() => { document.body.innerHTML = '' })

function setup(onEnd = () => {}) {
  const root = document.createElement('div')
  document.body.appendChild(root)
  attachDrag(root, { pick: () => ({ el: root }), onEnd })
  return root
}

test('isDragging is true only while a drag is under way', () => {
  const root = setup()
  expect(isDragging()).toBe(false)
  fire(root, 'pointerdown', 0, 0)
  expect(isDragging()).toBe(false) // not yet past the slop
  fire(root, 'pointermove', 20, 0)
  expect(isDragging()).toBe(true)
  fire(root, 'pointerup', 20, 0)
  expect(isDragging()).toBe(false)
})

test('afterDrag runs once the drag ends (after onEnd), or at once when idle', () => {
  const order = []
  const root = setup(() => { order.push(`end dragging=${isDragging()}`) })
  fire(root, 'pointerdown', 0, 0)
  fire(root, 'pointermove', 20, 0)
  afterDrag(() => order.push(`after dragging=${isDragging()}`))
  expect(order).toEqual([])
  fire(root, 'pointercancel', 20, 0)
  expect(order).toEqual(['end dragging=true', 'after dragging=false'])
  afterDrag(() => order.push('idle'))
  expect(order.at(-1)).toBe('idle')
})
