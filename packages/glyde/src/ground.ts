// Hills: ground that is a line, and tiles seen as such lines.

import type { Edge } from './outline'
import type { Physics } from './physics'
import { endsWithout, type At } from './thing'
import { SLOPE, type TileMap } from './tiles'

export interface GroundOptions {
  /** Its line is seen from this thing, for example from the polygon that shows it. `touch` tells about that one then. */
  at?: At
  x?: number
  y?: number
  floor?: number
  /** Joins the end to the start. */
  closed?: boolean
  /** Multiplied with that of the bodies. */
  friction?: number
  layer?: number
}

/**
 * Ground along a line through `points`, which are x, y, x, y and so on. From left to right it is solid below, and in general to
 * the right hand of its way. `physics.ground()` makes it. To change it, set a new list. It cannot be turned.
 */
export class Ground {
  x: number
  y: number
  floor: number
  closed: boolean
  friction: number
  layer: number
  readonly at: At
  /** For the engine: where physics keeps it, or -1. */
  row = -1
  constructor(private physics: Physics, public points: readonly number[], { at, x = 0, y = 0, floor = 0, closed = false, friction = 1, layer = 1 }: GroundOptions = {}) {
    this.x = x; this.y = y; this.floor = floor; this.closed = closed; this.friction = friction; this.layer = layer
    this.at = at ?? this
  }
  get alive(): boolean { return this.row >= 0 }
  remove(): void {
    endsWithout(this.at, this)
    this.physics.drop(this)
  }
}

/** Finds the pieces of a long line that are near something. */
export class Pieces {
  readonly count: number
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
  private wide: number
  /** Which pieces are in each strip of the width `wide`. */
  private starts: Int32Array
  private list: Int32Array
  private firsts: Int32Array
  readonly points: Float64Array

  constructor(points: readonly number[], readonly closed: boolean) {
    if (points.length < 4 || points.length % 2) throw new Error(`The \`points\` of a Ground are x, y, x, y and so on, for two places or more, not ${points.length} numbers.`)
    // The same place twice would be a piece without a direction.
    const own: number[] = []
    for (let i = 0; i < points.length; i += 2) {
      if (!Number.isFinite(points[i]) || !Number.isFinite(points[i + 1])) throw new Error('One of the `points` of a Ground is not a number.')
      const n = own.length
      if (!n || Math.hypot(points[i] - own[n - 2], points[i + 1] - own[n - 1]) > 1e-6) own.push(points[i], points[i + 1])
    }
    if (closed && Math.hypot(own[0] - own[own.length - 2], own[1] - own[own.length - 1]) < 1e-6) own.length -= 2
    const p = (this.points = Float64Array.from(own)), corners = p.length / 2
    const count = (this.count = closed ? corners : corners - 1)
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
    for (let i = 0; i < corners; i++) {
      left = Math.min(left, p[i * 2]); right = Math.max(right, p[i * 2])
      top = Math.min(top, p[i * 2 + 1]); bottom = Math.max(bottom, p[i * 2 + 1])
    }
    this.left = left; this.right = right; this.top = top; this.bottom = bottom
    const strips = Math.max(1, Math.min(count, 1 << 16))
    this.wide = Math.max((right - left) / strips, 1e-6)
    this.starts = new Int32Array(strips + 2)
    this.firsts = new Int32Array(count)
    const span = (i: number): [number, number] => {
      const a = p[i * 2], b = p[(i + 1) % corners * 2]
      return [this.strip(Math.min(a, b)), this.strip(Math.max(a, b))]
    }
    for (let i = 0; i < count; i++) {
      const [a, b] = span(i)
      this.firsts[i] = a
      for (let s = a; s <= b; s++) this.starts[s + 1]++
    }
    for (let s = 1; s < this.starts.length; s++) this.starts[s] += this.starts[s - 1]
    this.list = new Int32Array(this.starts[strips])
    const at = this.starts.slice()
    for (let i = 0; i < count; i++) { const [a, b] = span(i); for (let s = a; s <= b; s++) this.list[at[s]++] = i }
  }
  private strip(x: number): number { return Math.max(0, Math.min(this.starts.length - 3, Math.floor((x - this.left) / this.wide))) }

