// What covers the picture while one scene follows another.

import { alpha, color, type Color, type ColorInput } from './core/color'
import { clamp, fract, smoothstep } from './core/math'
import type { Entity } from './ecs/world'
import { KIND, NO_CLIP, type Quads } from './gpu/quads'
import { shader, type Shader } from './gpu/shader'

export interface Point { x: number; y: number; level?: number; up?: number }
/** What a transition has to cover, in device pixels. */
export interface Stage {
  width: number
  height: number
  dpr: number
  /** Where a place in the world is on screen. */
  toScreen(at: Entity | Point): { x: number; y: number }
}

export interface TransitionOptions {
  /** For closing and opening together. */
  seconds?: number
  color?: ColorInput
}

/** For `game.go`. `fade()`, `wipe()` and `iris()` make one, and `transition()` one of your own. */
export class Transition {
  constructor(
    readonly seconds: number,
    /** `covered` goes from 0 to 1 while it closes, and back while it opens. */
    readonly draw: (quads: Quads, covered: number, opening: boolean, stage: Stage) => void,
  ) {}
}

const whole = (quads: Quads, { width, height }: Stage, fill: Color, shader: Shader | null = null, value = 0) =>
  quads.add(KIND.shape, width / 2, height / 2, width / 2, height / 2, fill, NO_CLIP, 0, 0, 0, 0, 0, fill, value, undefined, shader)
const soft = (t: number) => t * t * (3 - 2 * t)

/** Your own: the shader gets a `value` from 0, where all can be seen, to 1, where nothing can. Clear parts show the scene. */
export const transition = (shader: Shader, seconds = 0.8, fill: ColorInput = '#000'): Transition =>
  new Transition(seconds, (quads, covered, _, stage) => whole(quads, stage, color(fill), shader, covered))

/** Through one color. */
export const fade = ({ seconds = 0.6, color: fill = '#000' }: TransitionOptions = {}): Transition =>
  new Transition(seconds, (quads, covered, _, stage) => whole(quads, stage, alpha(color(fill), soft(covered))))

/** `value` is the direction in whole degrees, and after the point how much is covered. */
const wiping = /* @__PURE__ */ shader(({ x, y, width, height, color, opacity, value }) => {
  const angle = Math.floor(value) * Math.PI / 180
  const c = Math.cos(angle), s = Math.sin(angle)
  const reach = (Math.abs(c) * width + Math.abs(s) * height) / 2
  const at = ((x - 0.5) * width * c + (y - 0.5) * height * s) / reach
  const edge = fract(value) / 0.999 * 2 - 1
  return alpha(color, clamp((edge - at) * reach + 0.5) * opacity)
})
/** A straight edge goes over the picture. 0 degrees is from left to right, 90 from top to bottom. */
export const wipe = (angle = 0, { seconds = 0.8, color: fill = '#000' }: TransitionOptions = {}): Transition =>
  new Transition(seconds, (quads, covered, opening, stage) => {
    // It goes on in the same direction when it opens.
    const degrees = ((Math.round(angle) + (opening ? 180 : 0)) % 360 + 360) % 360
    whole(quads, stage, color(fill), wiping, degrees + soft(covered) * 0.999)
  })

/** `value` is the radius of the hole. */
const hole = /* @__PURE__ */ shader(({ x, y, width, height, color, value }) =>
  alpha(color, smoothstep(value - 1, value + 1, Math.hypot((x - 0.5) * width, (y - 0.5) * height))))
/** A round hole that closes on the middle, or on something in the world. It opens from the middle. */
export const iris = ({ seconds = 1, color: fill = '#000', at }: TransitionOptions & { at?: Entity | Point } = {}): Transition => {
  // It stays where it was if that is destroyed.
  let to: { x: number; y: number } | null = null
  return new Transition(seconds, (quads, covered, opening, stage) => {
    const { width, height, toScreen } = stage
    if (at && !opening && (!('alive' in at) || at.alive)) to = toScreen(at)
    const { x, y } = (!opening && to) || { x: width / 2, y: height / 2 }
    // So large that it covers the screen from any point on it.
    const far = Math.hypot(Math.max(x, width - x), Math.max(y, height - y))
    const c = color(fill)
    // Below 0, so that nothing of its soft edge is left.
    const radius = (far + 2) * (1 - soft(covered)) - 2
    quads.add(KIND.shape, x, y, far + 2, far + 2, c, NO_CLIP, 0, 0, 0, 0, 0, c, radius, undefined, hole)
  })
}
