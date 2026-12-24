import { color, type ColorInput } from './core/color'
import { Component, System, type Entity, type Part } from './ecs/world'
import type { Shader } from './gpu/shader'
import type { Font } from './font'
import type { Clip, Sheet } from './gpu/sheet'
import type { Channel } from './space/skeleton'

/**
 * Where something is in the world, or from its parent if it has one. y points down and rotation is in radians.
 * `level` is the floor of a house, and things on different ones never meet. `up` is how high it is above that floor. Only an `isometric` view shows either.
 */
export const Transform = new Component({ x: 0, y: 0, rotation: 0, scale: 1, level: 0, up: 0 })

export interface Place { x: number; y: number; rotation: number; scale: number; level: number; up: number }
export const place = (): Place => ({ x: 0, y: 0, rotation: 0, scale: 1, level: 0, up: 0 })

/** Put `at`, which counts from `parent`, where it is outside of it. */
export function compose(at: Place, parent: Readonly<Place>): void {
  const c = Math.cos(parent.rotation) * parent.scale
  const s = Math.sin(parent.rotation) * parent.scale
  const { x, y } = at
  at.x = parent.x + x * c - y * s
  at.y = parent.y + x * s + y * c
  at.rotation += parent.rotation
  at.scale *= parent.scale
  at.level += parent.level
  at.up += parent.up
}

/** Where an entity is in the world, with all its parents taken into account. */
export function worldPlace(entity: Entity): Place {
  const { x, y, rotation, scale, level, up } = entity.get(Transform)
  const at = { x, y, rotation, scale, level, up }
  for (let p = entity.parent; p; p = p.parent) if (p.has(Transform)) compose(at, p.get(Transform))
  return at
}

/** A rounded rectangle, drawn centred on the Transform. Higher `z` is drawn later. `value` is a number for the shader. With `glow` it adds its light to what is behind it. */
export const Shape = new Component({
  width: 10, height: 10, radius: 0, fill: 0xffffffff, border: 0, borderWidth: 0, z: 0, shader: null as Shader | null,
  value: 0, glow: false,
})

/**
 * A frame of a Sheet. Width and height of 0 mean the size of the frame. The
 * anchor is the point of the image that sits on the Transform, from 0 to 1.
 * `flash` covers the image with a color, as strongly as its alpha says. With `glow` it adds its light to what is behind it.
 */
export const Sprite = new Component({
  sheet: null as Sheet | null, frame: 0, width: 0, height: 0, anchorX: 0.5, anchorY: 0.5, flip: false,
  tint: 0xffffffff, flash: 0, z: 0, glow: false,
})

/** Which one it is after `time`, if all have their own length. */
function frameAt(times: readonly number[], time: number, loop: boolean): number {
  let all = 0
  for (const t of times) all += t
  let left = (loop && all > 0 ? time % all : time) + 1e-6
  for (let i = 0; i < times.length; i++) { left -= times[i]; if (left < 0) return i }
  return loop ? 0 : times.length
}

/** An animation of a model from a file. */
export interface Motion {
  readonly name: string
  /** How long it is. */
  readonly seconds: number
  readonly loop: boolean
  /** The same, but it stops at its end. */
  readonly once: Motion
  /** Null until it is loaded. */
  readonly channels: readonly Channel[] | null
}
/** A motion that covers the ones before it by `much`, from 0 to 1. */
export interface Playing { clip: Motion; time: number; much: number }

/**
 * Plays a Clip on the entity's Sprite, or a motion on its Model. Needs `animate` in the scene's systems.
 * Another motion starts at its beginning, and in `fade` seconds the model moves over to it.
 */
export const Animated = new Component({ clip: null as Clip | Motion | null, time: 0, speed: 1, fade: 0.2, /** Set by `animate`. */ playing: [] as Playing[] })

export const animate = new System([Animated], (state, step) => {
  const { clip } = state, { dt } = step
  if (!clip) return
  if (!('frames' in clip)) { move(state, clip, dt); return }
  if (!step.world.has(step.index, Sprite)) return
  const sprite = step.world.view(step.index, Sprite)
  const at = clip.times ? frameAt(clip.times, state.time, clip.loop) : Math.floor(state.time * clip.fps + 1e-6)
  sprite.frame = clip.frames[clip.loop ? at % clip.frames.length : Math.min(at, clip.frames.length - 1)]
  state.time += dt * state.speed
})

function move(state: { time: number; speed: number; fade: number; playing: Playing[] }, clip: Motion, dt: number): void {
  const { playing } = state, last = playing.at(-1)
  if (last?.clip !== clip) {
    // A time that the game just set is where it starts.
    if (last && state.time === last.time) state.time = 0
    playing.push({ clip, time: state.time, much: last && state.fade > 0 ? 0 : 1 })
  }
  const top = playing.at(-1)!
  top.time = state.time
  for (const p of playing) p.time += dt * state.speed
  state.time = top.time
  for (const p of playing) if (p.much < 1) p.much = Math.min(1, p.much + dt / state.fade)
  // What is fully covered is over. A game that changes its mind in every step should not collect them.
  let first = playing.length - 1
  while (first > 0 && playing[first].much < 1) first--
  first = Math.max(first, playing.length - 6)
  if (first > 0) playing.splice(0, first)
}

/** Text in the world, centred on the Transform. For short-lived things like damage numbers: it is not in the mirror. */
export const Label = new Component({ text: '', font: null as Font | string | null, size: 16, weight: 700, color: 0xffffffff, shadow: 0, opacity: 1, z: 0 })

/** Every layer. */
export const ALL = 0xffffffff
/**
 * A physics body: a circle, or a box if it has a `width` and `height`. Boxes stay upright. Not for entities with a parent.
 * `mass: 0` is never pushed. A `sensor` notices what touches it and lets it pass. `oneWay` can be stood on, and passed from below.
 * Two bodies meet if each `hits` the `layer` of the other, see `layers()`. `gravity: 0` floats.
 */
export const Body = new Component({
  vx: 0, vy: 0, radius: 5, width: 0, height: 0, mass: 1, bounce: 0.3, friction: 0, gravity: 1, sensor: false, oneWay: false, layer: 1, hits: ALL,
})

/** Names for layers: `const { hero, enemy } = layers('hero', 'enemy')`. Join them with `|`. Layer 1 is for everything without one. */
export function layers<const N extends readonly string[]>(...names: N): Record<N[number], number> {
  if (names.length > 30) throw new Error('There can be 30 layers')
  return Object.fromEntries(names.map((n, i) => [n, 2 << i])) as Record<N[number], number>
}

export interface ShapeOptions { border?: ColorInput; borderWidth?: number; z?: number; shader?: Shader; value?: number; glow?: boolean }

export const rect = (width: number, height: number, fill: ColorInput, options: ShapeOptions & { radius?: number } = {}): Part =>
  Shape.with({ width, height, ...options, fill: color(fill), border: options.border === undefined ? 0 : color(options.border) })

export const circle = (radius: number, fill: ColorInput, options: ShapeOptions = {}): Part =>
  rect(radius * 2, radius * 2, fill, { ...options, radius })
