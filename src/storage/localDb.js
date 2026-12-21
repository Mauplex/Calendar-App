import { openDB } from 'idb'

const DOC_KEY = 'doc'

export async function openLocalDb(name = 'calendar') {
  const db = await openDB(name, 1, {
    upgrade(d) {
      d.createObjectStore('kv')
    },
  })
  return {
    async loadDoc() {
      return (await db.get('kv', DOC_KEY)) ?? null
    },
    async saveDoc(doc) {
      await db.put('kv', doc, DOC_KEY)
    },
    getKv(key) {
      return db.get('kv', key)
    },
    async setKv(key, value) {
      await db.put('kv', value, key)
    },
  }
}
