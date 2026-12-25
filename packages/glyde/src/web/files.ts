import type { FileInfo, FileStore } from '../core/files'

// IndexedDB, because localStorage only takes text, and about 5 MB of it.

interface Kept { bytes: Uint8Array<ArrayBuffer>; changed: number }
const answer = <T>(request: IDBRequest<T>) => new Promise<T>((done, failed) => {
  request.onsuccess = () => done(request.result)
  request.onerror = () => failed(request.error)
})

let open: Promise<IDBDatabase> | null = null
const database = (): Promise<IDBDatabase> => (open ??= (async () => {
  const request = indexedDB.open('glyde', 1)
  request.onupgradeneeded = () => { request.result.createObjectStore('files') }
  const db = await answer(request)
  // Another tab may want to change it, and a browser may close it when it needs room.
  db.onversionchange = () => { db.close(); open = null }
  db.onclose = () => { open = null }
  return db
})().catch((error) => { open = null; throw error }))

/** Done when it is really on the disk, not when the browser has heard of it. */
async function change(work: (files: IDBObjectStore) => void): Promise<void> {
  const t = (await database()).transaction('files', 'readwrite')
  work(t.objectStore('files'))
  await new Promise<void>((done, failed) => { t.oncomplete = () => done(); t.onabort = t.onerror = () => failed(t.error) })
}

export const browserFiles: FileStore = {
  read: async (name) => (await answer<Kept | undefined>((await database()).transaction('files').objectStore('files').get(name)))?.bytes ?? null,
  write: (name, bytes) => change((f) => f.put({ bytes, changed: Date.now() } satisfies Kept, name)),
  remove: (name) => change((f) => f.delete(name)),
  async list() {
    const all: FileInfo[] = [], request = (await database()).transaction('files').objectStore('files').openCursor()
    await new Promise<void>((done, failed) => {
      request.onsuccess = () => {
        const at = request.result
        if (!at) { done(); return }
        const { bytes, changed } = at.value as Kept
        all.push({ name: String(at.key), size: bytes.length, changed })
        at.continue()
      }
      request.onerror = () => failed(request.error)
    })
    return all
  },
}
