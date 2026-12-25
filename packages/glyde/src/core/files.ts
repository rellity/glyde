import { platform } from '../platform'

/** What `files.list` tells. `changed` is a time like that of `Date.now()`. */
export interface FileInfo { name: string; size: number; changed: number }
/** Where files are kept. Names have been checked. */
export interface FileStore {
  read(name: string): Promise<Uint8Array<ArrayBuffer> | null>
  write(name: string, bytes: Uint8Array<ArrayBuffer>): Promise<void>
  remove(name: string): Promise<void>
  list(): Promise<FileInfo[]>
}

/** For tests, where there is no platform. */
const kept = new Map<string, { bytes: Uint8Array<ArrayBuffer>; changed: number }>()
const inMemory: FileStore = {
  read: async (name) => kept.get(name)?.bytes.slice() ?? null,
  write: async (name, bytes) => { kept.set(name, { bytes: bytes.slice(), changed: Date.now() }) },
  remove: async (name) => { kept.delete(name) },
  list: async () => [...kept].map(([name, { bytes, changed }]) => ({ name, size: bytes.length, changed })),
}
const store = (): FileStore => platform(true)?.files ?? inMemory

function check(name: string): string {
  if (!/^[\w-]+(\/[\w-]+)*(\.\w+)?$/.test(name)) throw new Error(`Not a name for a file: ${name}. Use letters, digits, - and /, and an ending if you like, as in my-game/slots/1.json.`)
  // Windows keeps these for devices, in every folder.
  if (/(^|\/)(con|prn|aux|nul|com\d|lpt\d)(\.|\/|$)/i.test(name)) throw new Error(`Windows cannot have a file with the name ${name}`)
  return name
}

/** One after the other, so that the last one wins, and reading sees what was written just before. */
let queue: Promise<unknown> = Promise.resolve()
function next<T>(work: () => Promise<T>): Promise<T> {
  const mine = queue.then(work)
  queue = mine.catch(() => {})
  return mine
}

/**
 * Files that are still there the next time: saved games, levels that players made, pictures. For settings and
 * other small things, `saved` is easier. Start names with that of your game, because games may share the place.
 *
 *     await files.write('my-game/slots/1.json', { level: 3, hero })
 *     const slot = await files.json<Slot>('my-game/slots/1.json')   // null if it is not there
 */
export const files = {
  /** Text and bytes stay as they are, and everything else becomes JSON. Fails if there is no room. */
  write: async (name: string, content: unknown): Promise<void> => {
    check(name)
    let bytes: Uint8Array<ArrayBuffer>
    if (content instanceof Uint8Array) bytes = new Uint8Array(content)
    else {
      const text = typeof content === 'string' ? content : JSON.stringify(content)
      if (text === undefined) throw new Error(`${name} cannot be written, because JSON cannot hold ${typeof content}`)
      bytes = new TextEncoder().encode(text)
    }
    return next(() => store().write(name, bytes))
  },
  bytes: async (name: string): Promise<Uint8Array<ArrayBuffer> | null> => { check(name); return next(() => store().read(name)) },
  text: async (name: string): Promise<string | null> => { const b = await files.bytes(name); return b && new TextDecoder().decode(b) },
  json: async <T>(name: string): Promise<T | null> => {
    const text = await files.text(name)
    if (text === null) return null
    try { return JSON.parse(text) as T } catch (error) { throw new Error(`${name} is not JSON`, { cause: error }) }
  },
  /** What there is, by name. With a folder such as `my-game/slots`, only what is in it. */
  list: async (folder = ''): Promise<FileInfo[]> => {
    const all = await next(() => store().list())
    return all.filter((f) => !folder || f.name.startsWith(folder.replace(/\/?$/, '/'))).sort((a, b) => (a.name < b.name ? -1 : 1))
  },
  /** Fine if it was not there. */
  remove: async (name: string): Promise<void> => { check(name); return next(() => store().remove(name)) },
}
