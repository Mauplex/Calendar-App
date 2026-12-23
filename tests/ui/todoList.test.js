import { groupTodos, renderTodoList, resetTodoListState } from '../../src/ui/todoList.js'
import { createStore } from '../../src/model/store.js'

const TODAY = '2026-12-20'
let n = 0
const t = (name, due, extra = {}) => ({ id: `id${n++}`, name, hours: 1, due, planned: TODAY, start: null, done: false, ...extra })
const keys = (groups) => groups.map((g) => g.key)
const names = (g) => g.items.map((i) => i.name)

test('groups open to-dos by due date and hides empty groups', () => {
  const groups = groupTodos([
    t('late', '2026-12-18'),
    t('now', '2026-12-20'),
    t('tmrw', '2026-12-21'),
    t('wk start', '2026-12-22'),
    t('wk end', '2026-12-28'),
    t('later', '2026-12-29'),
  ], TODAY)
  expect(keys(groups)).toEqual(['overdue', 'today', 'tomorrow', 'week', 'later'])
  expect(groups.map((g) => g.title)).toEqual(['Overdue', 'Today', 'Tomorrow', 'This week', 'Later'])
  expect(names(groups[3])).toEqual(['wk start', 'wk end'])
  expect(names(groups[4])).toEqual(['later'])
})

test('skips deleted to-dos and returns [] when nothing is left; accepts the todos map', () => {
  expect(groupTodos({ a: t('gone', TODAY, { deleted: true }) }, TODAY)).toEqual([])
  expect(groupTodos([], TODAY)).toEqual([])
  expect(keys(groupTodos({ a: t('here', TODAY) }, TODAY))).toEqual(['today'])
})

test('sorts by due, then planned day, then name', () => {
  const [g] = groupTodos([
    t('b', '2026-12-30', { planned: '2026-12-22' }),
    t('a', '2026-12-30', { planned: '2026-12-22' }),
    t('c', '2026-12-30', { planned: '2026-12-21' }),
    t('z', '2026-12-29', { planned: '2026-12-25' }),
  ], TODAY)
  expect(names(g)).toEqual(['z', 'c', 'a', 'b'])
})

test('planned day sorts by its effective (rolled forward) value', () => {
  const [g] = groupTodos([
    t('a', '2026-12-30', { planned: '2026-12-21' }),
    t('b', '2026-12-30', { planned: '2026-12-19' }), // rolls forward to today
  ], TODAY)
  expect(names(g)).toEqual(['b', 'a'])
})

test('done to-dos go to Done, most recently due first, and are never overdue', () => {
  const groups = groupTodos([
    t('old', '2026-12-01', { done: true }),
    t('new', '2026-12-24', { done: true }),
    t('open', '2026-12-24'),
  ], TODAY)
  expect(keys(groups)).toEqual(['week', 'done'])
  expect(names(groups[1])).toEqual(['new', 'old'])
})

test('group counts and hours; Done lists at most 50 but counts all', () => {
  const many = Array.from({ length: 60 }, (_, i) => t(`d${i}`, '2026-12-01', { done: true, hours: 0.5 }))
  const groups = groupTodos([t('x', TODAY, { hours: 1.5 }), t('y', TODAY, { hours: 2 }), ...many], TODAY)
  expect(groups[0]).toMatchObject({ key: 'today', count: 2, hours: 3.5 })
  expect(groups[1]).toMatchObject({ key: 'done', count: 60, hours: 30 })
  expect(groups[1].items).toHaveLength(50)
})

function mount(store, extra = {}) {
  const calls = []
  const root = document.createElement('div')
  const opts = {
    store, today: TODAY, mode: 'pc',
    onEditTodo: (id) => calls.push(['edit', id]),
    onToggleDone: (id) => calls.push(['done', id]),
    onOpenDay: (k) => calls.push(['day', k]),
    onAddTodo: () => calls.push(['add']),
    ...extra,
  }
  renderTodoList(root, opts)
  return { root, calls }
}

beforeEach(() => resetTodoListState())

