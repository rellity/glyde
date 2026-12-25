// What a scene is made of: plain objects with a place. Change their fields and
// the next picture shows it. Nothing here asks for a pattern: extend them, keep
// them in classes of your own, or use none and draw by hand.

import { color, type ColorInput } from './core/color'
import type { Atlas } from './gpu/atlas'
import { GLOW, KIND, NO_CLIP, type Quads } from './gpu/quads'
import type { Shader } from './gpu/shader'
import type { Clip, Sheet } from './gpu/sheet'
import type { Font } from './font'
import type { Isometric } from './iso/view'
import { drawWords, type Grid } from './label'
import type { Pen } from './pen'
import type { Bounds } from './physics'

export interface Place { x: number; y: number; rotation: number; scale: number; floor: number; up: number }
export const place = (): Place => ({ x: 0, y: 0, rotation: 0, scale: 1, floor: 0, up: 0 })

/** Put `at`, which counts from `parent`, where it is outside of it. */
export function compose(at: Place, parent: Readonly<Place>): void {
  const c = Math.cos(parent.rotation) * parent.scale
  const s = Math.sin(parent.rotation) * parent.scale
  const { x, y } = at
  at.x = parent.x + x * c - y * s
  at.y = parent.y + x * s + y * c
  at.rotation += parent.rotation
  at.scale *= parent.scale
  at.floor += parent.floor
  at.up += parent.up
}

/** Anything with a place, also objects of your own. */
export interface At { x: number; y: number; rotation?: number; scale?: number; floor?: number; up?: number }

// The engine's own fields have symbols for names, because games extend these classes and give them fields of all sorts.
const PARENT = Symbol('parent'), KIDS = Symbol('children'), GONE = Symbol('gone'), ENDS = Symbol('ends'), FLAT = Symbol('flat')
/** Where it was at the last step. */
export const BEFORE = Symbol('before')
/** Draws it. */
export const PAINT = Symbol('paint')
/** Moves its own drawing on by one step. */
export const STEP = Symbol('step')

/** Does it go on by itself, so that pictures have to follow each other? */
export const MOVES = Symbol('moves')

/** What is needed to draw one picture. */
export interface Painting {
  quads: Quads
  /** What can be seen, and the middle of it. */
  view: Bounds
  middle: { x: number; y: number }
  atlas: Atlas | null
  grid: Grid
  pen: Pen
  /** Seconds from this picture to the last step, and from the start of the scene to this picture. */
  ago: number
  now: number
  /** In a view from an angle: from the world to where it is drawn, for what has several points. */
  project?: ((at: { x: number; y: number }) => void) | null
  isometric?: Isometric | null
  /** False when text did not fit in the atlas. */
  fits: boolean
}

export interface GroupOptions {
  x?: number
  y?: number
  /** In radians. */
  rotation?: number
  scale?: number
  z?: number
  visible?: boolean
  floor?: number
  up?: number
}

/** Something with a place, and things in it that move, turn and grow with it. Draws nothing itself. */
export class Group {
  /** In the world, or from its parent if it has one. y points down. */
  x: number
  y: number
  rotation: number
  scale: number
  /** What is higher is drawn later. Counts from its parent, and at the same height the order in which they were added decides. */
  z: number
  /** Also hides what is in it. */
  visible: boolean
  /** The floor of a house, for an `isometric` view. Things on different ones never meet. */
  floor: number
  /** How high it is above that floor. */
  up: number
  private [PARENT]: Group | null = null
  private [KIDS]: Group[] = []
  private [GONE] = false
  private [ENDS]: Set<{ remove(): void }> | null = null
  private [FLAT]: Group[] | null = null;
  [BEFORE]: Place | null = null;
  [PAINT]?(p: Painting, at: Place): void;
  [STEP]?(dt: number): void;
  get [MOVES](): boolean { return false }

  constructor({ x = 0, y = 0, rotation = 0, scale = 1, z = 0, visible = true, floor = 0, up = 0 }: GroupOptions = {}) {
    this.x = x; this.y = y; this.rotation = rotation; this.scale = scale
    this.z = z; this.visible = visible; this.floor = floor; this.up = up
  }

  get parent(): Group | null { return this[PARENT] }
  get children(): readonly Group[] { return this[KIDS] }
  /** False after `remove()`, also of what it was in. */
  get alive(): boolean { return !this[GONE] }

  /** Put something in it, and get it back. Its numbers stay, and now count from here. */
  add<T extends Group>(thing: T): T {
    for (let p: Group | null = this; p; p = p[PARENT]) if (p === (thing as Group)) throw new Error('A thing cannot be inside itself')
    leave(thing)
    thing[PARENT] = this
    this[KIDS].push(thing)
    // Or it would be drawn on its way from where it was before.
    thing[BEFORE] = null
    if (thing[GONE]) revive(thing)
    changed(this)
    return thing
  }
  /** Take it away, with all that is in it. Bodies that physics has for them go too. */
  remove(): void {
    leave(this)
    end(this)
  }
  /** Remove everything in it. */
  clear(): void { for (const kid of [...this[KIDS]]) kid.remove() }
}

