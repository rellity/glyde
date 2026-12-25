// The truck: a frame with a cab and a tailboard welded to it, on two wheels with springs.

import { Circle, Group, Line, placeOf, Polygon, Rect, type At, type Body, type Physics, type Scene, type Wheel, type WheelOptions } from 'glyde'
import { GOLD, INK, RED } from './look'
import type { Truck } from './store'

export const RADIUS = 15
const FRAME = [-62, -7, 62, -7, 62, 5, 48, 9, -54, 9, -62, 5]
const CABIN = [19, -7, 19, -50, 42, -50, 55, -28, 62, -25, 62, -7]
const PALE = '#fdf3e0'
const TOUGH = { turns: true, bounce: 0, friction: 0.7 }

/** A wheel, with its spokes. */
export class Tire extends Circle {
  /** How many things it stands on. */
  on = 0
  readonly body: Body
  readonly motor: Wheel
  constructor(scene: Scene, physics: Physics, x: number, y: number, radius: number, under: Group, spring: WheelOptions, grip: number) {
    super(radius, INK, { x, y, z: 6 })
    this.add(new Circle(radius * 0.55, '#d8d2dc', { z: 1 }))
    for (const a of [0, 1, 2]) this.add(new Rect(radius * 1.05, 2, '#8a8296', { rotation: a * Math.PI / 3, z: 2 }))
    scene.add(this)
    this.body = physics.add(this, { radius, mass: 1, turns: true, bounce: 0, friction: grip })
    this.motor = physics.wheel(this, under, spring)
  }
}

export class Lorry {
  readonly frame: Polygon
  readonly body: Body
  readonly wheels: Tire[]
  readonly parts: Group[]
  private cab: Polygon
  /** The end of the aerial, and the wire to it. */
  private tip: Group
  private mast: Line
  /** From -1, braking, to 1. */
  pedal = 0
  /** What the motor makes of it: keys are down or not, but a truck does not jump. */
  private push = 0
  private force: number
  private most: number

  constructor(scene: Scene, private physics: Physics, x: number, y: number, has: Truck) {
    this.force = 3400 + has.engine * 800
    this.most = 21 + has.engine * 3.5

    const frame = (this.frame = scene.add(new Polygon(FRAME, '#5b5168', { x, y, z: 4 })))
    this.body = physics.add(frame, { points: FRAME, mass: 8, centerY: 10, ...TOUGH })
    // What the cargo lies on.
    frame.add(new Rect(82, 4, '#b98555', { x: -21, y: -5, z: 1 }))

    const cab = (this.cab = scene.add(new Polygon(CABIN, RED, { to: '#b8352f', x, y, z: 5 })))
    physics.add(cab, { points: CABIN, mass: 1, ...TOUGH })
    physics.weld(cab, frame)
    cab.add(new Polygon([19, -14, 62, -14, 62, -10, 19, -10], PALE, { z: 1 }))
    cab.add(new Circle(3.5, GOLD, { x: 60, y: -19, z: 1 }))
    // The window is a hole in the cab, with the driver in it.
    cab.add(new Polygon([25, -29, 25, -45, 40, -45, 49, -29], '#bfe6ee', { to: '#8cc4d4', z: 0.1 }))

    const tall = 26 + has.sides * 7
    const board = scene.add(new Rect(5, tall, '#b98555', { x: x - 60, y: y - 7 - tall / 2, z: 5, radius: 1 }))
    physics.add(board, { width: 5, height: tall, mass: 0.3, ...TOUGH })
    physics.weld(board, frame, { y: tall / 2 })
    this.parts = [cab, board]
    if (has.sides) frame.add(new Rect(80, has.sides * 8, '#b9855599', { x: -21, y: -8 - has.sides * 4, z: 1, radius: 1 }))

    // Counted for the wheels alone, which are light: under the whole truck this is a soft spring.
    const spring = { bounce: 7, damping: 1 + has.springs * 0.25, travel: 10 }
    this.wheels = [-38, 41].map((dx) => new Tire(scene, physics, x + dx, y + 17, RADIUS, frame, spring, 0.95 + has.tires * 0.35))

    const head = scene.add(this.wobble(new Circle(6.5, '#f2c39a', { z: 5.2 }), 36, -33, 4))
    head.add(new Polygon([-7, 1, -6, -3, 0, -5, 6, -3, 7, 1, 11, 1.6, 11, 3, -7, 3], '#3f6fb0', { x: 0.5, y: -4, z: 0.1 }))
    this.tip = scene.add(this.wobble(new Circle(2.5, GOLD, { z: 5 }), 24, -82, 3))
    this.mast = scene.add(new Line([0, 0, 1, 1], INK, { width: 1.5, z: 4 }))
  }
  /** Something light that shakes on a spring at the cab, for looks. It meets nothing. */
  private wobble<T extends Group>(thing: T, x: number, y: number, bounce: number): T {
    const { cab, physics } = this
    thing.x = cab.x + x; thing.y = cab.y + y
    physics.add(thing, { mass: 0.05, hits: 0, layer: 0, radius: 2, turns: true })
    physics.spring(thing, cab, { toX: x, toY: y, length: 0, bounce, damping: 0.12 })
    return thing
  }

