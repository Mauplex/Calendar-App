import { openLocalDb } from '../../src/storage/localDb.js'
import { emptyDoc } from '../../src/model/store.js'

let n = 0
const freshName = () => `test-db-${++n}`

describe('localDb', () => {
  it('resolves null for loadDoc on a fresh db', async () => {
    const db = await openLocalDb(freshName())
    expect(await db.loadDoc()).toBeNull()
  })

  it('round-trips a doc with one todo', async () => {
    const db = await openLocalDb(freshName())
    const doc = emptyDoc()
    doc.todos.a = { id: 'a', name: 'Essay', hours: 2, due: '2026-12-25', planned: '2026-12-21', start: null, done: false, updatedAt: 1 }
    await db.saveDoc(doc)
    expect(await db.loadDoc()).toEqual(doc)
  })

  it('stores kv values, undefined when unset', async () => {
    const db = await openLocalDb(freshName())
    expect(await db.getKv('x')).toBeUndefined()
    await db.setKv('x', { a: 1 })
    expect(await db.getKv('x')).toEqual({ a: 1 })
  })
})
