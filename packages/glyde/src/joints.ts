// Joints: components that hang a body on another one.

import { Component, type Entity } from './ecs/world'

/** What all joints have. */
const common = {
  /** The other body. Without one it hangs on the world. */
  to: null as Entity | null,
  /** The body that hangs, if that is not the entity with this component. For bodies with two joints of a kind. */
  from: null as Entity | null,
  /** Where it is fixed, seen from its own body. */
  x: 0, y: 0,
  /** Do both still collide with each other? */
  collide: false,
  /** It comes off when it has to hold more than this. See `load`, and `physics.broke`. */
  breaks: Infinity,
  /** How much it holds now: mass times units per second, per second. A resting body of mass 1 has 980. */
  load: 0,
}

/**
 * A pin through two bodies, around which they turn. `toX` and `toY` are where it is on the other one, and left out it is
 * where both are at the start. `min` and `max` limit the angle, counted from the start. With a `torque` it is a motor
 * that tries to turn with `speed`, or a brake if that is 0.
 */
export const Hinge = new Component({ ...common, toX: NaN, toY: NaN, min: -Infinity, max: Infinity, speed: 0, torque: 0, rest: NaN })

/**
 * A wheel with a spring that goes up and down on the other body, or along `angle`. `bounce` is how many times a second
 * it swings by itself, `damping` how soon it stops (1 is at once), and `travel` how far it can go to each side. The more
 * weight is on it, the more `bounce` it needs, or it sinks to the end of its `travel`. With a `force` it
 * is a motor: it pushes on the ground with that much until it turns with `speed`, in radians per second. A `speed` of 0 brakes.
 */
export const Wheel = new Component({ ...common, toX: NaN, toY: NaN, angle: 0, bounce: 4, damping: 0.7, travel: 12, speed: 0, force: 0 })

/** Keeps two points from getting further apart than `length`. Left out, that is how far they are at the start. */
export const Rope = new Component({ ...common, toX: 0, toY: 0, length: NaN })

/** Pulls and pushes until two points are `length` apart. With a length of 0 and no `to` it drags the body to `toX`, `toY`. */
export const Spring = new Component({ ...common, toX: 0, toY: 0, length: NaN, bounce: 3, damping: 0.4 })

/** Holds two bodies together as if they were one. */
export const Weld = new Component({ ...common, toX: NaN, toY: NaN, rest: NaN })

/**
 * Slides along a line and does not turn: a lift, a drawer, a piston. The line goes along `angle` on the other body, 0 is to
 * the right. `min` and `max` are how far, counted from the start. With a `force` it is a motor that moves with `speed`,
 * or holds if that is 0.
 */
export const Slider = new Component({ ...common, toX: NaN, toY: NaN, angle: 0, min: -Infinity, max: Infinity, speed: 0, force: 0, rest: NaN })

/**
 * A rope over two rolls that hang in the world, at `rollX`, `rollY` for this body and `toRollX`, `toRollY` for the other. If one
 * goes down, the other goes up. With a `ratio` of 2, this one goes twice as far, and the other is lifted with twice the strength.
 * `length` is that of the rope, and left out it is tight at the start.
 */
export const Pulley = new Component({ ...common, collide: true, toX: 0, toY: 0, rollX: 0, rollY: 0, toRollX: 0, toRollY: 0, ratio: 1, length: NaN })

/**
 * Teeth: both turn together, in opposite ways. With a `ratio` of 2 this one turns twice as fast as the other, as if that had
 * twice as many teeth. Below 0 they turn the same way, like with a chain. Each still needs something that holds it, such as a `Hinge`.
 */
export const Gear = new Component({ ...common, toX: 0, toY: 0, ratio: 1, rest: NaN })

export const JOINTS = [Hinge, Wheel, Rope, Spring, Weld, Slider, Pulley, Gear] as const
export type Joint = (typeof JOINTS)[number]
