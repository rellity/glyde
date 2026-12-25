import type { Body } from './body'
import type { Field } from './field'
import { piecesOf, type Ground } from './ground'
import { outlineOf, type Edge } from './outline'
import { extentOf, type Normal } from './physics'
import { LOW, SLOPE, type TileMap, type Tiles } from './tiles'

const piece: Edge = { x0: 0, y0: 0, x1: 0, y1: 0, x2: 0, y2: 0, x3: 0, y3: 0, before: false, after: false }

export interface Point { x: number; y: number }
export interface RayOptions {
  /** Layers that stop it. All of them if left out. */
  hits?: number
  /** Passes this one. */
  ignore?: object | null
  /** Do sensors stop it too? */
  sensors?: boolean
  /** Do low tiles stop it too? Then it is a way to walk, and not a look. */
  low?: boolean
  /** The floor that it is on, for worlds with several. */
  floor?: number
}
export interface RayHit {
  /** The thing of the body, the `Tiles`, or the `Ground`. */
  thing: any
  x: number
  y: number
  /** Away from the surface. */
  normal: Normal
  /** From the start. */
  distance: number
}

/**
 * `physics.ray`. Bodies in which it starts do not count, so it can start in the middle
 * of a character. One-way ground stops it only from above.
 */
export function ray({ things, bodies, hills, maps }: Field, from: Point, to: Point, { hits = -1, ignore = null, sensors = false, low = false, floor = 0 }: RayOptions = {}): RayHit | null {
  const dx = to.x - from.x, dy = to.y - from.y
  const long = Math.hypot(dx, dy)
  if (!(long > 0)) return null
  // The part of the way that is free, and what is there.
  let first = Infinity, thing: object | null = null, nx = 0, ny = 0
  const found = (t: number, what: object, x: number, y: number) => { if (t >= 0 && t <= 1 && t < first) { first = t; thing = what; nx = x; ny = y } }

  const o = { x: 0, y: 0, ex: 0, ey: 0, round: false }
  for (const row of bodies.entities) {
    const b = things[row] as Body, { at, points } = b
    if (!(b.layer & hits) || (at.floor ?? 0) !== floor || (b.sensor && !sensors) || (ignore && (at === ignore || b === ignore))) continue
    if (points || (b.turns && b.width > 0 && b.height > 0)) {
      // Seen from the body, which then is upright.
      const c = Math.cos(b.turns ? at.rotation ?? 0 : 0), s = Math.sin(b.turns ? at.rotation ?? 0 : 0)
      const rx = from.x - at.x, ry = from.y - at.y, hx = b.width / 2, hy = b.height / 2
      const f = outlineOf(points ?? [-hx, -hy, hx, -hy, hx, hy, -hx, hy])
      const x = rx * c + ry * s, y = ry * c - rx * s, wx = dx * c + dy * s, wy = dy * c - dx * s
      let enter = -Infinity, leave = Infinity, side = -1
      for (let k = 0; k < f.count; k++) {
        const over = (x - f.x[k]) * f.nx[k] + (y - f.y[k]) * f.ny[k], to = wx * f.nx[k] + wy * f.ny[k]
        if (Math.abs(to) < 1e-12) { if (over > 0) leave = -Infinity; continue }
        const t = -over / to
        if (to > 0) leave = Math.min(leave, t)
        else if (t > enter) { enter = t; side = k }
      }
      if (side < 0 || enter >= leave) continue
      const ox = f.nx[side] * c - f.ny[side] * s, oy = f.nx[side] * s + f.ny[side] * c
      if (!b.oneWay || oy < -0.5) found(enter, at, ox, oy)
      continue
    }
    extentOf(b, o)
    const x = from.x - o.x, y = from.y - o.y
    if (o.round) {
      const half = x * dx + y * dy, c = x * x + y * y - o.ex * o.ex
      const root = half * half - long * long * c
      if (c <= 0 || half >= 0 || root < 0) continue
      const t = (-half - Math.sqrt(root)) / (long * long)
      found(t, at, (x + dx * t) / o.ex, (y + dy * t) / o.ex)
      continue
    }
    if (Math.abs(x) < o.ex && Math.abs(y) < o.ey) continue
    // When it enters on each axis, and when it leaves.
    const inX = dx ? (-Math.sign(dx) * o.ex - x) / dx : Math.abs(x) < o.ex ? -Infinity : Infinity
    const inY = dy ? (-Math.sign(dy) * o.ey - y) / dy : Math.abs(y) < o.ey ? -Infinity : Infinity
    const outX = dx ? (Math.sign(dx) * o.ex - x) / dx : Infinity
    const outY = dy ? (Math.sign(dy) * o.ey - y) / dy : Infinity
    const t = Math.max(inX, inY)
    if (t >= Math.min(outX, outY)) continue
    const side = inX > inY
    if (b.oneWay && (side || dy <= 0)) continue
    found(t, at, side ? -Math.sign(dx) : 0, side ? 0 : -Math.sign(dy))
  }

  for (const row of hills.entities) {
    const g = things[row] as Ground, { points, at } = g
    if ((at.floor ?? 0) !== floor || !(g.layer & hits) || points.length < 4) continue
    const pieces = piecesOf(points, g.closed), gx = at.x, gy = at.y
    const x0 = from.x - gx, y0 = from.y - gy
    pieces.each(Math.min(x0, x0 + dx), Math.min(y0, y0 + dy), Math.max(x0, x0 + dx), Math.max(y0, y0 + dy), (n) => {
      pieces.read(n, 0, 0, piece)
      const ex = piece.x2 - piece.x1, ey = piece.y2 - piece.y1, long = Math.hypot(ex, ey), ox = ey / long, oy = -ex / long
      const to = dx * ox + dy * oy
      // Only from the front.
      if (to >= 0) return
      const t = -((x0 - piece.x1) * ox + (y0 - piece.y1) * oy) / to
      const along = ((x0 + dx * t - piece.x1) * ex + (y0 + dy * t - piece.y1) * ey) / long
      if (along >= -1e-6 && along <= long + 1e-6) found(t, at, ox, oy)
    })
  }

  for (const row of maps.entities) {
    const tiles = things[row] as Tiles, { map } = tiles
    if (!map || tiles.floor !== floor || !(tiles.layer & hits)) continue
    const w = map.tileWidth * tiles.scale, h = map.tileHeight * tiles.scale
    through(map, (from.x - tiles.x) / w, (from.y - tiles.y) / h, dx / w, dy / h, first, low, (t, x, y) => {
      // From tiles to units, where a tile need not be square.
      const far = Math.hypot(x / w, y / h)
      found(t, tiles, x / w / far, y / h / far)
    })
  }
  if (!thing) return null
  return { thing, x: from.x + dx * first, y: from.y + dy * first, normal: { x: nx || 0, y: ny || 0 }, distance: long * first }
}

