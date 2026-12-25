// New code for a game that runs. `tool/hot.ts` prepared it: every file tells
// what is at its top, and lets us change that. After an edit the whole code of
// the game runs again, and then
// - all names in the old code get what they mean in the new one, so that what
//   is still held somewhere (a script, a callback) calls new functions
// - objects of an old class get the methods of the new one
// - what did not change stays the same object, with everything that happened to it
// Only what is made once, while a scene is set up, cannot be changed like that.
// Then this scene starts again, and everything outside of it stays.

import { Component, System, World } from '../ecs/world'
import { renew } from '../core/background'
import { Signal } from '../core/signal'
import { Font } from '../font'
import { Game, launch, type SceneClass, type Window } from '../game'
import { Shader } from '../gpu/shader'
import { Sheet } from '../gpu/sheet'
import { Scene } from '../scene'
import { Sound } from '../sound/sound'

type Class = new (...args: any[]) => any
type Bind = [get: () => unknown, set: (v: unknown) => void]
type Written = [hash: string, uses: string[]]
type Made = (this: object) => unknown
interface Shape { all: string; hidden: boolean; fields: Record<string, [kind: 'plain' | 'function' | 'systems' | 'made', hash: string, make?: Made]> }
/** One name at the top of a file. */
interface Top {
  written: Written; before: Written | null
  bind: Bind | null
  /** The same name in code from before. */
  old: Bind[]
  /** For values: what it was when it was made, before the game changed it. Null for what cannot be told. */
  print: string | null
  changed: boolean
  round: number
}
interface Kind { id: string; versions: Class[]; shape: Shape; before: Shape | null }

const tops = new Map<string, Top>()
const kinds = new Map<string, Kind>()
const kindOf = new Map<object, Kind>()
const defaults = new Map<string, string>()
/** Values that components had by default, for entities that still have them. */
let refits: { type: Component<any>; before: Record<string, unknown> }[] = []
let round = 0
/** Pictures and sounds whose file changed. */
let reloads: { load(): Promise<void> }[] = []
let main: Class | null = null

/** What the tools call components and so on. */
export const nameOf = new Map<unknown, string>()

// --- What something is made of ---------------------------------------------

const LIMIT = 300_000
/** Describes a value, so that two can be compared. `code`: there are functions in it, so equal is not certain. */
function print(value: unknown): { text: string; code: boolean } {
  const parts: string[] = [], seen = new Map<object, number>()
  let code = false, count = 0, sum = 0
  const add = (v: unknown): void => {
    if (++count > LIMIT) { code = true; return }
    if (typeof v === 'function') { code = true; parts.push(v.toString()); return }
    if (typeof v !== 'object' || v === null) { parts.push(typeof v, String(v)); return }
    const at = seen.get(v)
    if (at !== undefined) { parts.push(`#${at}`); return }
    seen.set(v, seen.size)
    if (ArrayBuffer.isView(v)) {
      const b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
      for (let i = 0; i < b.length; i++) sum = Math.imul(sum ^ b[i], 16777619) >>> 0
      parts.push(v.constructor.name, String(b.length), String(sum))
    } else if (v instanceof Signal) { parts.push('signal'); add(v.peek()) }
    else if (v instanceof Map || v instanceof Set) { parts.push(v.constructor.name); for (const e of v) add(e) }
    else {
      parts.push(Object.getPrototypeOf(v)?.constructor?.name ?? '')
      for (const k of Object.keys(v)) {
        // These are numbered as they come.
        if (k === 'id' && !isPlain(v)) continue
        parts.push(k); add((v as Record<string, unknown>)[k])
      }
      parts.push(')')
    }
  }
  add(value)
  return { text: parts.join('\0'), code }
}
const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null)

