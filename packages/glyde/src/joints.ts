// Joints: they hang a body on another one, or on the world. `physics.hinge()` and the others make them.

import type { Body } from './body'
import type { Physics } from './physics'

export interface JointOptions {
  /** Where it is fixed, seen from its own body. */
  x?: number
  y?: number
  /** Do both still collide with each other? */
  collide?: boolean
  /** It comes off when it has to hold more than this. See `load`, and `physics.broke`. */
  breaks?: number
}
/** Where it is on the other body, or in the world without one. */
interface Ends { toX?: number; toY?: number }

/** What all joints have. */
export abstract class Joint {
  abstract readonly kind: number
  x: number
  y: number
  collide: boolean
  breaks: number
  /** How much it holds now: mass times units per second, per second. A resting body of mass 1 has 980. */
  load = 0
  alive = true
  constructor(readonly physics: Physics, /** The body that hangs. */ readonly body: Body, /** The other body. Without one it hangs on the world. */ readonly to: Body | null, { x = 0, y = 0, collide = false, breaks = Infinity }: JointOptions) {
    this.x = x; this.y = y; this.collide = collide; this.breaks = breaks
  }
  /** Take it away. */
  remove(): void { this.physics.loosen(this) }
}

export interface HingeOptions extends JointOptions, Ends {
  /** Limits for the angle, counted from the start. */
  min?: number
  max?: number
  /** With a `torque` it is a motor that tries to turn with `speed`, or a brake if that is 0. */
  speed?: number
  torque?: number
  rest?: number
}
/** A pin through two bodies, around which they turn. `toX` and `toY` left out, it is where both are at the start. */
export class Hinge extends Joint {
  readonly kind = 0
  toX: number; toY: number; min: number; max: number; speed: number; torque: number; rest: number
  constructor(physics: Physics, body: Body, to: Body | null, options: HingeOptions = {}) {
    super(physics, body, to, options)
    const { toX = NaN, toY = NaN, min = -Infinity, max = Infinity, speed = 0, torque = 0, rest = NaN } = options
    this.toX = toX; this.toY = toY; this.min = min; this.max = max; this.speed = speed; this.torque = torque; this.rest = rest
  }
}

export interface WheelOptions extends JointOptions, Ends {
  /** The way of the spring. 0 is up and down on the other body. */
  angle?: number
  /** How many times a second it swings by itself. The more weight is on it, the more it needs, or it sinks to the end of its `travel`. */
  bounce?: number
  /** How soon that stops. 1 is at once. */
  damping?: number
  /** How far it can go to each side. */
  travel?: number
  /** With a `force` it is a motor: it pushes on the ground with that much until it turns with `speed`, in radians per second. A `speed` of 0 brakes. */
  speed?: number
  force?: number
}
/** A wheel with a spring. */
export class Wheel extends Joint {
  readonly kind = 1
  toX: number; toY: number; angle: number; bounce: number; damping: number; travel: number; speed: number; force: number
  constructor(physics: Physics, body: Body, to: Body | null, options: WheelOptions = {}) {
    super(physics, body, to, options)
    const { toX = NaN, toY = NaN, angle = 0, bounce = 4, damping = 0.7, travel = 12, speed = 0, force = 0 } = options
    this.toX = toX; this.toY = toY; this.angle = angle; this.bounce = bounce; this.damping = damping; this.travel = travel; this.speed = speed; this.force = force
  }
}

export interface RopeOptions extends JointOptions, Ends { /** Left out, that is how far they are at the start. */ length?: number }
/** Keeps two points from getting further apart than `length`. */
export class Rope extends Joint {
  readonly kind = 2
  toX: number; toY: number; length: number
  constructor(physics: Physics, body: Body, to: Body | null, options: RopeOptions = {}) {
    super(physics, body, to, options)
    const { toX = 0, toY = 0, length = NaN } = options
    this.toX = toX; this.toY = toY; this.length = length
  }
}

