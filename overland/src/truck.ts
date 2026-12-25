// The truck: a frame with a cab and a tailboard welded to it, on two wheels with springs.

import { Body, circle, Component, line, polygon, rect, Spring, Transform, Weld, Wheel, type Entity, type World } from 'glyde'
import { GOLD, INK, RED } from './look'
import type { Truck } from './store'

/** What a wheel can drive on, so that it is known whether it stands on something. */
export const Floor = new Component({})
/** `on` is how many things it stands on. */
export const Tire = new Component({ on: 0 })
/** The parts of a truck or trailer do not meet the things that only shake along. */
export const LOOSE = { mass: 0.05, hits: 0, layer: 0, radius: 2, turns: true }

export const RADIUS = 15
const frame = [-62, -7, 62, -7, 62, 5, 48, 9, -54, 9, -62, 5]
const cabin = [19, -7, 19, -50, 42, -50, 55, -28, 62, -25, 62, -7]
const tough = { turns: true, bounce: 0, friction: 0.7 }

export function wheel(world: World, x: number, y: number, radius: number, on: Entity, values: Parameters<typeof Wheel.with>[0], grip: number): Entity {
  const e = world.spawn(Transform.with({ x, y }), Body.with({ radius, mass: 1, turns: true, bounce: 0, friction: grip }), circle(radius, INK, { z: 6 }), Wheel.with({ to: on, ...values }), Tire)
  e.spawn(Transform, circle(radius * 0.55, '#d8d2dc', { z: 7 }))
  for (const a of [0, 1, 2]) e.spawn(Transform.with({ rotation: a * Math.PI / 3 }), rect(radius * 1.05, 2, '#8a8296', { z: 8 }))
  return e
}

/** Something light that shakes on a spring, for looks. */
function wobble(world: World, on: Entity, x: number, y: number, swings: number): Entity {
  const at = on.get(Transform)
  return world.spawn(Transform.with({ x: at.x + x, y: at.y + y }), Body.with(LOOSE), Spring.with({ to: on, toX: x, toY: y, length: 0, bounce: swings, damping: 0.12 }))
}

export class Lorry {
  readonly body: Entity
  readonly wheels: Entity[]
  readonly parts: Entity[] = []
  private tip: Entity
  private mast: Entity
  /** From -1, braking, to 1. */
  pedal = 0
  /** What the motor makes of it: keys are down or not, but a truck does not jump. */
  private push = 0
  private force: number
  private most: number
  private grip: number

  constructor(readonly world: World, x: number, y: number, has: Truck) {
    const at = Transform.with({ x, y })
    this.force = 3400 + has.engine * 800
    this.most = 21 + has.engine * 3.5
    this.grip = 0.95 + has.tires * 0.35
    this.body = world.spawn(at, Body.with({ points: frame, mass: 8, centerY: 10, ...tough }), polygon(frame, '#5b5168', { z: 4 }))
    // What the cargo lies on.
    this.body.spawn(Transform.with({ x: -21, y: -5 }), rect(82, 4, '#b98555', { z: 5 }))
    const cab = world.spawn(at, Body.with({ points: cabin, mass: 1, ...tough }), polygon(cabin, RED, { to: '#b8352f', z: 5 }), Weld.with({ to: this.body }))
    cab.spawn(Transform, polygon([19, -14, 62, -14, 62, -10, 19, -10], PALE, { z: 6 }))
    cab.spawn(Transform.with({ x: 60, y: -19 }), circle(3.5, GOLD, { z: 6 }))
    // The window is a hole in the cab, with the driver in it.
    cab.spawn(Transform, polygon([25, -29, 25, -45, 40, -45, 49, -29], '#bfe6ee', { to: '#8cc4d4', z: 5.1 }))
    const tall = 26 + has.sides * 7
    const board = world.spawn(Transform.with({ x: x - 60, y: y - 7 - tall / 2 }), Body.with({ width: 5, height: tall, mass: 0.3, ...tough }), rect(5, tall, '#b98555', { z: 5, radius: 1 }), Weld.with({ to: this.body, y: tall / 2 }))
    this.parts.push(cab, board)
    if (has.sides) this.body.spawn(Transform.with({ x: -21, y: -8 - has.sides * 4 }), rect(80, has.sides * 8, '#b9855599', { z: 5, radius: 1 }))
    // Counted for the wheels alone, which are light: under the whole truck this is a soft spring.
    const spring = { bounce: 7, damping: 1 + has.springs * 0.25, travel: 10 }
    this.wheels = [-38, 41].map((dx) => wheel(world, x + dx, y + 17, RADIUS, this.body, spring, this.grip))

    const head = wobble(world, cab, 36, -33, 4)
    head.add(circle(6.5, '#f2c39a', { z: 5.2 }))
    head.spawn(Transform.with({ x: 0.5, y: -4 }), polygon([-7, 1, -6, -3, 0, -5, 6, -3, 7, 1, 11, 1.6, 11, 3, -7, 3], '#3f6fb0', { z: 5.3 }))
    this.tip = wobble(world, cab, 24, -82, 3)
    this.tip.add(circle(2.5, GOLD, { z: 5 }))
    this.mast = world.spawn(Transform, line([0, 0, 1, 1], INK, { width: 1.5, z: 4 }))
    this.cab = cab
  }
  private cab: Entity