/** Makes the old one like the new one, for all who hold it. Gives back which one to use. */
function merge(old: any, next: any, depth = 0): unknown {
  if (old === next || typeof old !== 'object' || typeof next !== 'object' || !old || !next || depth > 20) return next
  if (old instanceof Component && next instanceof Component) {
    const before = { ...old.defaults }
    refits.push({ type: old, before })
    replace(old.defaults, next.defaults)
    return old
  }
  if (old instanceof System && next instanceof System) return Object.assign(old, next)
  if (old instanceof Signal && next instanceof Signal) { old.value = next.peek(); return old }
  if (old instanceof Shader && next instanceof Shader) return Object.assign(old, next)
  if ((old instanceof Sheet && next.constructor === old.constructor) || (old instanceof Sound && next instanceof Sound)) {
    if (old instanceof Sheet && !old.url) return next
    // The old picture is there until the new one is.
    const { pixels, width, height, source, channels, rate, ...rest } = next
    Object.assign(old, rest)
    if (old instanceof Sheet) reloads.push({ load: async () => { await old.load(); old.version++ } })
    else reloads.push(old)
    return old
  }
  if (old instanceof Font && next instanceof Font) { reloads.push(old); return Object.assign(old, next) }
  if (Array.isArray(old) && Array.isArray(next)) {
    next.forEach((v, i) => { next[i] = merge(old[i], v, depth + 1) })
    return Object.isFrozen(old) ? next : (old.splice(0, old.length, ...next), old)
  }
  if (isPlain(old) && isPlain(next)) {
    for (const k of Object.keys(next)) if (!Object.isFrozen(next)) next[k] = merge(old[k], next[k], depth + 1)
    return Object.isFrozen(old) ? next : replace(old, next)
  }
  return next
}
function replace<T extends object>(old: T, next: T): T {
  for (const k of Object.keys(old)) if (!(k in next)) delete old[k as keyof T]
  return Object.assign(old, next)
}

/** Would this be different if it were made now? */
function differs(id: string, seen = new Set<string>()): boolean {
  id = defaults.get(id) ?? id
  const t = tops.get(id)
  if (!t || seen.has(id)) return false
  seen.add(id)
  if (t.round !== round) return false
  if (t.changed) return true
  const kind = kinds.get(id)
  // A value says by itself whether it is another one.
  if (t.print !== null && !kind) return false
  return (t.before !== null && t.written[0] !== t.before[0]) || t.written[1].some((u) => differs(u, seen))
}

export const hot = {
  /** Called at the top of each file. */
  module(file: string, written: Record<string, Written>, main?: string) {
    if (main) defaults.set(`${file}#default`, main)
    for (const [name, w] of Object.entries(written)) {
      const id = `${file}#${name}`, t = tops.get(id)
      if (t) Object.assign(t, { before: t.written, written: w, changed: false, round })
      else tops.set(id, { written: w, before: null, bind: null, old: [], print: null, changed: false, round })
    }
    return {
      /** The value of a name. Gives the one from before if that was made the same way. */
      keep(name: string, value: unknown): unknown {
        const id = `${file}#${name}`, t = tops.get(id)!
        // A function comes with everything it was made from.
        if (typeof value === 'function') return value
        const { text, code } = print(value), before = t.print
        t.print = text
        const old = t.bind?.[0]()
        // Functions can look the same and know something else.
        const sure = !code || (t.before?.[0] === t.written[0] && !t.written[1].some((u) => differs(u)))
        if (before === text && sure) return old
        const kept = before === null ? value : merge(old, value)
        // These are changed in place, and do not concern what is there already.
        const quiet = [Component, System, Signal, Sheet, Sound, Font, Shader].some((c) => kept instanceof c)
        t.changed = before !== null && !quiet
        if (typeof kept === 'object' && kept !== null) nameOf.set(kept, name)
        return kept
      },
      bind(all: Record<string, Bind>) {
        for (const [name, bind] of Object.entries(all)) {
          const t = tops.get(`${file}#${name}`)!
          if (t.bind) t.old.push(t.bind)
          t.bind = bind
        }
      },
      type(name: string, type: Class, shape: Shape) {
        const id = `${file}#${name}`
        let kind = kinds.get(id)
        if (kind) Object.assign(kind, { before: kind.shape, shape })
        else kinds.set(id, (kind = { id, versions: [], shape, before: null }))
        // What was made from an older class now looks things up in the new one.
        for (const old of kind.versions) {
          for (const key of Reflect.ownKeys(old.prototype)) delete old.prototype[key as string]
          Object.setPrototypeOf(old.prototype, type.prototype)
        }
        kind.versions.push(type)
        kindOf.set(type, kind)
      },
    }
  },
  /** For data in a file of its own, such as a level. */
  data(file: string, value: unknown): unknown {
    const m = hot.module(file, { data: ['', []] }, `${file}#data`)
    const v = m.keep('data', value)
    m.bind({ data: [() => v, () => {}] })
    return v
  },
}

