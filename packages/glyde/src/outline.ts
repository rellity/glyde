// Shapes that can be turned: how two of them touch, and where. Everything here
// works on flat lists of numbers and writes into the same few places, because it
// runs for every pair of bodies in every step.

/** Most corners of a shape. */
export const CORNERS = 8

/** A convex shape, seen from its Transform. */
export interface Outline {
  /** Around in the order in which x turns to y, so clockwise on screen. */
  readonly x: Float64Array
  readonly y: Float64Array
  /** Outwards, for the side from corner i to the next one. */
  readonly nx: Float64Array
  readonly ny: Float64Array
  readonly count: number
  /** Its middle by weight. */
  readonly middleX: number
  readonly middleY: number
  /** How hard it is to turn around its middle, for a mass of 1. */
  readonly inertia: number
  /** From the middle to the nearest side, and to the furthest corner. */
  readonly inner: number
  readonly outer: number
}

function outline(points: readonly number[]): Outline {
  if (points.length < 6 || points.length % 2) throw new Error(`The \`points\` of a Body are x, y, x, y and so on, for three corners or more, not ${points.length} numbers.`)
  if (!points.every(Number.isFinite)) throw new Error('One of the `points` of a Body is not a number.')
  let count = points.length / 2
  // The hull, from left to right and back. What is left out would make a dent.
  const all = Array.from({ length: count }, (_, i) => [points[i * 2], points[i * 2 + 1]] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (list: typeof all) => {
    const out: typeof all = []
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = out.slice(-2)
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 1e-9) break
        out.pop()
      }
      out.push(p)
    }
    return out.slice(0, -1)
  }
  const hull = [...half(all), ...half([...all].reverse())]
  count = hull.length
  if (count < 3) throw new Error('The `points` of a Body are all on one line.')
  if (count > CORNERS) throw new Error(`A Body can have ${CORNERS} corners, not ${count}. Join several with \`Weld\` for more.`)
  const x = Float64Array.from(hull, (p) => p[0]), y = Float64Array.from(hull, (p) => p[1])
  const nx = new Float64Array(count), ny = new Float64Array(count)
  let area = 0, mx = 0, my = 0, turn = 0
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count, dx = x[j] - x[i], dy = y[j] - y[i], long = Math.hypot(dx, dy)
    nx[i] = dy / long; ny[i] = -dx / long
    // Triangles with the first corner.
    const ax = x[i] - x[0], ay = y[i] - y[0], bx = x[j] - x[0], by = y[j] - y[0], d = ax * by - ay * bx
    area += d / 2
    mx += d * (ax + bx) / 6
    my += d * (ay + by) / 6
    turn += d * (ax * ax + ax * bx + bx * bx + ay * ay + ay * by + by * by) / 12
  }
  mx /= area; my /= area
  const inertia = turn / area - mx * mx - my * my
  const middleX = x[0] + mx, middleY = y[0] + my
  let inner = Infinity, outer = 0
  for (let i = 0; i < count; i++) {
    inner = Math.min(inner, (x[i] - middleX) * nx[i] + (y[i] - middleY) * ny[i])
    outer = Math.max(outer, Math.hypot(x[i] - middleX, y[i] - middleY))
  }
  return { x, y, nx, ny, count, middleX, middleY, inertia, inner, outer }
}

const known = new WeakMap<object, Outline>()
/** The outline of `points`. Worked out once for each list. */
export function outlineOf(points: readonly number[]): Outline {
  let o = known.get(points)
  if (!o) known.set(points, (o = outline(points)))
  return o
}

/** What two shapes have in common. The normal goes from the first to the second. */
export const touch = {
  count: 0, nx: 0, ny: 0,
  x: new Float64Array(2), y: new Float64Array(2),
  /** Distance, or how deep they are in each other if it is negative. */
  gap: new Float64Array(2),
  /** Which corners meet, to find the same place again in the next step. */
  id: new Int32Array(2),
}
const none = () => { touch.count = 0 }
const one = (nx: number, ny: number, x: number, y: number, gap: number) => {
  touch.count = 1; touch.nx = nx; touch.ny = ny
  touch.x[0] = x; touch.y[0] = y; touch.gap[0] = gap; touch.id[0] = 0
}

/** Corners and normals of all bodies where they are now, `CORNERS` for each. */
export interface Corners { x: Float64Array; y: Float64Array; nx: Float64Array; ny: Float64Array; count: Uint8Array }

export function circles(ax: number, ay: number, ar: number, bx: number, by: number, br: number, reach: number): void {
  const dx = bx - ax, dy = by - ay, far = Math.hypot(dx, dy), gap = far - ar - br
  if (gap > reach) return none()
  const nx = far > 1e-9 ? dx / far : 0, ny = far > 1e-9 ? dy / far : -1
  one(nx, ny, ax + nx * (ar + gap / 2), ay + ny * (ar + gap / 2), gap)
}

