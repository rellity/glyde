// What `os.ts` is on Windows, for a game that runs in Hermes: there it is an app for Android. Everything comes from the C++ around it, in
// `cpp/host.cpp`, which starts this program. It has nothing that JavaScript does not have by itself, so what is missing is made here.

import type { Threads } from '../core/background'
import type { FileInfo } from '../core/files'
import type { Pixels } from '../platform'
import type { System } from './system'

/** Next to the functions of `system.ts`, only here. */
interface Phone {
  log(level: 'log' | 'warn' | 'error', text: string): void
  /** In milliseconds. */
  now(): number
  homeFolder(): string
  /** From the files of the game, if the path is not a whole one. */
  readFile(path: string): Uint8Array<ArrayBuffer> | null
  readPart(path: string, at: number, length: number): Uint8Array<ArrayBuffer>
  /** Makes the folders that it needs. */
  writeFile(path: string, bytes: Uint8Array): void
  removeFile(path: string): void
  listFolder(path: string): { name: string; folder: boolean; size: number; changed: number }[]
  readPicture(file: Uint8Array): Pixels
  writePicture(width: number, height: number, pixels: Uint8Array): Uint8Array
  setting(name: string): string
  /** Says where it is then. */
  savePicture(name: string, png: Uint8Array): string
  end(): void
}
interface Alone { glydeSystem: System & Phone; /** Does what is due, and says how many milliseconds there is nothing to do. */ glydeTurn: () => number }
const world = globalThis as unknown as Alone & Record<string, unknown>
const phone = world.glydeSystem

// ------------------------------------------------------- what is missing

const say = (level: 'log' | 'warn' | 'error') => (...all: unknown[]) => phone.log(level, all.map((v) => {
  if (v instanceof Error) return `${v.stack ?? v}${v.cause ? `\nbecause of ${v.cause instanceof Error ? v.cause.stack : v.cause}` : ''}`
  if (typeof v !== 'object' || !v) return String(v)
  try { return JSON.stringify(v) } catch { return String(v) }
}).join(' '))
world.console = { log: say('log'), info: say('log'), debug: say('log'), warn: say('warn'), error: say('error') }
world.performance = { now: () => phone.now() }

interface Timer { at: number; every: number | null; run: () => void }
const timers = new Map<number, Timer>()
let last = 0
let soon: (() => void)[] = []
const wait = (run: (...a: any[]) => void, ms: number | undefined, every: boolean, with_: unknown[]) => {
  const time = Math.max(1, Number(ms) || 0)
  timers.set(++last, { at: phone.now() + time, every: every ? time : null, run: with_.length ? () => run(...with_) : run })
  return last
}
world.setTimeout = (run: () => void, ms?: number, ...with_: unknown[]) => wait(run, ms, false, with_)
world.setInterval = (run: () => void, ms?: number, ...with_: unknown[]) => wait(run, ms, true, with_)
world.clearTimeout = world.clearInterval = (id: number) => { timers.delete(id) }
world.setImmediate = (run: () => void) => { soon.push(run) }
/** One mistake must not stop everything else. */
const attempt = (run: () => void) => { try { run() } catch (error) { console.error(error) } }
world.glydeTurn = () => {
  const now = phone.now(), next = soon
  soon = []
  // Those that are due, the earliest first. What they start waits for the next time.
  const due = [...timers].filter(([, t]) => t.at <= now).sort(([, a], [, b]) => a.at - b.at)
  for (const [id, t] of due) {
    if (!timers.has(id)) continue
    if (t.every === null) timers.delete(id)
    else t.at = Math.max(now, t.at + t.every)
    attempt(t.run)
  }
  for (const run of next) attempt(run)
  if (soon.length) return 0
  let first = Infinity
  for (const t of timers.values()) first = Math.min(first, t.at)
  return Math.max(0, Math.min(1000, first - phone.now()))
}

// Otherwise a promise that fails with nobody waiting for it says nothing at all.
;(world.HermesInternal as { enablePromiseRejectionTracker?(how: object): void } | undefined)?.enablePromiseRejectionTracker?.({
  allRejections: true, onUnhandled: (_: number, error: unknown) => console.error(error),
})