/** The classes of an object that are in the game, from its own to the first one of the engine. */
function kindsOf(o: object): Kind[] {
  const found: Kind[] = []
  for (let p = Object.getPrototypeOf(o); p; p = Object.getPrototypeOf(p)) {
    const kind = Object.hasOwn(p, 'constructor') && kindOf.get(p.constructor)
    if (kind) found.push(kind)
  }
  return found
}

/** Every object that the game can get to. */
function reach(from: unknown[], see: (o: object) => void): void {
  const seen = new Set<object>(), next = [...from]
  while (next.length && seen.size < LIMIT) {
    const o = next.pop()
    if (typeof o !== 'object' || o === null || seen.has(o) || ArrayBuffer.isView(o) || o instanceof Game || o instanceof ArrayBuffer) continue
    if (typeof Node === 'function' && o instanceof Node) continue
    seen.add(o)
    see(o)
    if (o instanceof Map) for (const [k, v] of o) next.push(k, v)
    else if (o instanceof Set) next.push(...o)
    else if (o instanceof Signal) next.push(o.peek())
    for (const k of Object.keys(o)) {
      const d = Object.getOwnPropertyDescriptor(o, k)
      if (d && 'value' in d && typeof d.value === 'object') next.push(d.value)
    }
  }
}

/** New code is there: what does it mean for the game? */
export type Swapped = 'kept' | 'scene' | 'reload'

/** Fields of an object that lives. False if it would need one that only a new object gets. */
function mend(o: Record<string, unknown>, kind: Kind, scene: boolean): boolean {
  const { shape, before } = kind
  if (!before) return true
  if (before.all !== shape.all && (before.hidden || shape.hidden)) return false
  for (const [name, [type, hash, make]] of Object.entries(shape.fields)) {
    const was = before.fields[name]
    if (type === 'plain') {
      const value = make!.call(o)
      // What the game changed itself stays.
      if (!was ? !(name in o) : was[1] !== hash && was[0] === 'plain' && Object.is(o[name], was[2]!.call(o))) o[name] = value
    } else if (type === 'function') { if (!was || typeof o[name] === 'function') o[name] = make!.call(o) }
    else if (type === 'systems' && scene) {
      const old = o[name] as unknown[], next = make!.call(o) as unknown[]
      if (!Array.isArray(old)) continue
      const same = was?.[1] === hash, left = [...old]
      const list = next.map((n: any, i) => {
        if (old.includes(n) || nameOf.has(n)) return n
        // One that was made right here. What it knows should not get lost.
        const j = same ? i : left.findIndex((l: any) => l?.constructor === n?.constructor && !(l instanceof System) && !nameOf.has(l))
        const mine: any = same ? old[j] : left[j]
        if (!mine || mine.constructor !== n.constructor) return n
        if (!same) left.splice(j, 1)
        return mine instanceof System ? Object.assign(mine, n) : mine
      })
      // The game may have added some.
      if (same) list.push(...old.slice(next.length))
      old.splice(0, old.length, ...list)
    } else if ((!was && !(name in o)) && !scene) return false
  }
  return true
}

