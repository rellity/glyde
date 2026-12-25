// The rules, without a screen: who rolls where, and whose paint is on the floor.

import { HEIGHT, WIDTH, type Arena, type Rect } from './arenas'

export const SIZE = 11
/** A cell of the floor, for counting. */
export const CELL = 4
const COLUMNS = WIDTH / CELL, ROWS = HEIGHT / CELL
export const FREE = 255, WALL = 254

/** How fast it goes on the paint of nobody, its own, and that of others. */
const SPEED = { none: 150, own: 196, other: 104 }
const BRUSH = 13, WIDE = 25
const DASH = { speed: 430, seconds: 0.17, rest: 1.3 }
const SWEEP = 24

export type Kind = 'splash' | 'wide'
export interface Item { kind: Kind; x: number; y: number; age: number }

/** What somebody wants to do now. */
export interface Wish { x: number; y: number; dash: boolean }

export class Roller {
  vx = 0
  vy = 0
  /** Where it looks. */
  angle = 0
  /** How far it has come, so that its stripes turn. */
  rolled = 0
  dash = 0
  rest = 0
  dizzy = 0
  wide = 0
  /** On its way through a pipe: where it will come out, and when. */
  pipe: { x: number; y: number; left: number } | null = null
  /** Not into the next pipe right away. */
  piped = 0
  wish: Wish = { x: 0, y: 0, dash: false }
  private lastX = NaN
  private lastY = 0
  constructor(readonly id: number, public x: number, public y: number) { this.angle = Math.atan2(-y, -x) }
  get brush(): number { return this.wide > 0 ? WIDE : BRUSH }
  /** Far enough since the last time to paint again? */
  moved(): boolean {
    if (Math.hypot(this.x - this.lastX, this.y - this.lastY) < 4) return false
    this.lastX = this.x
    this.lastY = this.y
    return true
  }
}

/** What can be seen and heard of it. */
export interface Events {
  /** Null wipes the floor. */
  paint(x: number, y: number, radius: number, who: number | null): void
  splash(x: number, y: number, radius: number, who: number): void
  dash(who: Roller): void
  hit(by: Roller, who: Roller): void
  took(who: Roller, item: Item): void
  pipe(who: Roller, out: boolean): void
}
const NOBODY: Events = { paint() {}, splash() {}, dash() {}, hit() {}, took() {}, pipe() {} }

export const STARTS = [[-280, -160], [280, 160], [280, -160], [-280, 160]] as const

export class Court {
  readonly rollers: Roller[]
  readonly items: Item[] = []
  readonly counts: number[]
  readonly floor = new Uint8Array(COLUMNS * ROWS).fill(FREE)
  /** Cells without walls. */
  readonly cells: number
  readonly sweeper: { x: number; y: number; vx: number; vy: number } | null
  time = 0
  events: Events = NOBODY
  private nextItem = 4

  constructor(readonly arena: Arena, ids: readonly number[], private seed = 1) {
    const inPipes = arena.pipes.length > 0
    this.rollers = ids.map((id) => {
      const [x, y] = STARTS[id]
      // The corners belong to the pipes.
      return new Roller(id, inPipes ? x * 0.6 : x, y)
    })
    this.counts = [0, 0, 0, 0]
    let cells = 0
    for (let i = 0; i < this.floor.length; i++) {
      const [x, y] = this.middle(i)
      if (arena.walls.some((w) => inside(w, x, y, 0))) this.floor[i] = WALL
      else cells++
    }
    this.cells = cells
    this.sweeper = arena.sweeper ? { x: 0, y: -60, vx: 52, vy: 40 } : null
  }