/** A shape and a circle. The normal goes from the shape to the circle. */
export function shapeCircle(c: Corners, a: number, bx: number, by: number, br: number, reach: number): void {
  const o = a * CORNERS, n = c.count[a]
  let side = 0, most = -Infinity
  for (let i = 0; i < n; i++) {
    const s = (bx - c.x[o + i]) * c.nx[o + i] + (by - c.y[o + i]) * c.ny[o + i]
    if (s > most) { most = s; side = i }
  }
  if (most - br > reach) return none()
  const p = o + side, q = o + (side + 1) % n
  let nx = c.nx[p], ny = c.ny[p], gap = most - br
  if (most > 1e-9) {
    // Beyond the ends of the side the corner is what is near.
    const along = (bx - c.x[p]) * -ny + (by - c.y[p]) * nx, long = (c.x[q] - c.x[p]) * -ny + (c.y[q] - c.y[p]) * nx
    if (along < 0 || along > long) {
      const e = along < 0 ? p : q, dx = bx - c.x[e], dy = by - c.y[e], far = Math.hypot(dx, dy)
      if (far - br > reach) return none()
      if (far > 1e-9) { nx = dx / far; ny = dy / far; gap = far - br }
    }
  }
  one(nx, ny, bx - nx * (br + gap / 2), by - ny * (br + gap / 2), gap)
}

/** The side of a that is furthest from b. Its distance ends up in `apart`. */
let apart = 0
function widest(c: Corners, a: number, b: number): number {
  const oa = a * CORNERS, ob = b * CORNERS, na = c.count[a], nb = c.count[b]
  let side = 0
  apart = -Infinity
  for (let i = 0; i < na; i++) {
    const nx = c.nx[oa + i], ny = c.ny[oa + i], at = c.x[oa + i] * nx + c.y[oa + i] * ny
    let least = Infinity
    for (let j = 0; j < nb; j++) {
      const s = c.x[ob + j] * nx + c.y[ob + j] * ny - at
      if (s < least) least = s
    }
    if (least > apart) { apart = least; side = i }
  }
  return side
}

/**
 * Cut the piece from 1 to 2 to what is in front of the side from p to q, and keep what is
 * near enough. The normal of that side is nx, ny, and `sign` is -1 if it belongs to the second shape.
 */
function cut(px: number, py: number, qx: number, qy: number, nx: number, ny: number, x1: number, y1: number, id1: number, x2: number, y2: number, id2: number, sign: number, reach: number): void {
  const tx = -ny, ty = nx, long = (qx - px) * tx + (qy - py) * ty
  const a = (x1 - px) * tx + (y1 - py) * ty, b = (x2 - px) * tx + (y2 - py) * ty
  touch.count = 0; touch.nx = nx * sign; touch.ny = ny * sign
  if ((a < 0 && b < 0) || (a > long && b > long)) return
  const put = (x: number, y: number, at: number, other: number, ox: number, oy: number, id: number) => {
    const to = Math.max(0, Math.min(long, at))
    if (to !== at) { const t = (to - at) / (other - at); x += (ox - x) * t; y += (oy - y) * t }
    const gap = (x - px) * nx + (y - py) * ny
    if (gap > reach) return
    const i = touch.count++
    // In the middle between both.
    touch.x[i] = x - nx * gap / 2; touch.y[i] = y - ny * gap / 2; touch.gap[i] = gap; touch.id[i] = id
  }
  put(x1, y1, a, b, x2, y2, id1)
  if (Math.abs(a - b) > 1e-9) put(x2, y2, b, a, x1, y1, id2)
}

export function shapes(c: Corners, a: number, b: number, reach: number): void {
  const sideA = widest(c, a, b), gapA = apart
  if (gapA > reach) return none()
  const sideB = widest(c, b, a), gapB = apart
  if (gapB > reach) return none()
  // The same one as long as both are about equal, or resting things would tremble.
  const flip = gapB > gapA + 0.02
  const r = flip ? b : a, other = flip ? a : b, side = flip ? sideB : sideA
  const p = r * CORNERS + side, q = r * CORNERS + (side + 1) % c.count[r]
  const nx = c.nx[p], ny = c.ny[p], o = other * CORNERS, n = c.count[other]
  let facing = 0, least = Infinity
  for (let i = 0; i < n; i++) {
    const d = c.nx[o + i] * nx + c.ny[o + i] * ny
    if (d < least) { least = d; facing = i }
  }
  const next = (facing + 1) % n, key = (flip ? 64 : 0) + side * 8
  cut(c.x[p], c.y[p], c.x[q], c.y[q], nx, ny, c.x[o + facing], c.y[o + facing], key + facing, c.x[o + next], c.y[o + next], key + next, flip ? -1 : 1, reach)
}