/** Components that got other fields. False if a world cannot follow. */
function refit(world: World): boolean {
  const tables = (world as any).tables as Map<unknown, any>, top = (world as any).top as number
  for (const { type, before } of refits) {
    const table = tables.get(type), now = type.defaults as Record<string, unknown>
    if (!table) continue
    for (const name of Object.keys(before)) if (!(name in now)) delete table.columns[name]
    for (const [name, value] of Object.entries(now)) {
      const isNew = !(name in before)
      if (!isNew && typeof before[name] !== typeof value) return false
      if (isNew) table.column(name, value)
      const column = table.columns[name], was = typeof before[name] === 'boolean' ? Number(before[name]) : before[name]
      if (isNew || typeof value !== 'object') for (let i = 0; i < top; i++) if (table.has[i] && (isNew || Object.is(column[i], was))) column[i] = typeof value === 'object' ? structuredClone(value) : value
    }
  }
  return true
}

let game: Game | null = null
export const current = (): Game | null => game

/** Every number, text, switch and signal at the top of the files of the game. */
export function* values(): Generator<[id: string, value: unknown]> {
  for (const [id, { bind }] of tops) {
    const v = bind?.[0]()
    if (['number', 'string', 'boolean'].includes(typeof v) || v instanceof Signal) yield [id, v]
  }
}
/** Changes one, for all code that knows it. */
export function assign(id: string, value: unknown): void {
  const t = tops.get(id), v = t?.bind?.[0]()
  if (v instanceof Signal) v.value = value
  else if (t?.bind) for (const [, set] of [t.bind, ...t.old]) set(value)
}

/** Starts the game the first time, and brings new code into it after that. `url` is where the code is. */
export async function begin(Main: new () => Window, url: string): Promise<Game> {
  ;(globalThis as { glydeCode?: string }).glydeCode = url
  if (!main) {
    main = Main
    const started = await launch(Main)
    game = started
    game.keeps = true
    return started
  }
  fresh = Main
  return game!
}
let fresh: Class | null = null

/** `load` runs the new code. */
export async function swap(load: () => Promise<unknown>): Promise<Swapped> {
  if (!game?.scene) return 'reload'
  round++
  refits = []
  reloads = []
  fresh = null
  renew()
  await load()
  // It did not come from here, or it is about how the game starts.
  if (!fresh || !main || kindOf.get(fresh) !== kindOf.get(main) || !kindOf.get(fresh)) return 'reload'
  const window = kindOf.get(fresh)!
  if (window.before && window.before.all !== window.shape.all) return 'reload'
  for (const { bind, old } of tops.values()) if (bind) for (const [, set] of old) set(bind[0]())
  await Promise.all(reloads.map((r) => r.load()))

  const scene = game.broken ?? game.scene
  const own = kindsOf(scene)
  // Made by a function, so nobody knows its new class.
  if (!own.length || kindOf.get(scene.constructor) !== own[0]) return 'reload'
  let fits = own.every((k) => !differs(k.id))
  const live = [...tops.values()].map((t) => t.bind?.[0]())
  if (fits) reach([scene, ...live], (o) => {
    if (o instanceof World) fits &&= refit(o)
    else for (const kind of kindsOf(o)) fits &&= mend(o as Record<string, unknown>, kind, o === scene)
  })
  if (fits && scene.assets.length) {
    // One that was added.
    await Promise.all(scene.assets.map((a) => a.load()))
  }
  if (!fits) {
    await game.go(own[0].versions.at(-1) as SceneClass)
    return 'scene'
  }
  if (game.broken) game.mend()
  else rebuild(game, scene)
  return 'kept'
}

/** The interface again, scrolled to where it was. */
function rebuild(game: Game, scene: Scene): void {
  const places = (n: any, path = ''): [string, number][] => [...(n.scrollY ? [[path, n.scrollY] as [string, number]] : []), ...n.children.flatMap((c: any, i: number) => places(c, `${path}/${i}`))]
  const inner = game as any
  const before = places(inner.root)
  inner.disposeUI()
  inner.root.onChange = null
  game.build(scene)
  for (const [path, y] of before) {
    const at = path.split('/').slice(1).reduce((n: any, i) => n?.children[Number(i)], inner.root)
    if (at) at.scrollY = y
  }
}
