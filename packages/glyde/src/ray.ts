import { Body, Transform } from './components'
import type { Entity, World } from './ecs/world'
import { Ground, piecesOf } from './ground'
import { outlineOf, type Edge } from './outline'
import { extentOf, type Normal } from './physics'
import { LOW, SLOPE, Tiles, type TileMap } from './tiles'

const piece: Edge = { x0: 0, y0: 0, x1: 0, y1: 0, x2: 0, y2: 0, x3: 0, y3: 0, before: false, after: false }

interface Point { x: number; y: number }
export interface RayOptions {
  /** Layers that stop it. All of them if left out. */
  hits?: number
  /** Passes this one. */
  ignore?: Entity | null
  /** Do sensors stop it too? */
  sensors?: boolean
  /** Do low tiles stop it too? Then it is a way to walk, and not a look. */
  low?: boolean
  /** The floor that it is on, for worlds with several. */
  level?: number
}
export interface RayHit {
  /** A body, the map with the tile, or the `Ground`. */
  entity: Entity
  x: number
  y: number
  /** Away from the surface. */
  normal: Normal
  /** From the start. */
  distance: number
}

/**
 * The first thing on a straight way: can they see each other, how far is the
 * wall? Bodies in which it starts do not count, so it can start in the middle
 * of a character. One-way ground stops it only from above.
 */
export function ray(world: World, from: Point, to: Point, { hits = -1, ignore = null, sensors = false, low = false, level = 0 }: RayOptions = {}): RayHit | null {
  const dx = to.x - from.x, dy = to.y - from.y
  const long = Math.hypot(dx, dy)
  if (!(long > 0)) return null
  // The part of the way that is free, and what is there.
  let first = Infinity, row = -1, nx = 0, ny = 0
  const found = (t: number, e: number, x: number, y: number) => { if (t >= 0 && t <= 1 && t < first) { first = t; row = e; nx = x; ny = y } }

  const bodies = world.query([Transform, Body])
  const b = world.store(Body)
  const place = world.store(Transform), tiles = world.store(Tiles)
  const o = { x: 0, y: 0, ex: 0, ey: 0, round: false }
  for (let i = 0; i < bodies.count; i++) {
    const e = bodies.entities[i]
    if (!(b.layer[e] & hits) || place.level[e] !== level || (b.sensor[e] && !sensors) || (ignore && ignore.alive && ignore.index === e)) continue
    if (b.points[e] || (b.turns[e] && b.width[e] > 0 && b.height[e] > 0)) {
      // Seen from the body, which then is upright.
      const c = Math.cos(b.turns[e] ? place.rotation[e] : 0), s = Math.sin(b.turns[e] ? place.rotation[e] : 0)
      const rx = from.x - place.x[e], ry = from.y - place.y[e], hx = b.width[e] / 2, hy = b.height[e] / 2
      const f = outlineOf(b.points[e] ?? [-hx, -hy, hx, -hy, hx, hy, -hx, hy])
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
      if (!b.oneWay[e] || oy < -0.5) found(enter, e, ox, oy)
      continue
    }
    extentOf(world, e, o)
    const x = from.x - o.x, y = from.y - o.y
    if (o.round) {
      const half = x * dx + y * dy, c = x * x + y * y - o.ex * o.ex
      const root = half * half - long * long * c
      if (c <= 0 || half >= 0 || root < 0) continue
      const t = (-half - Math.sqrt(root)) / (long * long)
      found(t, e, (x + dx * t) / o.ex, (y + dy * t) / o.ex)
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
    if (b.oneWay[e] && (side || dy <= 0)) continue
    found(t, e, side ? -Math.sign(dx) : 0, side ? 0 : -Math.sign(dy))
  }

  const hills = world.query([Transform, Ground]), hill = world.store(Ground)
  for (let i = 0; i < hills.count; i++) {
    const e = hills.entities[i], points = hill.points[e]
    if (place.level[e] !== level || !(hill.layer[e] & hits) || points.length < 4) continue
    const pieces = piecesOf(points, hill.closed[e] === 1), gx = place.x[e], gy = place.y[e]
    const x0 = from.x - gx, y0 = from.y - gy
    pieces.each(Math.min(x0, x0 + dx), Math.min(y0, y0 + dy), Math.max(x0, x0 + dx), Math.max(y0, y0 + dy), (n) => {
      pieces.read(n, 0, 0, piece)
      const ex = piece.x2 - piece.x1, ey = piece.y2 - piece.y1, long = Math.hypot(ex, ey), ox = ey / long, oy = -ex / long
      const to = dx * ox + dy * oy
      // Only from the front.
      if (to >= 0) return
      const t = -((x0 - piece.x1) * ox + (y0 - piece.y1) * oy) / to
      const along = ((x0 + dx * t - piece.x1) * ex + (y0 + dy * t - piece.y1) * ey) / long
      if (along >= -1e-6 && along <= long + 1e-6) found(t, e, ox, oy)
    })
  }

  const maps = world.query([Transform, Tiles])
  for (let i = 0; i < maps.count; i++) {
    const e = maps.entities[i]
    const map = tiles.map[e]
    if (!map || place.level[e] !== level || !(tiles.layer[e] & hits)) continue
    const w = map.tileWidth * place.scale[e], h = map.tileHeight * place.scale[e]
    through(map, (from.x - place.x[e]) / w, (from.y - place.y[e]) / h, dx / w, dy / h, first, low, (t, x, y) => {
      // From tiles to units, where a tile need not be square.
      const far = Math.hypot(x / w, y / h)
      found(t, e, x / w / far, y / h / far)
    })
  }
  if (row < 0) return null
  return { entity: world.entity(row), x: from.x + dx * first, y: from.y + dy * first, normal: { x: nx || 0, y: ny || 0 }, distance: long * first }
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