function leave(thing: Group): void {
  const parent = thing[PARENT]
  if (!parent) return
  const kids = parent[KIDS]
  kids.splice(kids.indexOf(thing), 1)
  thing[PARENT] = null
  changed(parent)
}
function end(thing: Group): void {
  thing[GONE] = true
  const ends = thing[ENDS]
  if (ends) { thing[ENDS] = null; for (const e of ends) e.remove() }
  for (const kid of thing[KIDS]) end(kid)
}
function revive(thing: Group): void { thing[GONE] = false; thing[KIDS].forEach(revive) }
function changed(thing: Group): void {
  let top = thing
  while (top[PARENT]) top = top[PARENT]
  top[FLAT] = null
}

/** Call `end.remove()` when the thing is removed. */
export function endsWith(thing: object, end: { remove(): void }): void { if (thing instanceof Group) (thing[ENDS] ??= new Set()).add(end) }
export function endsWithout(thing: object, end: { remove(): void }): void { if (thing instanceof Group) thing[ENDS]?.delete(end) }

/** Everything in it, each before what is in it. Kept until something comes or goes. */
export function everything(top: Group): readonly Group[] {
  if (top[FLAT]) return top[FLAT]
  const all: Group[] = []
  const visit = (thing: Group) => { for (const kid of thing[KIDS]) { all.push(kid); visit(kid) } }
  visit(top)
  return (top[FLAT] = all)
}

/** False when it was removed. What is no `Group` is always there. */
export const present = (thing: At | null | undefined): thing is At => thing != null && (thing as Partial<Group>).alive !== false

/** Where something is in the world, with all it is in taken into account. */
export function placeOf(thing: At): Place {
  const at = own(thing)
  if (thing instanceof Group) for (let p = thing.parent; p; p = p.parent) compose(at, p)
  return at
}
export const own = ({ x, y, rotation = 0, scale = 1, floor = 0, up = 0 }: At): Place => ({ x, y, rotation, scale, floor, up })

// -------------------------------------------------------------- simple shapes

export interface ShapeOptions extends GroupOptions {
  border?: ColorInput
  borderWidth?: number
  shader?: Shader | null
  /** A number for the shader. */
  value?: number
  /** Adds its light to what is behind it. */
  glow?: boolean
}

abstract class Shape extends Group {
  fill: ColorInput
  border: ColorInput
  borderWidth: number
  shader: Shader | null
  value: number
  glow: boolean
  constructor(fill: ColorInput, options: ShapeOptions) {
    super(options)
    const { border = 0, borderWidth = 0, shader = null, value = 0, glow = false } = options
    this.fill = fill; this.border = border; this.borderWidth = borderWidth; this.shader = shader; this.value = value; this.glow = glow
  }
}
function drawShape({ quads, view }: Painting, s: Shape, { x, y, rotation, scale }: Place, width: number, height: number, radius: number): void {
  const hx = width * scale / 2, hy = height * scale / 2, reach = hx + hy
  if (x + reach < view.left || x - reach > view.right || y + reach < view.top || y - reach > view.bottom) return
  const fill = color(s.fill)
  quads.add(s.glow ? KIND.shape | GLOW : KIND.shape, x, y, hx, hy, fill, NO_CLIP, radius * scale, color(s.border), s.borderWidth * scale, rotation, 0, fill, s.shader ? s.value : 0, undefined, s.shader)
}

/** A rectangle, around its place. `radius` makes its corners round. */
export class Rect extends Shape {
  width: number
  height: number
  radius: number
  constructor(width: number, height: number, fill: ColorInput = '#fff', options: ShapeOptions & { radius?: number } = {}) {
    super(fill, options)
    this.width = width; this.height = height; this.radius = options.radius ?? 0
  }
  [PAINT](p: Painting, at: Place): void { drawShape(p, this, at, this.width, this.height, this.radius) }
}

export class Circle extends Shape {
  radius: number
  constructor(radius: number, fill: ColorInput = '#fff', options: ShapeOptions = {}) {
    super(fill, options)
    this.radius = radius
  }
  [PAINT](p: Painting, at: Place): void { drawShape(p, this, at, this.radius * 2, this.radius * 2, this.radius) }
}

// ------------------------------------------------------------------ pictures

/** Which one it is after `time`, if all have their own length. */
function frameAt(times: readonly number[], time: number, loop: boolean): number {
  let all = 0
  for (const t of times) all += t
  let left = (loop && all > 0 ? time % all : time) + 1e-6
  for (let i = 0; i < times.length; i++) { left -= times[i]; if (left < 0) return i }
  return loop ? 0 : times.length
}