export interface SpringOptions extends RopeOptions { bounce?: number; damping?: number }
/** Pulls and pushes until two points are `length` apart. With a length of 0 and no other body it drags the body to `toX`, `toY`. */
export class Spring extends Joint {
  readonly kind = 3
  toX: number; toY: number; length: number; bounce: number; damping: number
  constructor(physics: Physics, body: Body, to: Body | null, options: SpringOptions = {}) {
    super(physics, body, to, options)
    const { toX = 0, toY = 0, length = NaN, bounce = 3, damping = 0.4 } = options
    this.toX = toX; this.toY = toY; this.length = length; this.bounce = bounce; this.damping = damping
  }
}

export interface WeldOptions extends JointOptions, Ends { rest?: number }
/** Holds two bodies together as if they were one. */
export class Weld extends Joint {
  readonly kind = 4
  toX: number; toY: number; rest: number
  constructor(physics: Physics, body: Body, to: Body | null, options: WeldOptions = {}) {
    super(physics, body, to, options)
    const { toX = NaN, toY = NaN, rest = NaN } = options
    this.toX = toX; this.toY = toY; this.rest = rest
  }
}

export interface SliderOptions extends JointOptions, Ends {
  /** The way of the line on the other body. 0 is to the right. */
  angle?: number
  /** How far it can go, counted from the start. */
  min?: number
  max?: number
  /** With a `force` it is a motor that moves with `speed`, or holds if that is 0. */
  speed?: number
  force?: number
  rest?: number
}
/** Slides along a line and does not turn: a lift, a drawer, a piston. */
export class Slider extends Joint {
  readonly kind = 5
  toX: number; toY: number; angle: number; min: number; max: number; speed: number; force: number; rest: number
  constructor(physics: Physics, body: Body, to: Body | null, options: SliderOptions = {}) {
    super(physics, body, to, options)
    const { toX = NaN, toY = NaN, angle = 0, min = -Infinity, max = Infinity, speed = 0, force = 0, rest = NaN } = options
    this.toX = toX; this.toY = toY; this.angle = angle; this.min = min; this.max = max; this.speed = speed; this.force = force; this.rest = rest
  }
}

export interface PulleyOptions extends JointOptions, Ends {
  /** The roll for this body, and the one for the other. */
  rollX?: number
  rollY?: number
  toRollX?: number
  toRollY?: number
  /** With 2, this one goes twice as far, and the other is lifted with twice the strength. */
  ratio?: number
  /** Of the whole rope. Left out it is tight at the start. */
  length?: number
}
/** A rope over two rolls that hang in the world. If one body goes down, the other goes up. */
export class Pulley extends Joint {
  readonly kind = 6
  toX: number; toY: number; rollX: number; rollY: number; toRollX: number; toRollY: number; ratio: number; length: number
  constructor(physics: Physics, body: Body, to: Body | null, options: PulleyOptions = {}) {
    super(physics, body, to, { collide: true, ...options })
    const { toX = 0, toY = 0, rollX = 0, rollY = 0, toRollX = 0, toRollY = 0, ratio = 1, length = NaN } = options
    this.toX = toX; this.toY = toY; this.rollX = rollX; this.rollY = rollY; this.toRollX = toRollX; this.toRollY = toRollY; this.ratio = ratio; this.length = length
  }
}

export interface GearOptions extends JointOptions { /** With 2, this one turns twice as fast as the other. Below 0 they turn the same way, like with a chain. */ ratio?: number; rest?: number }
/** Teeth: both turn together, in opposite ways. Each still needs something that holds it, such as a hinge. */
export class Gear extends Joint {
  readonly kind = 7
  toX = 0; toY = 0; ratio: number; rest: number
  constructor(physics: Physics, body: Body, to: Body | null, options: GearOptions = {}) {
    super(physics, body, to, options)
    const { ratio = 1, rest = NaN } = options
    this.ratio = ratio; this.rest = rest
  }
}
export type AnyJoint = Hinge | Wheel | Rope | Spring | Weld | Slider | Pulley | Gear