test('empty state offers + To-do', () => {
  const { root, calls } = mount(createStore())
  expect(root.querySelector('.tempty').textContent).toContain('Nothing to do. Add a to-do to get started.')
  root.querySelector('[data-act="add-todo"]').click()
  expect(calls).toEqual([['add']])
})

test('group headers, rows and click routing', () => {
  const s = createStore()
  const a = s.addTodo({ name: 'Essay', hours: 1.5, due: '2026-12-19', planned: '2026-12-18' })
  s.addTodo({ name: 'Read', hours: 5, due: '2026-12-24', planned: '2026-12-21' })
  const { root, calls } = mount(s)
  const heads = [...root.querySelectorAll('.tgh')].map((h) => h.textContent)
  expect(heads).toEqual(['Overdue · 1 · 1h 30m', 'This week · 1 · 5h'])
  const row = root.querySelector(`.trow[data-id="${a.id}"]`)
  expect(row.querySelector('.pill').textContent).toBe('Overdue')
  expect(row.querySelector('.planned').textContent).toBe('Planned Sun 20')
  row.querySelector('.chk').click()
  row.querySelector('.planned').click()
  row.querySelector('b').click()
  expect(calls).toEqual([['done', a.id], ['day', '2026-12-20'], ['edit', a.id]])
})

test('Done is collapsed behind a toggle and stays open across re-renders', () => {
  const s = createStore()
  const d = s.addTodo({ name: 'Old', hours: 1, due: '2026-12-10', planned: '2026-12-10' })
  s.updateTodo(d.id, { done: true }, TODAY)
  let { root } = mount(s)
  expect(root.querySelector('.ttoggle').textContent).toContain('Done (1)')
  expect(root.querySelector('.trow')).toBeNull()
  root.querySelector('.ttoggle').click()
  expect(root.querySelector('.trow.done')).not.toBeNull()
  ;({ root } = mount(s))
  expect(root.querySelector('.trow.done')).not.toBeNull()
})

test("only today's routine days are listed (Today, or Done once checked), with ↻", () => {
  resetTodoListState()
  const s = createStore()
  const r = s.addRoutine({ name: 'Review notes', hours: 0.5, repeat: { kind: 'daily', days: [] }, from: '2026-12-01', auto: true })
  s.updateTodo(`r:${r.id}@2026-12-19`, { done: true }, TODAY) // yesterday's, done: not listed
  s.addTodo({ name: 'Lab', hours: 1, due: '2026-12-22', planned: TODAY })
  const root = document.createElement('div')
  renderTodoList(root, { store: s, today: TODAY, mode: 'pc' })
  const rows = [...root.querySelectorAll('.trow')]
  expect(rows.map((x) => x.dataset.id)).toContain(`r:${r.id}@2026-12-20`)
  expect(rows).toHaveLength(2)
  const row = root.querySelector(`.g-today .trow[data-id="r:${r.id}@2026-12-20"]`)
  expect(row.querySelector('.rep')).not.toBeNull()
  s.updateTodo(`r:${r.id}@2026-12-20`, { done: true }, TODAY)
  renderTodoList(root, { store: s, today: TODAY, mode: 'pc' })
  expect(root.querySelector('.done-group').textContent).toContain('Done (1)')
})

test('done rows show the actual time ("took 1h 45m") next to the estimate', () => {
  resetTodoListState()
  const s = createStore()
  const a = s.addTodo({ name: 'Essay', hours: 1.5, due: TODAY, planned: TODAY })
  s.addTodo({ name: 'Unsure', hours: 1, due: TODAY, planned: TODAY })
  s.updateTodo(a.id, { done: true, actualMinutes: 105 }, TODAY)
  const root = document.createElement('div')
  renderTodoList(root, { store: s, today: TODAY, mode: 'pc' })
  root.querySelector('.ttoggle').click()
  const row = [...root.querySelectorAll('.trow')].find((r) => r.textContent.includes('Essay'))
  expect(row.querySelector('.took').textContent).toBe('took 1h 45m')
  expect(row.querySelector('.hrs').textContent).toBe('1h 30m')
  const open = [...root.querySelectorAll('.trow')].find((r) => r.textContent.includes('Unsure'))
  expect(open.querySelector('.took')).toBeNull()
})