  get x() { return this.frame.x }
  get y() { return this.frame.y }
  get speed() { return this.body.vx }
  get grounded() { return this.wheels.some((w) => w.on > 0) }

  step(dt: number) {
    const { body } = this
    const step = (this.pedal > this.push ? 0.75 : 5) * dt
    this.push += Math.max(-step, Math.min(step, this.pedal - this.push))
    if (this.pedal <= 0 && this.push > 0) this.push = 0
    const pedal = this.push
    for (const { motor, body: { spin } } of this.wheels) {
      if (pedal > 0.05) {
        // Not all at once, or the wheels would only spin.
        motor.speed = Math.min(this.most * pedal, Math.max(spin, 0) + 5)
        motor.force = this.force * Math.min(1, pedal * 1.2)
      } else if (pedal < -0.05) {
        const back = body.vx < 15
        motor.speed = back ? -9 * -pedal : 0
        motor.force = back ? this.force * 0.8 : 5200 * -pedal
      } else { motor.speed = 0; motor.force = Math.abs(body.vx) < 12 ? 4000 : 160 }
    }
    // In the air the pedals lean it, as in every game like this.
    if (!this.grounded) body.spin -= pedal * 3.4 * dt
    const { mast, tip } = this
    Object.assign(mast, outside(this.cab, 24, -49))
    const x = tip.x - mast.x, y = tip.y - mast.y
    mast.points = [0, 0, x * 0.4 + 0.1, y * 0.55, x, y]
  }
  /** A place seen from the truck: right is where it drives. */
  inside(at: At) { return seenFrom(this.frame, at) }
}

/** A place in the world, seen from a thing. */
export function seenFrom(from: At, to: At): { x: number; y: number } {
  const { x, y, rotation } = placeOf(from), c = Math.cos(rotation), s = Math.sin(rotation), dx = to.x - x, dy = to.y - y
  return { x: dx * c + dy * s, y: dy * c - dx * s }
}
/** And the other way round. */
export function outside(from: At, dx: number, dy: number): { x: number; y: number } {
  const { x, y, rotation } = placeOf(from), c = Math.cos(rotation), s = Math.sin(rotation)
  return { x: x + dx * c - dy * s, y: y + dx * s + dy * c }
}

/** A flat trailer with four wheels, pulled by a rope. */
export class Trailer {
  readonly bed: Polygon
  constructor(scene: Scene, physics: Physics, x: number, y: number) {
    const points = [-52, -5, 52, -5, 48, 5, -48, 5]
    const bed = (this.bed = scene.add(new Polygon(points, '#8a5f43', { x, y, z: 4 })))
    physics.add(bed, { points, mass: 2.5, centerY: 6, ...TOUGH })
    for (const side of [-1, 1]) {
      const board = scene.add(new Rect(5, 8, '#b98555', { x: x + side * 49, y: y - 9, z: 5, radius: 1 }))
      physics.add(board, { width: 5, height: 8, mass: 0.2, ...TOUGH })
      physics.weld(board, bed, { y: 4 })
    }
    for (const dx of [-32, 32]) new Tire(scene, physics, x + dx, y + 14, 11, bed, { bounce: 6, damping: 0.9, travel: 6 }, 0.8)
  }
}
