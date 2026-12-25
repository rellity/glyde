// What physics knows about a thing: how large and heavy it is, and how it moves.

import { outlineOf } from './outline'
import type { Physics } from './physics'
import { endsWithout, type At } from './thing'

/** Every layer. */
export const ALL = 0xffffffff
/** Names for layers: `const { hero, enemy } = layers('hero', 'enemy')`. Join them with `|`. Layer 1 is for everything without one. */
export function layers<const N extends readonly string[]>(...names: N): Record<N[number], number> {
  if (names.length > 30) throw new Error('There can be 30 layers')
  return Object.fromEntries(names.map((n, i) => [n, 2 << i])) as Record<N[number], number>
}

export interface BodyOptions {
  vx?: number
  vy?: number
  /** How fast it turns, in radians per second. Only if it `turns`. */
  spin?: number
  /** A circle, unless it has a `width` and `height` or `points`. */
  radius?: number
  width?: number
  height?: number
  /** Any shape without dents: x, y, x, y and so on, seen from the thing. */
  points?: readonly number[] | null
  /** Without it, it stays upright. */
  turns?: boolean
  /** Moves its middle by weight. */
  centerX?: number
  centerY?: number
  /** With 0 it is never pushed. */
  mass?: number
  bounce?: number
  friction?: number
  /** How much of the gravity it feels. With 0 it floats. */
  gravity?: number
  /** Notices what touches it and lets it pass. */
  sensor?: boolean
  /** Can be stood on, and passed from below. */
  oneWay?: boolean
  /** Two bodies meet if each `hits` the `layer` of the other, see `layers()`. */
  layer?: number
  hits?: number
}

/**
 * The body of a thing, made with `physics.add`. The place stays in the thing: `body.at.x`. Physics moves that.
 * All of this can change at any time.
 */
export class Body {
  vx: number
  vy: number
  spin: number
  radius: number
  width: number
  height: number
  points: readonly number[] | null
  turns: boolean
  centerX: number
  centerY: number
  mass: number
  bounce: number
  friction: number
  gravity: number
  sensor: boolean
  oneWay: boolean
  layer: number
  hits: number
  /** How much the hardest hit of the last step changed its speed. */
  shock = 0
  /** For the engine: where physics keeps it, or -1. */
  row = -1
  constructor(readonly physics: Physics, /** What it moves. */ readonly at: At, options: BodyOptions = {}) {
    const {
      vx = 0, vy = 0, spin = 0, radius = 5, width = 0, height = 0, points = null, turns = false, centerX = 0, centerY = 0,
      mass = 1, bounce = 0.3, friction = 0, gravity = 1, sensor = false, oneWay = false, layer = 1, hits = ALL,
    } = options
    this.vx = vx; this.vy = vy; this.spin = spin; this.radius = radius; this.width = width; this.height = height; this.points = points
    this.turns = turns; this.centerX = centerX; this.centerY = centerY; this.mass = mass; this.bounce = bounce; this.friction = friction
    this.gravity = gravity; this.sensor = sensor; this.oneWay = oneWay; this.layer = layer; this.hits = hits
  }
  /** False when it or its thing was removed. */
  get alive(): boolean { return this.row >= 0 }
  /** Take it out of physics. The thing stays. */
  remove(): void {
    endsWithout(this.at, this)
    this.physics.drop(this)
  }
  /**
   * Hit it: it gets faster by `by` divided by its mass. If it `turns`, a hit beside its middle also turns it.
   * `at` is a point in the world, and left out it is the middle.
   */
  push(by: { x: number; y: number }, at?: { x: number; y: number }): void {
    if (!(this.mass > 0)) return
    const { inertia, middleX, middleY } = formOf(this)
    this.vx += by.x / this.mass
    this.vy += by.y / this.mass
    if (!at || !(inertia > 0)) return
    const { x: ox, y: oy, rotation = 0 } = this.at
    const c = Math.cos(rotation), s = Math.sin(rotation)
    const x = at.x - ox - middleX * c + middleY * s, y = at.y - oy - middleX * s - middleY * c
    this.spin += (x * by.y - y * by.x) / (this.mass * inertia)
  }
}

/** How hard a body is to turn, and where its middle is. Upright ones cannot be turned. */
const form = { inertia: 0, middleX: 0, middleY: 0 }
export function formOf(b: Body): typeof form {
  const { points, width: w, height: h } = b
  form.middleX = b.centerX; form.middleY = b.centerY
  if (points) {
    const o = outlineOf(points)
    form.middleX += o.middleX; form.middleY += o.middleY
    form.inertia = o.inertia
  } else form.inertia = w > 0 && h > 0 ? (w * w + h * h) / 12 : b.radius ** 2 / 2
  form.inertia = b.turns ? form.inertia + b.centerX ** 2 + b.centerY ** 2 : 0
  return form
}