  /** The same seed plays the same round. */
  random(): number {
    this.seed = (this.seed + 0x6d2b79f5) | 0
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  middle(cell: number): [x: number, y: number] { return [(cell % COLUMNS + 0.5) * CELL - WIDTH / 2, (Math.floor(cell / COLUMNS) + 0.5) * CELL - HEIGHT / 2] }
  /** Whose paint is there? */
  at(x: number, y: number): number {
    const c = Math.floor((x + WIDTH / 2) / CELL), r = Math.floor((y + HEIGHT / 2) / CELL)
    return c < 0 || r < 0 || c >= COLUMNS || r >= ROWS ? WALL : this.floor[r * COLUMNS + c]
  }
  /** The part of the floor that somebody has, from 0 to 1. */
  share(id: number): number { return this.counts[id] / this.cells }
  /** From most to least. */
  get order(): Roller[] { return [...this.rollers].sort((a, b) => this.counts[b.id] - this.counts[a.id]) }

  paint(x: number, y: number, radius: number, who: number | null): void {
    const to = who ?? FREE
    const left = Math.max(0, Math.floor((x - radius + WIDTH / 2) / CELL)), right = Math.min(COLUMNS - 1, Math.floor((x + radius + WIDTH / 2) / CELL))
    const top = Math.max(0, Math.floor((y - radius + HEIGHT / 2) / CELL)), bottom = Math.min(ROWS - 1, Math.floor((y + radius + HEIGHT / 2) / CELL))
    for (let r = top; r <= bottom; r++) for (let c = left; c <= right; c++) {
      const dx = (c + 0.5) * CELL - WIDTH / 2 - x, dy = (r + 0.5) * CELL - HEIGHT / 2 - y, i = r * COLUMNS + c, old = this.floor[i]
      if (dx * dx + dy * dy > radius * radius || old === to || old === WALL) continue
      if (old !== FREE) this.counts[old]--
      if (who !== null) this.counts[who]++
      this.floor[i] = to
    }
    this.events.paint(x, y, radius, who)
  }

  /** A large blot with smaller ones around it. */
  splash(x: number, y: number, radius: number, who: number): void {
    this.paint(x, y, radius * 0.75, who)
    for (let i = 0; i < 9; i++) {
      const a = (i + this.random() * 0.8) / 9 * Math.PI * 2, far = radius * (0.6 + this.random() * 0.45)
      this.paint(x + Math.cos(a) * far, y + Math.sin(a) * far, radius * (0.13 + this.random() * 0.2), who)
    }
    this.events.splash(x, y, radius, who)
  }

  /** Is the way free for a roller? */
  clear(x0: number, y0: number, x1: number, y1: number): boolean {
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 6)
    for (let i = 1; i <= steps; i++) {
      const x = x0 + (x1 - x0) * i / steps, y = y0 + (y1 - y0) * i / steps
      if (this.arena.walls.some((w) => inside(w, x, y, SIZE))) return false
    }
    return true
  }

  step(dt: number): void {
    this.time += dt
    for (const r of this.rollers) this.roll(r, dt)
    for (let i = 0; i < this.rollers.length; i++) for (let j = i + 1; j < this.rollers.length; j++) this.meet(this.rollers[i], this.rollers[j])
    this.sweep(dt)
    this.bring(dt)
  }

  private roll(r: Roller, dt: number): void {
    r.rest = Math.max(0, r.rest - dt)
    r.wide = Math.max(0, r.wide - dt)
    r.piped = Math.max(0, r.piped - dt)
    if (r.pipe) {
      if ((r.pipe.left -= dt) > 0) return
      const { x, y } = r.pipe, far = Math.hypot(x, y) || 1
      r.pipe = null
      r.piped = 1
      r.x = x
      r.y = y
      r.vx = -x / far * 200
      r.vy = -y / far * 200
      this.events.pipe(r, true)
      this.splash(x, y, 40, r.id)
    }
    const { wish } = r, much = Math.hypot(wish.x, wish.y), k = much > 1 ? 1 / much : 1
    r.dizzy = Math.max(0, r.dizzy - dt)
    r.dash = Math.max(0, r.dash - dt)
    if (r.dizzy > 0) {
      const slow = Math.exp(-2.5 * dt)
      r.vx *= slow
      r.vy *= slow
    } else {
      if (much > 0.2) r.angle = Math.atan2(wish.y, wish.x)
      if (wish.dash && r.rest === 0) {
        r.dash = DASH.seconds
        r.rest = DASH.rest
        r.vx = Math.cos(r.angle) * DASH.speed
        r.vy = Math.sin(r.angle) * DASH.speed
        this.events.dash(r)
      }
      if (r.dash === 0) {
        // In front of it. Right under it is always its own paint.
        const front = r.brush + 5, under = this.at(r.x + Math.cos(r.angle) * front, r.y + Math.sin(r.angle) * front), top = under === r.id ? SPEED.own : under >= WALL ? SPEED.none : SPEED.other
        const turn = 1 - Math.exp(-(much > 0.1 ? 7 : 4) * dt)
        r.vx += (wish.x * k * top - r.vx) * turn
        r.vy += (wish.y * k * top - r.vy) * turn
      }
    }
    r.x += r.vx * dt
    r.y += r.vy * dt
    r.rolled += Math.hypot(r.vx, r.vy) * dt
    this.keepOut(r)
    if (r.moved()) this.paint(r.x, r.y, r.brush, r.id)
    if (r.piped === 0) for (const [a, b] of this.arena.pipes) for (const [from, to] of [[a, b], [b, a]]) {
      if (Math.hypot(r.x - from[0], r.y - from[1]) > 13) continue
      r.pipe = { x: to[0], y: to[1], left: 0.45 }
      this.events.pipe(r, false)
      return
    }
  }

