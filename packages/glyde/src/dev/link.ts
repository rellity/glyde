// The end of the tools that is in the game. It tells what is in the scene and
// does what the panel asks for. The panel is a page of its own (`panel.ts`), so
// it also works for a game on a phone or in a window of Windows. While no panel
// is open, nothing here runs.

import { Body, Label, Shape, Sprite, Transform } from '../components'
import { alpha, channels, color, rgb } from '../core/color'
import { Signal } from '../core/signal'
import { DebugView, type DebugNumbers } from '../debug'
import { Component, Entity, type Runner } from '../ecs/world'
import { KIND, NO_CLIP, type Quads } from '../gpu/quads'
import { Scene } from '../scene'
import { assign, current, nameOf, values } from './hot'

/** One value, in a form that can be sent. */
export interface Value { name: string; kind: 'number' | 'boolean' | 'text' | 'color' | 'other'; value: number | boolean | string }
export interface Row { row: number; name: string; parts: string[]; depth: number }
export interface Report {
  scene: string; paused: boolean; rate: number; outlines: boolean; picking: boolean; steps: number
  count: number; rows?: Row[]
  picked?: { row: number; name: string; parts: { name: string; values: Value[] }[] } | null
  fields?: Value[]
  values?: { file: string; values: Value[] }[]
  speed?: { gaps: number[]; step: number; draw: number; quads: number; calls: number; bodies: number; systems: { name: string; ms: number }[] }
  log: { kind: string; text: string }[]
}
export type Tab = 'entities' | 'scene' | 'values' | 'speed' | 'log'
/** What the panel asks for. */
export type Wish =
  | { look: Tab; find: string } | { pick: number | null } | { picking: boolean }
  | { rate: number } | { step: number } | { restart: true } | { outlines: boolean }
  | { set: 'part'; part: string; name: string; value: Value['value'] } | { set: 'scene' | 'value'; name: string; value: Value['value'] }

const EVERY = 200, MOST = 1000
const MARK = rgb(255, 90, 220)
/** Fields that every scene has. */
const SKIP = new Set(['world', 'camera', 'game', 'input', 'audio', 'before', 'outer', 'tasks', 'handPen', 'screen', 'actions', 'assets', 'land', 'view'])
/** Fields with these names are colors, although they are kept as numbers. */
const COLORS = /^(fill|color|tint|flash|border|shadow|to|glowColor)$/
const hex = (c: number) => { const [r, g, b, a] = channels(c); return `#${[r, g, b, Math.round(a * 255)].map((v) => v.toString(16).padStart(2, '0')).join('')}` }

function describe(name: string, v: unknown): Value {
  if (v instanceof Signal) return describe(name, v.peek())
  if (typeof v === 'number') return COLORS.test(name) ? { name, kind: 'color', value: hex(v) } : { name, kind: 'number', value: Number.isFinite(v) ? v : String(v) }
  if (typeof v === 'boolean') return { name, kind: 'boolean', value: v }
  if (typeof v === 'string') return { name, kind: /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(v) ? 'color' : 'text', value: v }
  return { name, kind: 'other', value: summary(v) }
}
function summary(v: unknown): string {
  if (v === null || v === undefined) return String(v)
  if (typeof v === 'function') return 'function'
  if (Array.isArray(v) || ArrayBuffer.isView(v)) return `${v.constructor.name} (${(v as unknown[]).length})`
  if (v instanceof Entity) return v.alive ? `entity ${v.index}` : 'entity, gone'
  if (v instanceof Map || v instanceof Set) return `${v.constructor.name} (${v.size})`
  const name = nameOf.get(v) ?? (v as object).constructor?.name ?? 'object'
  if (name !== 'Object') return name
  try { const text = JSON.stringify(v); return text.length > 80 ? text.slice(0, 80) + '…' : text } catch { return 'object' }
}