class Signal {
  aborted = false
  reason: unknown
  onabort: ((e: unknown) => void) | null = null
  private heard: { run: (e: unknown) => void; once: boolean }[] = []
  addEventListener(_: 'abort', run: (e: unknown) => void, how?: { once?: boolean }): void { this.heard.push({ run, once: !!how?.once }) }
  removeEventListener(_: 'abort', run: (e: unknown) => void): void { this.heard = this.heard.filter((h) => h.run !== run) }
  throwIfAborted(): void { if (this.aborted) throw this.reason }
  end(reason: unknown): void {
    if (this.aborted) return
    this.aborted = true
    this.reason = reason ?? Object.assign(new Error('This was aborted'), { name: 'AbortError' })
    const e = { type: 'abort', target: this }
    this.onabort?.(e)
    for (const h of this.heard.splice(0)) h.run(e)
  }
}
world.AbortController ??= class { readonly signal = new Signal(); abort(reason?: unknown): void { this.signal.end(reason) } }
/** Text in files is always UTF-8. */
world.TextDecoder ??= class {
  decode(bytes: Uint8Array): string {
    let text = ''
    for (let i = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0; i < bytes.length;) {
      const b = bytes[i++]
      if (b < 0x80) { text += String.fromCharCode(b); continue }
      const more = b >= 0xf0 ? 3 : b >= 0xe0 ? 2 : b >= 0xc2 ? 1 : 0
      let code = b & (0x3f >> more), ok = more > 0 && b < 0xf5
      for (let n = 0; n < more && ok; n++) { if ((bytes[i] & 0xc0) === 0x80) code = code << 6 | bytes[i++] & 0x3f; else ok = false }
      text += ok && code <= 0x10ffff ? String.fromCodePoint(code) : '\ufffd'
    }
    return text
  }
}
world.TextEncoder ??= class {
  encode(text: string): Uint8Array {
    const out: number[] = []
    for (const letter of text) {
      let c = letter.codePointAt(0)!
      if (c >= 0xd800 && c < 0xe000) c = 0xfffd
      if (c < 0x80) out.push(c)
      else if (c < 0x800) out.push(0xc0 | c >> 6, 0x80 | c & 63)
      else if (c < 0x10000) out.push(0xe0 | c >> 12, 0x80 | c >> 6 & 63, 0x80 | c & 63)
      else out.push(0xf0 | c >> 18, 0x80 | c >> 12 & 63, 0x80 | c >> 6 & 63, 0x80 | c & 63)
    }
    return Uint8Array.from(out)
  }
}

// ------------------------------------------------------- the same as os.ts

export const HOME = phone.homeFolder()
export const FONTS = ['/system/fonts', '/product/fonts']
// For trying it on a computer with Linux.
export const MORE_FONTS = ['/usr/share/fonts']
export const USUAL_FONTS: [name: string, path: string, weight: number][] = [['Roboto', '/system/fonts/Roboto-Regular.ttf', 400]]

export const setting = (name: 'GLYDE_GPU' | 'GLYDE_GPU_CHECKS'): string | undefined => phone.setting(name) || undefined

export async function load(path: string): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = phone.readFile(path)
  if (!bytes) throw new Error(`There is no file ${path}`)
  return bytes
}
export const read = async (path: string): Promise<Uint8Array<ArrayBuffer> | null> => phone.readFile(path)
export const write = async (path: string, bytes: Uint8Array): Promise<void> => phone.writeFile(path, bytes)
export const remove = async (path: string): Promise<void> => phone.removeFile(path)
export async function list(folder: string): Promise<FileInfo[]> {
  return phone.listFolder(folder).flatMap(({ name, folder: more, size, changed }) => (more ? [] : [{ name, size, changed }]))
}

export function readText(path: string): string | null { const bytes = phone.readFile(path); return bytes && new TextDecoder().decode(bytes) }
export const writeText = (path: string, text: string): void => phone.writeFile(path, new TextEncoder().encode(text))
export const look = (folder: string): { name: string; folder: boolean }[] => phone.listFolder(folder).filter((e) => !e.name.includes('/'))
export const readParts = <T>(path: string, use: (part: (at: number, length: number) => Uint8Array) => T): T => use((at, length) => phone.readPart(path, at, length))
export const sizeOf = (path: string): number | null => phone.listFolder(path.replace(/\/[^/]*$/, '')).find((e) => !e.folder && path.endsWith(`/${e.name}`))?.size ?? null

export const picture = (file: Uint8Array): Pixels => phone.readPicture(file)
export const pictureFile = (width: number, height: number, pixels: Uint8Array): Uint8Array => phone.writePicture(width, height, pixels)
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
export function fromBase64(text: string): Uint8Array {
  const length = text.replace(/=+$/, '').length, out = new Uint8Array(Math.floor(length * 3 / 4))
  for (let i = 0, bits = 0, have = 0, at = 0; i < length; i++) {
    bits = (bits << 6 | LETTERS.indexOf(text[i])) & 0xffffff
    if ((have += 6) >= 8) out[at++] = bits >> (have -= 8) & 255
  }
  return out
}
/** Phones have no windows. */
export const alwaysFull = true
export const films = false
/** All kinds of sound, because reading them takes long in JavaScript here. */
export const readsAll = true

/** Next to the photos of the player. */
export async function savePicture(name: string, bytes: Uint8Array): Promise<string> { return phone.savePicture(name, bytes) }
export const quit = (): void => phone.end()

/** There is only one, so `background` works in between. */
export const threads: Threads | null = null
export const connect = (): System => phone