  private keepOut(r: { x: number; y: number; vx: number; vy: number }, size = SIZE): void {
    const bounce = 0.4
    const away = (nx: number, ny: number, deep: number) => {
      r.x += nx * deep
      r.y += ny * deep
      const into = r.vx * nx + r.vy * ny
      if (into < 0) { r.vx -= nx * into * (1 + bounce); r.vy -= ny * into * (1 + bounce) }
    }
    if (r.x < size - WIDTH / 2) away(1, 0, size - WIDTH / 2 - r.x)
    if (r.x > WIDTH / 2 - size) away(-1, 0, r.x - WIDTH / 2 + size)
    if (r.y < size - HEIGHT / 2) away(0, 1, size - HEIGHT / 2 - r.y)
    if (r.y > HEIGHT / 2 - size) away(0, -1, r.y - HEIGHT / 2 + size)
    for (const [x, y, w, h] of this.arena.walls) {
      const dx = r.x - x, dy = r.y - y
      const px = Math.max(-w / 2, Math.min(w / 2, dx)), py = Math.max(-h / 2, Math.min(h / 2, dy))
      const far = Math.hypot(dx - px, dy - py)
      if (far >= size) continue
      if (far > 0) away((dx - px) / far, (dy - py) / far, size - far)
      // Right inside, after something fast: out by the shortest way.
      else if (w / 2 - Math.abs(dx) < h / 2 - Math.abs(dy)) away(Math.sign(dx) || 1, 0, w / 2 - Math.abs(dx) + size)
      else away(0, Math.sign(dy) || 1, h / 2 - Math.abs(dy) + size)
    }
  }

  private meet(a: Roller, b: Roller): void {
    if (a.pipe || b.pipe) return
    const dx = b.x - a.x, dy = b.y - a.y, far = Math.hypot(dx, dy)
    if (far >= SIZE * 2) return
    const nx = far ? dx / far : 1, ny = far ? dy / far : 0, deep = (SIZE * 2 - far) / 2
    a.x -= nx * deep; a.y -= ny * deep
    b.x += nx * deep; b.y += ny * deep
    if ((a.dash > 0) !== (b.dash > 0)) {
      const [by, who, side] = a.dash > 0 ? [a, b, 1] : [b, a, -1]
      by.dash = 0
      by.vx *= 0.2; by.vy *= 0.2
      who.vx = nx * side * 300
      who.vy = ny * side * 300
      who.dizzy = 0.8
      this.events.hit(by, who)
      this.splash(who.x, who.y, 44, by.id)
      return
    }
    const speed = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
    if (speed > 0) return
    const push = speed * 0.8
    a.vx += nx * push; a.vy += ny * push
    b.vx -= nx * push; b.vy -= ny * push
    a.dash = b.dash = 0
  }

  private sweep(dt: number): void {
    const s = this.sweeper
    if (!s) return
    const { vx, vy } = s
    s.x += vx * dt
    s.y += vy * dt
    this.keepOut(s, SWEEP - 6)
    // Always at the same speed, but never in the same circle.
    if (s.vx !== vx || s.vy !== vy) {
      const a = Math.atan2(s.vy, s.vx) + (this.random() - 0.5) * 0.7
      s.vx = Math.cos(a) * 66
      s.vy = Math.sin(a) * 66
    }
    this.paint(s.x, s.y, SWEEP, null)
    for (const r of this.rollers) {
      const dx = r.x - s.x, dy = r.y - s.y, far = Math.hypot(dx, dy)
      if (r.pipe || far >= SWEEP + SIZE || !far) continue
      r.x = s.x + dx / far * (SWEEP + SIZE)
      r.y = s.y + dy / far * (SWEEP + SIZE)
      r.vx += dx / far * 60
      r.vy += dy / far * 60
      this.keepOut(r)
    }
  }

  private bring(dt: number): void {
    if ((this.nextItem -= dt) <= 0 && this.items.length < 3) {
      this.nextItem = 4 + this.random() * 3
      for (let i = 0; i < 20; i++) {
        const x = (this.random() - 0.5) * (WIDTH - 90), y = (this.random() - 0.5) * (HEIGHT - 90)
        if (this.arena.walls.some((w) => inside(w, x, y, 22)) || this.arena.pipes.flat().some(([px, py]) => Math.hypot(px - x, py - y) < 40)) continue
        this.items.push({ kind: this.random() < 0.55 ? 'splash' : 'wide', x, y, age: 0 })
        break
      }
    }
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i]
      item.age += dt
      const who = this.rollers.find((r) => !r.pipe && r.dizzy === 0 && Math.hypot(r.x - item.x, r.y - item.y) < SIZE + 13)
      if (!who) continue
      this.items.splice(i, 1)
      this.events.took(who, item)
      if (item.kind === 'splash') this.splash(item.x, item.y, 78, who.id)
      else who.wide = 7
    }
  }
}

const inside = ([x, y, w, h]: Rect, px: number, py: number, more: number): boolean => Math.abs(px - x) < w / 2 + more && Math.abs(py - y) < h / 2 + more