/** Goes from tile to tile, and tells about the first that stops it. All lengths are in tiles. */
function through(map: TileMap, x: number, y: number, dx: number, dy: number, most: number, low: boolean, tell: (t: number, nx: number, ny: number) => void): void {
  // Start where it enters the map.
  const sx = Math.sign(dx), sy = Math.sign(dy)
  const inX = sx ? ((sx > 0 ? 0 : map.columns) - x) / dx : x >= 0 && x < map.columns ? -Infinity : Infinity
  const inY = sy ? ((sy > 0 ? 0 : map.rows) - y) / dy : y >= 0 && y < map.rows ? -Infinity : Infinity
  let t = Math.max(0, inX, inY)
  let side = inX > inY
  const outside = t > 0
  const last = Math.min(1, most)
  if (!(t <= last)) return
  let column = Math.floor(x + dx * t), row = Math.floor(y + dy * t)
  // Exactly on the edge, rounding must not decide.
  if (outside) { if (side) column = sx > 0 ? 0 : map.columns - 1; else row = sy > 0 ? 0 : map.rows - 1 }
  const stepX = sx ? 1 / Math.abs(dx) : Infinity, stepY = sy ? 1 / Math.abs(dy) : Infinity
  let nextX = sx ? (column + (sx > 0 ? 1 : 0) - x) / dx : Infinity
  let nextY = sy ? (row + (sy > 0 ? 1 : 0) - y) / dy : Infinity
  for (let start = !outside; t <= last && column >= 0 && row >= 0 && column < map.columns && row < map.rows; start = false) {
    const code = map.code(column, row)
    const end = Math.min(nextX, nextY)
    if (code === LOW && !low) { /* It goes over it. */ }
    else if (code === 1 || code === 2 || code === LOW) {
      if (!start && (code !== 2 || (!side && sy > 0))) { tell(t, side ? -sx : 0, side ? 0 : -sy); return }
    } else if (code >= SLOPE) {
      const [left, right] = map.slope(code)
      /** How far it is below the floor. */
      const below = (at: number) => y + dy * at - row - (1 - left - (right - left) * (x + dx * at - column))
      const a = below(t), b = below(end)
      if (a > 1e-9) { if (!start) { tell(t, side ? -sx : 0, side ? 0 : -sy); return } }
      else if (b > 1e-9) { tell(t + (end - t) * (-a / (b - a)), left - right, -1); return }
    }
    t = end
    side = nextX < nextY
    if (side) { column += sx; nextX += stepX } else { row += sy; nextY += stepY }
  }
}
