// Lines, and the trails that things leave behind them.

import { color, mix, type Color, type ColorInput } from './core/color'
import { GLOW, KIND, NO_CLIP, type Quads } from './gpu/quads'
import { Group, MOVES, PAINT, placeOf, STEP, type GroupOptions, type Painting, type Place } from './thing'

/** A point of a line that is ready to be drawn. */
interface Knot { x: number; y: number; half: number; color: Color }
/** Not cut: a line ends here, and is round. */
const END = [0, 0] as const

/** How many straight pieces are between two points of a curve. */
const PIECES = 6
/** The same line without corners, with more points in between. The pen does this with `curve` and `round`; this is for `Polygon`, `Ground` and other things that take points. */
export function curved(points: readonly number[], closed = true): number[] {
  const n = Math.floor(points.length / 2), out: number[] = []
  if (n < 3) return points.slice(0, n * 2)
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    // Beyond its ends an open line stays where it is.
    const a = (closed ? (i + n - 1) % n : Math.max(0, i - 1)) * 2, b = i * 2, c = (closed ? (i + 1) % n : i + 1) * 2, d = (closed ? (i + 2) % n : Math.min(n - 1, i + 2)) * 2
    for (let piece = 0; piece < PIECES; piece++) {
      const t = piece / PIECES
      for (const k of [0, 1]) {
        const p = points[a + k], q = points[b + k], r = points[c + k], s = points[d + k]
        out.push(q + (r - p) * t / 2 + (2 * p - 5 * q + 4 * r - s) * t * t / 2 + (3 * q - p - 3 * r + s) * t * t * t / 2)
      }
    }
  }
  if (!closed) out.push(points[n * 2 - 2], points[n * 2 - 1])
  return out
}

/**
 * One quad for each piece. Pieces are cut where they meet, on the line between
 * both directions, so that nothing is drawn twice and clear lines have no spots.
 */
export function stroke(quads: Quads, knots: readonly Knot[], closed: boolean, glow: boolean): void {
  const list = knots.filter((k, i) => !i || Math.hypot(k.x - knots[i - 1].x, k.y - knots[i - 1].y) > 1e-4)
  const last = list.length - 1
  if (last === 0) {
    const [k] = list
    quads.add(KIND.shape | (glow ? GLOW : 0), k.x, k.y, k.half, k.half, k.color, NO_CLIP, k.half)
  }
  if (last < 1) return
  if (closed && Math.hypot(list[0].x - list[last].x, list[0].y - list[last].y) > 1e-4) return stroke(quads, [...list, list[0]], true, glow)
  /** Which way the cut between piece `i` and the next one looks. */
  const cut = (i: number): readonly [number, number] => {
    const a = list[i], b = list[i + 1], next = i + 1 < last ? list[i + 2] : closed ? list[1] : null
    if (!next) return END
    const one = Math.hypot(b.x - a.x, b.y - a.y), two = Math.hypot(next.x - b.x, next.y - b.y)
    const x = (b.x - a.x) / one + (next.x - b.x) / two, y = (b.y - a.y) / one + (next.y - b.y) / two
    const long = Math.hypot(x, y)
    // A sharp turn would cut away more than there is. Two round ends look right there.
    const lean = Math.sqrt(Math.max(0, 4 - long * long)) / Math.max(1e-6, long)
    return long < 0.25 || lean * b.half > Math.min(one, two) ? END : [x / long, y / long]
  }
  let before = closed ? cut(last - 1) : END
  for (let i = 0; i < last; i++) {
    const a = list[i], b = list[i + 1]
    const after = cut(i)
    quads.add(KIND.line | (glow ? GLOW : 0), a.x, a.y, b.x, b.y, a.color, NO_CLIP, a.half, 0, b.half, 0, Math.max(a.half, b.half), b.color, 0, [...before, ...after])
    before = after
  }
}

export interface LineOptions extends GroupOptions { width?: number; closed?: boolean; /** Adds its light to what is behind it. */ glow?: boolean }