/** A clip that is played. `speed` 2 is twice as fast, and 0 stands still. */
export interface Animation { clip: Clip; time: number; speed: number }

export interface SpriteOptions extends GroupOptions {
  frame?: number
  /** Without them, it is as large as its frame. */
  width?: number
  height?: number
  /** The point of the picture that is at its place, from 0 to 1. The middle, if left out. */
  anchorX?: number
  anchorY?: number
  flip?: boolean
  tint?: ColorInput
  /** Covers the picture with a color, as strongly as its alpha says. */
  flash?: ColorInput
  /** Adds its light to what is behind it. */
  glow?: boolean
  /** Played from the start. */
  clip?: Clip
}

/** A frame of a Sheet. */
export class Sprite extends Group {
  sheet: Sheet | null
  frame: number
  width: number
  height: number
  anchorX: number
  anchorY: number
  flip: boolean
  tint: ColorInput
  flash: ColorInput
  glow: boolean
  /** What `play` started. */
  animation: Animation | null
  constructor(sheet: Sheet | null, options: SpriteOptions = {}) {
    super(options)
    const { frame = 0, width = 0, height = 0, anchorX = 0.5, anchorY = 0.5, flip = false, tint = 0xffffffff, flash = 0, glow = false, clip } = options
    this.sheet = sheet; this.frame = frame; this.width = width; this.height = height; this.anchorX = anchorX; this.anchorY = anchorY
    this.flip = flip; this.tint = tint; this.flash = flash; this.glow = glow
    this.animation = null
    if (clip) this.play(clip)
  }
  /** Play a clip. If it plays already, it goes on, unless you want it to `restart`. */
  play(clip: Clip, { speed = 1, time = 0, restart = false }: { speed?: number; time?: number; restart?: boolean } = {}): this {
    const now = this.animation
    if (now && now.clip === clip && !restart) { now.speed = speed; return this }
    this.animation = { clip, time, speed }
    this.pick()
    return this
  }
  get [MOVES](): boolean { return this.animation !== null }
  private pick(): void {
    const { clip, time } = this.animation!
    const at = clip.times ? frameAt(clip.times, time, clip.loop) : Math.floor(time * clip.fps + 1e-6)
    this.frame = clip.frames[clip.loop ? at % clip.frames.length : Math.min(at, clip.frames.length - 1)]
  }
  [STEP](dt: number): void {
    const { animation } = this
    if (!animation) return
    this.pick()
    animation.time += dt * animation.speed
  }
  [PAINT]({ quads, view }: Painting, { x, y, rotation, scale }: Place): void {
    const { sheet, flip } = this
    if (!sheet) return
    const hx = (this.width || sheet.frameWidth) * scale / 2, hy = (this.height || sheet.frameHeight) * scale / 2
    // Turn around the anchor, not the middle of the image.
    const ax = (1 - 2 * (flip ? 1 - this.anchorX : this.anchorX)) * hx, ay = (1 - 2 * this.anchorY) * hy
    const c = Math.cos(rotation), s = Math.sin(rotation)
    x += ax * c - ay * s
    y += ax * s + ay * c
    const reach = hx + hy
    if (x + reach < view.left || x - reach > view.right || y + reach < view.top || y - reach > view.bottom) return
    const [u0, v0, u1, v1] = sheet.rect(this.frame)
    quads.add(this.glow ? KIND.sprite | GLOW : KIND.sprite, x, y, hx, hy, color(this.tint), NO_CLIP, 0, 0, 0, rotation, 0, color(this.flash), sheet.smooth ? 1 : 0,
      flip ? [u1, v0, u0, v1] : [u0, v0, u1, v1], null, sheet)
  }
}

export interface LabelOptions extends GroupOptions {
  font?: Font | string | null
  size?: number
  weight?: number
  color?: ColorInput
  shadow?: ColorInput
  opacity?: number
}

/** Text in the world, around its place. For short things such as names and damage: it is not in the mirror. */
export class Label extends Group {
  text: string
  font: Font | string | null
  size: number
  weight: number
  color: ColorInput
  shadow: ColorInput
  opacity: number
  constructor(text = '', options: LabelOptions = {}) {
    super(options)
    const { font = null, size = 16, weight = 700, color = 0xffffffff, shadow = 0, opacity = 1 } = options
    this.text = text; this.font = font; this.size = size; this.weight = weight; this.color = color; this.shadow = shadow; this.opacity = opacity
  }
  [PAINT](p: Painting, { x, y }: Place): void {
    if (!p.atlas || !this.text) return
    const words = { text: this.text, font: this.font, size: this.size, weight: this.weight, color: color(this.color), shadow: color(this.shadow), opacity: this.opacity }
    p.fits = drawWords(p.quads, p.atlas, p.grid, words, x, y) && p.fits
  }
}