  /** Calls `visit` for every piece that an area reaches, once. */
  each(left: number, top: number, right: number, bottom: number, visit: (i: number) => void): void {
    if (right < this.left || left > this.right || bottom < this.top || top > this.bottom) return
    const { points: p, starts, list, firsts } = this, corners = p.length / 2
    const from = this.strip(left), to = this.strip(right)
    for (let s = from; s <= to; s++) for (let q = starts[s]; q < starts[s + 1]; q++) {
      const i = list[q]
      // A long one is in several strips.
      if (s !== Math.max(from, firsts[i])) continue
      const j = (i + 1) % corners, x1 = p[i * 2], y1 = p[i * 2 + 1], x2 = p[j * 2], y2 = p[j * 2 + 1]
      if ((x1 < left && x2 < left) || (x1 > right && x2 > right) || (y1 < top && y2 < top) || (y1 > bottom && y2 > bottom)) continue
      visit(i)
    }
  }
  /** Piece `i`, moved by x and y. */
  read(i: number, x: number, y: number, out: Edge): void {
    const { points: p, closed } = this, n = p.length / 2
    const h = (i + n - 1) % n, j = (i + 1) % n, k = (i + 2) % n
    out.before = closed || i > 0; out.after = closed || i < n - 2
    out.x0 = p[h * 2] + x; out.y0 = p[h * 2 + 1] + y
    out.x1 = p[i * 2] + x; out.y1 = p[i * 2 + 1] + y
    out.x2 = p[j * 2] + x; out.y2 = p[j * 2 + 1] + y
    out.x3 = p[k * 2] + x; out.y3 = p[k * 2 + 1] + y
  }
}

const known = new WeakMap<object, [Pieces?, Pieces?]>()
/** Worked out once for each list. */
export function piecesOf(points: readonly number[], closed: boolean): Pieces {
  let both = known.get(points)
  if (!both) known.set(points, (both = []))
  return (both[closed ? 1 : 0] ??= new Pieces(points, closed))
}

/** Numbers for each side of a tile: x0, y0 to x3, y3, then whether something is before it, after it, and if it is one-way. */
export const SIDE = 11
const EMPTY = new Float64Array(0)

/** How high a tile is at its left and right edge. */
function heights(map: TileMap, column: number, row: number): readonly [number, number] {
  const code = map.code(column, row)
  return code === 1 || code === 3 ? FULL : code >= SLOPE ? map.slope(code) : NOTHING
}
const FULL = [1, 1] as const, NOTHING = [0, 0] as const

/** The sides of a tile that are open, as x, y, x, y in tiles, each solid on its right hand. */
function open(map: TileMap, column: number, row: number): number[][] {
  const code = map.code(column, row)
  if (!code) return []
  const x = column, y = row
  if (code === 2) return [[x, y, x + 1, y]]
  const [l, r] = heights(map, column, row), out: number[][] = []
  const above = heights(map, column, row - 1), covered = above[0] > 0 || above[1] > 0
  if (!(covered && l === 1 && r === 1)) out.push([x, y + 1 - l, x + 1, y + 1 - r])
  const [, a] = heights(map, column - 1, row), [b] = heights(map, column + 1, row), under = heights(map, column, row + 1)
  if (b < r) out.push([x + 1, y + 1 - r, x + 1, y + 1 - b])
  if (under[0] < 1 || under[1] < 1) out.push([x + 1, y + 1, x, y + 1])
  if (a < l) out.push([x, y + 1 - a, x, y + 1 - l])
  return out
}

/** The open sides of a tile with what comes before and after each, or things would stumble over the edges between tiles. */
export function sidesOf(map: TileMap, column: number, row: number): Float64Array {
  const at = row * map.columns + column
  const old = map.sides[at]
  if (old) return old
  const own = open(map, column, row)
  if (!own.length) return (map.sides[at] = EMPTY)
  const near: number[][] = []
  for (let r = row - 1; r <= row + 1; r++) for (let c = column - 1; c <= column + 1; c++) near.push(...open(map, c, r))
  const same = (a: number, b: number, c: number, d: number) => Math.abs(a - c) < 1e-6 && Math.abs(b - d) < 1e-6
  const out = new Float64Array(own.length * SIDE)
  own.forEach(([x1, y1, x2, y2], i) => {
    const before = near.find((s) => same(s[2], s[3], x1, y1)), after = near.find((s) => same(s[0], s[1], x2, y2))
    out.set([before?.[0] ?? 0, before?.[1] ?? 0, x1, y1, x2, y2, after?.[2] ?? 0, after?.[3] ?? 0, before ? 1 : 0, after ? 1 : 0, map.code(column, row) === 2 ? 1 : 0], i * SIDE)
  })
  return (map.sides[at] = out)
}