/** A line through `points`, which are x, y, x, y and so on, seen from its place. */
export class Line extends Group {
  width: number
  closed: boolean
  glow: boolean
  constructor(public points: readonly number[], public color: ColorInput = '#fff', options: LineOptions = {}) {
    super(options)
    this.width = options.width ?? 2; this.closed = options.closed ?? false; this.glow = options.glow ?? false
  }
  [PAINT]({ quads, project }: Painting, at: Place): void {
    const c = Math.cos(at.rotation) * at.scale, s = Math.sin(at.rotation) * at.scale
    const { points } = this, knots: Knot[] = [], shade = color(this.color)
    for (let i = 0; i + 1 < points.length; i += 2) {
      knots.push({ x: at.x + points[i] * c - points[i + 1] * s, y: at.y + points[i] * s + points[i + 1] * c, half: this.width * at.scale / 2, color: shade })
    }
    if (project) knots.forEach(project)
    stroke(quads, knots, this.closed, this.glow)
  }
}

/** Shorter steps than this are left out, in units of the world. */
const NEAR = 1.5

export interface TrailOptions extends GroupOptions {
  /** How long it stays. */
  seconds?: number
  width?: number
  /** At its end. */
  widthTo?: number
  color?: ColorInput
  colorTo?: ColorInput
  glow?: boolean
}
/** The way that it came, for the last `seconds`. Put it in what moves: `ship.add(new Trail({ color: '#ff0' }))`. Call `cut()` after a jump to another place. */
export class Trail extends Group {
  seconds: number
  width: number
  widthTo: number
  color: ColorInput
  colorTo: ColorInput
  glow: boolean
  /** x, y and time, from old to new. */
  points: number[] = []
  private clock = 0
  constructor(options: TrailOptions = {}) {
    super({ z: -1, ...options })
    const { seconds = 0.3, width = 6, widthTo = 0, color: shade = 0xffffffff, colorTo = 0x00ffffff, glow = false } = options
    this.seconds = seconds; this.width = width; this.widthTo = widthTo; this.color = shade; this.colorTo = colorTo; this.glow = glow
  }
  /** Forget the way so far. */
  cut(): void { this.points.length = 0 }
  get [MOVES](): boolean { return true }
  [STEP](dt: number): void {
    const { points } = this
    // It is where the last step left it, so that is its time.
    const at = this.clock, now = (this.clock += dt)
    const { x, y } = placeOf(this)
    const last = points.length - 3
    if (last < 0 || Math.hypot(x - points[last], y - points[last + 1]) >= NEAR) points.push(x, y, at)
    // Standing still, the newest one stays young, or the trail would let go of what it follows.
    else if (last === 0) points[2] = now
    let old = 0
    while (old + 3 < points.length && points[old + 5] < now - this.seconds) old += 3
    if (old) points.splice(0, old)
  }
  /** Up to where it is drawn. */
  [PAINT]({ quads, ago, project }: Painting, at: Place): void {
    const { points, seconds } = this
    if (points.length < 3) return
    const now = this.clock - ago, from = color(this.color), to = color(this.colorTo)
    const knots: Knot[] = []
    const add = (x: number, y: number, age: number) => {
      const k = Math.max(0, Math.min(1, age / seconds))
      knots.push({ x, y, half: (this.width + (this.widthTo - this.width) * k) / 2, color: mix(from, to, k) })
    }
    // The newest point may be ahead of the picture, which is between two steps.
    const count = points.length / 3
    for (let i = 0; i < count && points[i * 3 + 2] < now; i++) {
      const [x, y, time] = [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]]
      const old = now - time - seconds
      if (old <= 0 || i + 1 >= count) { add(x, y, now - time); continue }
      // The oldest piece gets shorter bit by bit, not all at once.
      const next = i * 3 + 3, part = Math.min(1, old / Math.max(1e-6, points[next + 2] - time))
      add(x + (points[next] - x) * part, y + (points[next + 1] - y) * part, seconds)
    }
    add(at.x, at.y, 0)
    if (project) knots.forEach(project)
    if (knots.length > 1) stroke(quads, knots, false, this.glow)
  }
}