/** `what` is the name of this game in the panel. `edited` gets the number of new code, where that comes this way. */
export function connect(engine: object, url: string, what: string, edited?: (code: number) => void): void {
  for (const [name, v] of Object.entries(engine)) if (typeof v === 'object' && v !== null) nameOf.set(v, name)
  const log: Report['log'] = []
  const write = (kind: string, args: unknown[]) => {
    log.push({ kind, text: args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.stack ?? a.message : summary(a))).join(' ').slice(0, 2000) })
    if (log.length > 200) log.shift()
  }
  for (const kind of ['log', 'info', 'warn', 'error'] as const) {
    const real = console[kind].bind(console)
    console[kind] = (...args: unknown[]) => { write(kind, args); real(...args) }
  }
  globalThis.addEventListener?.('error', (e) => write('error', [(e as ErrorEvent).error ?? (e as ErrorEvent).message]))
  globalThis.addEventListener?.('unhandledrejection', (e) => write('error', [(e as PromiseRejectionEvent).reason]))

  let socket: WebSocket
  let timer: ReturnType<typeof setInterval> | undefined
  let tab: Tab = 'entities', find = '', picked: Entity | null = null, picking = false
  let gaps: number[] = [], numbers: DebugNumbers = { step: 0, draw: 0, quads: 0, calls: 0 }
  /** Milliseconds of each system since the last report. */
  let times = new Map<Runner, number>()
  let steps = 0, watched: Scene | null = null
  let undo: (() => void)[] = []
  /** Without the numbers of F2, which are in the panel. */
  let outlines: DebugView | null = null

  /** Puts a clock around everything that runs in a step. */
  const measure = (scene: Scene | null) => {
    for (const f of undo.splice(0)) f()
    watched = scene
    times = new Map()
    if (!scene) return
    const time = (o: any, name: string, key: Runner) => {
      const own = Object.hasOwn(o, name), real = o[name]
      o[name] = function (this: unknown, ...args: unknown[]) {
        const from = performance.now()
        try { return real.apply(this, args) } finally { times.set(key, (times.get(key) ?? 0) + performance.now() - from) }
      }
      undo.push(() => { if (own) o[name] = real; else delete o[name] })
    }
    for (const s of scene.systems) time(s, 'run', s)
    if (scene.step !== Scene.prototype.step) time(scene, 'step', scene as unknown as Runner)
  }

  const nameEntities = (scene: Scene) => {
    const names = new Map<number, string>()
    const add = (v: unknown, name: string) => { if (v instanceof Entity && v.alive && v.world === scene.world && !names.has(v.index)) names.set(v.index, name) }
    for (const [k, v] of Object.entries(scene)) {
      if (Array.isArray(v)) v.slice(0, MOST).forEach((e, i) => add(e, `${k}[${i}]`))
      else add(v, k)
    }
    // And those that something else keeps, such as the parts of a truck.
    for (const [k, v] of Object.entries(scene)) if (typeof v === 'object' && v !== null && !(v instanceof Entity) && !SKIP.has(k)) for (const [inner, e] of Object.entries(v)) add(e, Array.isArray(v) ? `${k}[${inner}]` : `${k}.${inner}`)
    return names
  }
  /** The tables of a world, with names. */
  const parts = (scene: Scene): [Component<any>, string][] => [...((scene.world as any).tables as Map<Component<any>, unknown>).keys()].map((c, i) => [c, nameOf.get(c) ?? `Component ${i}`])

  const report = (): Report | null => {
    const game = current(), scene = game?.scene
    if (!game || !scene) return null
    const { world } = scene
    const r: Report = {
      scene: scene.constructor.name, paused: game.rate === 0, rate: game.rate, outlines: outlines !== null, picking, steps: scene.steps, count: world.count, log: log.splice(0),
    }
    if (tab === 'entities') {
      const known = parts(scene), names = nameEntities(scene), rows: Row[] = []
      const wanted = find.toLowerCase()
      const visit = (e: number, depth: number) => {
        if (rows.length >= MOST) return
        const has = known.filter(([c]) => world.has(e, c)).map(([, n]) => n)
        // What is special about it says more than that it has a place.
        const words = has.includes('Label') ? String(world.view(e, Label).text).slice(0, 30) : ''
        const name = names.get(e) ?? has.find((n) => !(n in engine)) ?? (words ? `“${words}”` : undefined) ?? has.find((n) => n !== 'Transform') ?? 'entity'
        if (!wanted || `${name} ${has.join(' ')} ${e}`.toLowerCase().includes(wanted)) rows.push({ row: e, name, parts: has, depth: wanted ? 0 : depth })
        for (const c of world.childrenOf(e)) visit(c, depth + 1)
      }
      const top = (world as any).top as number, live = (world as any).live as Uint8Array
      for (let e = 0; e < top; e++) if (live[e] && world.parents[e] < 0) visit(e, 0)
      r.rows = rows
      if (picked && (!picked.alive || picked.world !== world)) picked = null
      r.picked = picked && {
        row: picked.index, name: names.get(picked.index) ?? `entity ${picked.index}`,
        parts: known.filter(([c]) => picked!.has(c)).map(([c, name]) => ({ name, values: Object.keys(c.defaults).map((k) => describe(k, picked!.get(c)[k])) })),
      }
    } else if (tab === 'scene') {
      r.fields = Object.entries(scene).filter(([k]) => !SKIP.has(k)).map(([k, v]) => describe(k, v))
    } else if (tab === 'values') {
      const files = new Map<string, Value[]>()
      for (const [id, v] of values()) {
        const [file, name] = id.split('#')
        files.set(file, [...files.get(file) ?? [], describe(name, v)])
      }
      r.values = [...files].map(([file, values]) => ({ file, values }))
    } else if (tab === 'speed') {
      const n = Math.max(1, scene.steps - steps)
      r.speed = {
        gaps: gaps.splice(0), ...numbers, bodies: world.query([Transform, Body]).count,
        systems: [...times].map(([s, ms], i) => ({ name: (s as unknown) === scene ? 'step()' : nameOf.get(s) ?? (s.constructor.name === 'System' ? `system ${i + 1}` : s.constructor.name), ms: ms / n })),
      }
      times = new Map()
    }
    steps = scene.steps
    return r
  }

  const send = () => {
    const scene = current()?.scene ?? null
    if ((tab === 'speed' ? scene : null) !== watched) measure(tab === 'speed' ? scene : null)
    const r = report()
    if (r && socket.readyState === 1) socket.send(JSON.stringify(r))
  }

  /** The smallest thing at a place, since a large one is often the ground. */
  const at = (scene: Scene, x: number, y: number): Entity | null => {
    const { world } = scene
    const { entities, count } = world.query([Transform])
    let best: Entity | null = null, size = Infinity
    for (let i = 0; i < count; i++) {
      const e = world.entity(entities[i]), box = boxOf(scene, e, 1)
      const area = box.hx * box.hy
      if (area < size && Math.abs(x - box.x) <= box.hx && Math.abs(y - box.y) <= box.hy && !scene.isOverlay(e.index)) { best = e; size = area }
    }
    return best
  }

  const wish = (w: Wish) => {
    const game = current(), scene = game?.scene
    if (!game || !scene) return
    if ('look' in w) { tab = w.look; find = w.find }
    else if ('pick' in w) picked = w.pick === null ? null : scene.world.entity(w.pick)
    else if ('picking' in w) {
      picking = w.picking
      if (picking) scene.pointerDown = (p) => {
        picking = false
        delete (scene as Partial<Scene>).pointerDown
        picked = at(scene, p.x, p.y)
        send()
      }
      else if (Object.hasOwn(scene, 'pointerDown')) delete (scene as Partial<Scene>).pointerDown
    }
    else if ('rate' in w) game.rate = Math.max(0, Math.min(8, w.rate))
    else if ('step' in w) { game.rate = 0; for (let i = 0; i < Math.min(600, w.step) && current()?.scene === scene; i++) scene.tick() }
    else if ('restart' in w) { picked = null; void game.go(scene.constructor as new () => Scene) }
    else if ('outlines' in w) outlines = w.outlines ? new DebugView() : null
    else if (w.set === 'value') assign(w.name, read(w.value, [...values()].find(([id]) => id === w.name)?.[1]))
    else if (w.set === 'scene') {
      const o = scene as unknown as Record<string, unknown>, v = o[w.name]
      if (v instanceof Signal) v.value = read(w.value, v)
      else o[w.name] = read(w.value, v)
    } else if (w.set === 'part') {
      const type = parts(scene).find(([, n]) => n === w.part)?.[0]
      if (type && picked?.has(type)) { const o = picked.get(type); o[w.name] = read(w.value, o[w.name]) }
    }
    game.wake()
    send()
  }

  const watch = (on: boolean) => {
    const game = current()
    clearInterval(timer)
    if (on) timer = setInterval(send, EVERY)
    else { measure(null); picked = outlines = null }
    if (game) game.tools = on ? {
      world: (quads: Quads, scene: Scene, blend: number) => {
        outlines?.world(quads, scene, blend)
        if (!picked?.alive || picked.world !== scene.world || !picked.has(Transform)) return
        const { x, y, hx, hy } = boxOf(scene, picked, blend), line = 2 / scene.camera.zoom
        quads.add(KIND.shape, x, y, hx + line * 2, hy + line * 2, alpha(MARK, 0.12), NO_CLIP, 0, MARK, line)
      },
      note: (gap: number, n: DebugNumbers) => { if (gap > 0) gaps.push(gap); if (gaps.length > 240) gaps = gaps.slice(-240); numbers = n },
    } : null
    game?.wake()
  }

  const open = () => {
    socket = new WebSocket(`${url}&what=${encodeURIComponent(what)}`)
    socket.onmessage = ({ data }) => {
      const m = JSON.parse(String(data)) as { tools: boolean } | { code: number } | Wish
      if ('tools' in m) {
        // The game may still be loading.
        if (m.tools && !current()) { setTimeout(() => socket.onmessage?.({ data } as MessageEvent), 200); return }
        watch(m.tools)
      } else if ('code' in m) edited?.(m.code)
      else wish(m)
    }
    socket.onclose = () => { watch(false); setTimeout(open, 2000) }
  }
  open()
}