  get x() { return this.body.get(Transform).x }
  get y() { return this.body.get(Transform).y }
  get speed() { return this.body.get(Body).vx }
  get grounded() { return this.wheels.some((w) => w.get(Tire).on > 0) }

  step(dt: number) {
    const { body } = this
    const step = (this.pedal > this.push ? 0.75 : 5) * dt
    this.push += Math.max(-step, Math.min(step, this.pedal - this.push))
    if (this.pedal <= 0 && this.push > 0) this.push = 0
    const pedal = this.push
    const b = body.get(Body)
    for (const w of this.wheels) {
      const drive = w.get(Wheel), spin = w.get(Body).spin
      if (pedal > 0.05) {
        // Not all at once, or the wheels would only spin.
        drive.speed = Math.min(this.most * pedal, Math.max(spin, 0) + 5)
        drive.force = this.force * Math.min(1, pedal * 1.2)
      } else if (pedal < -0.05) {
        const back = b.vx < 15
        drive.speed = back ? -9 * -pedal : 0
        drive.force = back ? this.force * 0.8 : 5200 * -pedal
      } else { drive.speed = 0; drive.force = Math.abs(b.vx) < 12 ? 4000 : 160 }
    }
    // In the air the pedals lean it, as in every game like this.
    if (!this.grounded) b.spin -= pedal * 3.4 * dt
    const from = this.cab.get(Transform), to = this.tip.get(Transform), c = Math.cos(from.rotation), s = Math.sin(from.rotation)
    const x = from.x + 24 * c + 49 * s, y = from.y + 24 * s - 49 * c, at = this.mast.get(Transform)
    at.x = x; at.y = y
    this.mast.add(line([0, 0, (to.x - x) * 0.4 + 0.1, (to.y - y) * 0.55, to.x - x, to.y - y], INK, { width: 1.5, z: 4 }))
  }
  /** A place seen from the truck: right is where it drives. */
  inside(x: number, y: number): { x: number; y: number } { return seenFrom(this.body, x, y) }
}
const PALE = '#fdf3e0'

export function seenFrom(e: Entity, x: number, y: number): { x: number; y: number } {
  const at = e.get(Transform), c = Math.cos(at.rotation), s = Math.sin(at.rotation), dx = x - at.x, dy = y - at.y
  return { x: dx * c + dy * s, y: dy * c - dx * s }
}

/** A flat trailer with four wheels, pulled by a rope. */
export class Trailer {
  readonly body: Entity
  constructor(world: World, x: number, y: number) {
    const bed = [-52, -5, 52, -5, 48, 5, -48, 5]
    this.body = world.spawn(Transform.with({ x, y }), Body.with({ points: bed, mass: 2.5, centerY: 6, ...tough }), polygon(bed, '#8a5f43', { z: 4 }))
    for (const side of [-1, 1]) world.spawn(Transform.with({ x: x + side * 49, y: y - 9 }), Body.with({ width: 5, height: 8, mass: 0.2, ...tough }), rect(5, 8, '#b98555', { z: 5, radius: 1 }), Weld.with({ to: this.body, y: 4 }))
    for (const dx of [-32, 32]) wheel(world, x + dx, y + 14, 11, this.body, { bounce: 6, damping: 0.9, travel: 6 }, 0.8)
  }
}