/** A piece of ground from 1 to 2, which is solid on its right hand, with what comes before and after it. */
export interface Edge { x0: number; y0: number; x1: number; y1: number; x2: number; y2: number; x3: number; y3: number; before: boolean; after: boolean }

/** The normal goes from the circle to the ground. */
export function circleEdge(x: number, y: number, r: number, e: Edge, reach: number): void {
  const dx = e.x2 - e.x1, dy = e.y2 - e.y1, long = Math.hypot(dx, dy), tx = dx / long, ty = dy / long
  const over = (x - e.x1) * ty - (y - e.y1) * tx
  if (over < 0 || over - r > reach) return none()
  const along = (x - e.x1) * tx + (y - e.y1) * ty
  let px = e.x1 + tx * along, py = e.y1 + ty * along
  if (along <= 0) {
    // At a corner that sticks out, only one of both pieces touches. In a hollow, each has its own place.
    if (e.before && (x - e.x1) * (e.x1 - e.x0) + (y - e.y1) * (e.y1 - e.y0) <= 0) return none()
    px = e.x1; py = e.y1
  } else if (along > long) {
    if (e.after) return none()
    px = e.x2; py = e.y2
  }
  const far = Math.hypot(x - px, y - py), gap = far - r
  if (gap > reach) return none()
  const nx = far > 1e-9 ? (px - x) / far : -ty, ny = far > 1e-9 ? (py - y) / far : tx
  one(nx, ny, x + nx * (r + gap / 2), y + ny * (r + gap / 2), gap)
}

/** Is a direction between the normals of two pieces of ground, at a corner that sticks out? */
function between(ax: number, ay: number, bx: number, by: number, nx: number, ny: number): boolean {
  return ax * by - ay * bx > 1e-6 && ax * ny - ay * nx > -0.02 && nx * by - ny * bx > -0.02 && nx * (ax + bx) + ny * (ay + by) > 0
}

/** The normal goes from the shape to the ground. `mx` and `my` are the middle of the shape. */
export function shapeEdge(c: Corners, a: number, mx: number, my: number, e: Edge, reach: number): void {
  const dx = e.x2 - e.x1, dy = e.y2 - e.y1, long = Math.hypot(dx, dy), tx = dx / long, ty = dy / long
  const nx = ty, ny = -tx, o = a * CORNERS, n = c.count[a]
  // From behind it is open: what is there belongs to another piece.
  if ((mx - e.x1) * nx + (my - e.y1) * ny < 0) return none()
  let low = Infinity, corner = 0
  for (let i = 0; i < n; i++) {
    const s = (c.x[o + i] - e.x1) * nx + (c.y[o + i] - e.y1) * ny
    if (s < low) { low = s; corner = i }
  }
  if (low > reach) return none()
  let side = 0, most = -Infinity, end = 0
  for (let i = 0; i < n; i++) {
    const sx = c.nx[o + i], sy = c.ny[o + i], at = c.x[o + i] * sx + c.y[o + i] * sy
    const s1 = e.x1 * sx + e.y1 * sy - at, s2 = e.x2 * sx + e.y2 * sy - at, s = Math.min(s1, s2)
    if (s > most) { most = s; side = i; end = s1 < s2 ? 1 : 2 }
  }
  if (most > reach) return none()
  if (most > low + 0.02) {
    // A corner of the ground is in the side of the shape. Not where the ground goes on, or things would stumble there.
    const sx = -c.nx[o + side], sy = -c.ny[o + side]
    let fits: boolean
    if (end === 1) {
      const bx = e.x1 - e.x0, by = e.y1 - e.y0, l = Math.hypot(bx, by) || 1
      fits = e.before ? between(by / l, -bx / l, nx, ny, sx, sy) : true
    } else {
      const bx = e.x3 - e.x2, by = e.y3 - e.y2, l = Math.hypot(bx, by) || 1
      fits = e.after ? between(nx, ny, by / l, -bx / l, sx, sy) : true
    }
    if (fits) {
      const p = o + side, q = o + (side + 1) % n
      cut(c.x[p], c.y[p], c.x[q], c.y[q], -sx, -sy, e.x1, e.y1, 65, e.x2, e.y2, 66, 1, reach)
      return
    }
  }
  // The side that lies on the ground is one of the two at the lowest corner.
  const last = (corner + n - 1) % n
  const f = c.nx[o + corner] * nx + c.ny[o + corner] * ny < c.nx[o + last] * nx + c.ny[o + last] * ny ? corner : last
  const g = (f + 1) % n
  cut(e.x1, e.y1, e.x2, e.y2, nx, ny, c.x[o + f], c.y[o + f], f, c.x[o + g], c.y[o + g], g, -1, reach)
}