/** The new value, in the form that the old one had. */
function read(to: Value['value'], old: unknown): unknown {
  if (old instanceof Signal) old = old.peek()
  if (typeof old === 'number') return typeof to === 'string' && to.startsWith('#') ? color(to as `#${string}`) : Number(to)
  return typeof old === 'boolean' ? Boolean(to) : String(to)
}

function boxOf(scene: Scene, e: Entity, blend: number): { x: number; y: number; hx: number; hy: number } {
  const place = scene.placeOf(e, blend), { scale } = place
  const { x, y } = scene.view ? scene.view.project(place.x, place.y, place.level, place.up) : place
  let w = 16, h = 16, ox = 0, oy = 0
  if (e.has(Sprite)) {
    const s = e.get(Sprite)
    w = s.width || s.sheet?.frameWidth || w; h = s.height || s.sheet?.frameHeight || h
    ox = (0.5 - s.anchorX) * w; oy = (0.5 - s.anchorY) * h
  } else if (e.has(Shape)) { const s = e.get(Shape); w = s.width; h = s.height }
  else if (e.has(Body)) { const b = e.get(Body); w = b.width || b.radius * 2; h = b.height || b.radius * 2 }
  return { x: x + ox * scale, y: y + oy * scale, hx: w * scale / 2, hy: h * scale / 2 }
}
