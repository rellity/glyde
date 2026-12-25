// Filled shapes with any number of corners, and the ground of hills.

import { color, type ColorInput } from './core/color'
import type { Place } from './components'
import { Component, type Part, type World } from './ecs/world'
import { GLOW, KIND, NO_CLIP, type Quads } from './gpu/quads'
import type { Bounds } from './physics'

/** A filled shape through `points`, seen from the Transform. Usually made with `polygon()`. */
export const Polygon = new Component({ points: [] as readonly number[], fill: 0xffffffff, fillTo: 0xffffffff, deep: 0, glow: false, z: 0 })

export interface PolygonOptions {
  /** Turns into this color, from top to bottom. */
  to?: ColorInput
  /** The points are a line, from left to right, and what is under it is filled, this far down. */
  deep?: number
  glow?: boolean
  z?: number
}
/** A filled shape. `points` are x, y, x, y and so on, around it in any direction. It can have dents, but must not cross itself. */
export const polygon = (points: readonly number[], fill: ColorInput, { to, ...options }: PolygonOptions = {}): Part =>
  Polygon.with({ points, fill: color(fill), fillTo: color(to ?? fill), ...options })

/** Three corners for each triangle, and whether the sides after each of them are on the outside. */
interface Cut { corners: Int32Array; outside: Uint8Array; top: number; bottom: number; left: number; right: number }

/** Cuts off one corner after the other. */
export function triangles(points: readonly number[]): Cut {
  const n = points.length / 2
  if (n < 3 || points.length % 2) throw new Error(`A polygon needs x, y, x, y and so on for three corners or more, not ${points.length} numbers.`)
  const x = (i: number) => points[i * 2], y = (i: number) => points[i * 2 + 1]
  let area = 0, top = Infinity, bottom = -Infinity, left = Infinity, right = -Infinity
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    area += x(i) * y(j) - x(j) * y(i)
    top = Math.min(top, y(i)); bottom = Math.max(bottom, y(i)); left = Math.min(left, x(i)); right = Math.max(right, x(i))
  }
  const left2 = Array.from({ length: n }, (_, i) => (area > 0 ? i : n - 1 - i))
  const turn = (a: number, b: number, c: number) => (x(b) - x(a)) * (y(c) - y(a)) - (y(b) - y(a)) * (x(c) - x(a))
  const beside = (a: number, b: number) => (a - b + n) % n === 1 || (b - a + n) % n === 1
  const corners: number[] = [], outside: number[] = []
  const put = (a: number, b: number, c: number) => {
    corners.push(a, b, c)
    outside.push(Number(beside(a, b)), Number(beside(b, c)), Number(beside(c, a)))
  }
  while (left2.length > 3) {
    const m = left2.length
    let best = -1
    for (let i = 0; i < m && best < 0; i++) {
      const a = left2[(i + m - 1) % m], b = left2[i], c = left2[(i + 1) % m]
      if (turn(a, b, c) <= 1e-12) continue
      // Nothing else may be in it.
      if (left2.every((p) => p === a || p === b || p === c || !(turn(a, b, p) >= 0 && turn(b, c, p) >= 0 && turn(c, a, p) >= 0))) best = i
    }
    // Corners on a straight line have no triangle of their own. If it crosses itself, any will do.
    if (best < 0) best = Math.max(0, left2.findIndex((b, i) => Math.abs(turn(left2[(i + m - 1) % m], b, left2[(i + 1) % m])) <= 1e-12))
    put(left2[(best + m - 1) % m], left2[best], left2[(best + 1) % m])
    left2.splice(best, 1)
  }
  put(left2[0], left2[1], left2[2])
  return { corners: Int32Array.from(corners), outside: Uint8Array.from(outside), top, bottom, left, right }
}

const known = new WeakMap<object, Cut>()

/** Draws the Polygon of a row, which is at `at`. */
export function drawPolygon(quads: Quads, world: World, row: number, at: Place, view: Bounds): void {
  const p = world.store(Polygon)
  fillPolygon(quads, p.points[row], p.deep[row], p.fill[row], p.fillTo[row], p.glow[row] === 1, at, view)
}

/** Draws what can be seen of it from `view`, or all. */
export function fillPolygon(quads: Quads, points: readonly number[], deep: number, fill: number, to: number, glow: boolean, at: Place, view: Bounds | null): void {
  const c = Math.cos(at.rotation) * at.scale, s = Math.sin(at.rotation) * at.scale
  const px = (i: number) => at.x + points[i * 2] * c - points[i * 2 + 1] * s, py = (i: number) => at.y + points[i * 2] * s + points[i * 2 + 1] * c
  if (deep > 0) {
    const n = points.length / 2, ox = -deep * s, oy = deep * c
    for (let i = 0; i + 1 < n; i++) {
      const x1 = px(i), y1 = py(i), x2 = px(i + 1), y2 = py(i + 1)
      if (view && (Math.max(x1, x2, x1 + ox, x2 + ox) < view.left || Math.min(x1, x2, x1 + ox, x2 + ox) > view.right)) continue
      if (view && (Math.max(y1, y2, y1 + oy, y2 + oy) < view.top || Math.min(y1, y2, y1 + oy, y2 + oy) > view.bottom)) continue
      // From 0 at the line to 1 at the bottom, everywhere along it.
      const dx = x2 - x1, dy = y2 - y1, d = dx * oy - dy * ox
      if (Math.abs(d) < 1e-9) continue
      const ax = -dy / d, ay = dx / d
      piece(quads, x1, y1, x2, y2, x2 + ox, y2 + oy, x1 + ox, y1 + oy, 5 + (i === 0 ? 8 : 0) + (i === n - 2 ? 2 : 0), fill, to, ax, ay, x1, y1, glow)
    }
    return
  }
  if (points.length < 6) return
  let cut = known.get(points)
  if (!cut) known.set(points, (cut = triangles(points)))
  const reach = Math.max(-cut.left, cut.right, -cut.top, cut.bottom, 0) * 1.5 * at.scale
  if (view && (at.x + reach < view.left || at.x - reach > view.right || at.y + reach < view.top || at.y - reach > view.bottom)) return
  // The colors turn with it.
  const tall = Math.max(1e-6, (cut.bottom - cut.top) * at.scale * at.scale), ax = -s / tall, ay = c / tall
  const x0 = at.x - cut.top * s, y0 = at.y + cut.top * c
  for (let i = 0; i < cut.corners.length; i += 3) {
    const a = cut.corners[i], b = cut.corners[i + 1], d = cut.corners[i + 2]
    piece(quads, px(a), py(a), px(b), py(b), px(d), py(d), px(d), py(d), cut.outside[i] + cut.outside[i + 1] * 2 + cut.outside[i + 2] * 8, fill, to, ax, ay, x0, y0, glow)
  }
}

/** Four corners. `soft` has a bit for each side that is an edge of the whole, and not a seam to another piece. */
function piece(quads: Quads, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, x4: number, y4: number, soft: number, fill: number, to: number, ax: number, ay: number, x0: number, y0: number, glow: boolean): void {
  const mx = (x1 + x2 + x3 + x4) / 4, my = (y1 + y2 + y3 + y4) / 4
  corners[0] = x3; corners[1] = y3; corners[2] = x4; corners[3] = y4
  quads.add(glow ? KIND.piece | GLOW : KIND.piece, x1, y1, x2, y2, fill, NO_CLIP, ax, 0, ay, (mx - x0) * ax + (my - y0) * ay, 0, to, soft, corners)
}
const corners: [number, number, number, number] = [0, 0, 0, 0]
