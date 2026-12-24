// Lines, and the trails that things leave behind them.

import { color, mix, type Color, type ColorInput } from './core/color'
import { compose, Transform, type Place } from './components'
import { Component, System, type Part, type World } from './ecs/world'
import { GLOW, KIND, NO_CLIP, type Quads } from './gpu/quads'

/** A line through `points`, which are x, y, x, y and so on, seen from the Transform. Usually made with `line()`. */
export const Line = new Component({ points: [] as readonly number[], width: 2, color: 0xffffffff, closed: false, glow: false, z: 0 })

export interface LineOptions { width?: number; closed?: boolean; glow?: boolean; z?: number }
export const line = (points: readonly number[], fill: ColorInput, options: LineOptions = {}): Part =>
  Line.with({ points, color: color(fill), ...options })

/**
 * The way that an entity came, for the last `seconds`. It gets thinner and
 * turns into `colorTo`. Needs `trails` in the scene's systems, after what moves
 * it. Empty `points` after a jump to another place.
 */
export const Trail = new Component({
  seconds: 0.3, width: 6, widthTo: 0, color: 0xffffffff, colorTo: 0x00ffffff, glow: false, z: -1,
  /** x, y and time, from old to new. */
  points: [] as number[], time: 0,
})

/** Shorter steps than this are left out, in units of the world. */
const NEAR = 1.5

/** Where a row is in the world. */
function place(world: World, row: number): Place {
  const t = world.store(Transform)
  const at = { x: t.x[row], y: t.y[row], rotation: t.rotation[row], scale: t.scale[row], level: 0, up: 0 }
  for (let p = world.parents[row]; p >= 0; p = world.parents[p]) {
    if (world.has(p, Transform)) compose(at, { x: t.x[p], y: t.y[p], rotation: t.rotation[p], scale: t.scale[p], level: 0, up: 0 })
  }
  return at
}

export const trails = new System([Transform, Trail], (_, trail, { dt, world, index }) => {
  const { points } = trail
  const now = (trail.time += dt)
  const { x, y } = place(world, index)
  const last = points.length - 3
  if (last < 0 || Math.hypot(x - points[last], y - points[last + 1]) >= NEAR) points.push(x, y, now)
  // Standing still, the newest one stays young, or the trail would let go of its entity.
  else if (last === 0) points[2] = now
  let old = 0
  while (old + 3 < points.length && points[old + 5] < now - trail.seconds) old += 3
  if (old) points.splice(0, old)
})

/** A point of a line that is ready to be drawn. */
interface Knot { x: number; y: number; half: number; color: Color }
/** Not cut: a line ends here, and is round. */
const END = [0, 0] as const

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

/** Moves points from the world to where they are drawn. */
export type Project = (at: { x: number; y: number }) => void

/** Draws the Line of a row, which is at `at`. */
export function drawLine(quads: Quads, world: World, row: number, at: Place, project?: Project): void {
  const l = world.store(Line)
  const c = Math.cos(at.rotation) * at.scale, s = Math.sin(at.rotation) * at.scale
  const points = l.points[row], knots: Knot[] = []
  for (let i = 0; i + 1 < points.length; i += 2) {
    knots.push({ x: at.x + points[i] * c - points[i + 1] * s, y: at.y + points[i] * s + points[i + 1] * c, half: l.width[row] * at.scale / 2, color: l.color[row] })
  }
  if (project) knots.forEach(project)
  stroke(quads, knots, l.closed[row] === 1, l.glow[row] === 1)
}

/** Draws the Trail of a row, up to where the entity is drawn. `ago` is how long before the last step that is. */
export function drawTrail(quads: Quads, world: World, row: number, at: Place, ago: number, project?: Project): void {
  const t = world.store(Trail)
  const points = t.points[row]
  if (points.length < 3) return
  const now = t.time[row] - ago
  const knots: Knot[] = []
  const add = (x: number, y: number, age: number) => {
    const k = Math.max(0, Math.min(1, age / t.seconds[row]))
    knots.push({ x, y, half: (t.width[row] + (t.widthTo[row] - t.width[row]) * k) / 2, color: mix(t.color[row], t.colorTo[row], k) })
  }
  // The newest point may be ahead of the picture, which is between two steps.
  const count = points.length / 3
  for (let i = 0; i < count && points[i * 3 + 2] < now; i++) {
    const [x, y, time] = [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]]
    const old = now - time - t.seconds[row]
    if (old <= 0 || i + 1 >= count) { add(x, y, now - time); continue }
    // The oldest piece gets shorter bit by bit, not all at once.
    const next = i * 3 + 3, part = Math.min(1, old / Math.max(1e-6, points[next + 2] - time))
    add(x + (points[next] - x) * part, y + (points[next + 1] - y) * part, t.seconds[row])
  }
  add(at.x, at.y, 0)
  if (project) knots.forEach(project)
  if (knots.length > 1) stroke(quads, knots, false, t.glow[row] === 1)
}
