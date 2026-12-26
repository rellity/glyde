// Drawing by hand, for what is easier to draw again in every frame than to keep
// as things: a score, a rope of light, a map.

import { color, type ColorInput } from './core/color'
import type { Font } from './font'
import type { Atlas } from './gpu/atlas'
import { GLOW, KIND, NO_CLIP, NO_UV, Quads, type Mixing } from './gpu/quads'
import type { Shader } from './gpu/shader'
import type { Sheet } from './gpu/sheet'
import { drawWords, type Grid } from './label'
import { curved, stroke } from './line'
import { drawShape, type MeshShape } from './mesh'
import { fillPolygon } from './polygon'
import { compose, Group, PAINT, place, type At, type GroupOptions, type Painting, type Place } from './thing'

/** Draws with a function, between the others by its `z`. 0, 0 is at its place. A class of yours can also extend it and have a `draw`. */
export class Drawing extends Group {
  constructor(draw?: ((g: Pen) => void) | null, options: GroupOptions = {}) {
    super(options)
    if (draw) this.draw = draw
  }
  draw(g: Pen): void { void g }
  [PAINT]({ pen }: Painting, at: Place): void { this.draw(pen.from(at)) }
}

export type BlendMode = 'normal' | 'add' | Exclude<Mixing, 'normal'>
export interface PenFill {
  border?: ColorInput
  borderWidth?: number
  /** Turns into this color, from top to bottom. */
  to?: ColorInput
  shader?: Shader
  /** A number for the shader. */
  value?: number
}
/** For shapes made of points. */
export interface PenShape {
  /** Turns into this color, from top to bottom. */
  to?: ColorInput
  /** Around the shape, on its outside. */
  border?: ColorInput
  borderWidth?: number
}
export interface PenLine {
  width?: number
  closed?: boolean
  /** Turns into this color, from its start to its end. */
  to?: ColorInput
  /** Goes through the points in curves, without corners. */
  round?: boolean
  /** On both sides of the line. */
  border?: ColorInput
  borderWidth?: number
}
export interface PenImage {
  frame?: number
  /** Without them, it is as large as its frame. */
  width?: number
  height?: number
  rotation?: number
  scale?: number
  flip?: boolean
  tint?: ColorInput
}
export interface PenText { size?: number; color?: ColorInput; font?: Font | string; weight?: number; shadow?: ColorInput }
export interface PenPlace { x?: number; y?: number; rotation?: number; scale?: number }

/** What a pen draws on. */
export interface Paper {
  quads: Quads
  /** Without one, text waits until there is one. */
  atlas: Atlas | null
  grid: Grid
  /** Where things are drawn. */
  placeOf?: (thing: At) => Place
}

/** Draws at once, each thing over the last one. x and y are always the middle. */
export class Pen {
  private now: Place = place()
  private light = 0
  private masking = false
  /** False when text did not fit in the atlas. */
  fits = true
  constructor(private paper: Paper) {}

  /** For the engine: start on new paper. */
  begin(paper: Paper): this {
    this.paper = paper
    this.fits = true
    this.light = 0
    return this.from(null)
  }
  /** For the engine: count from here. */
  from(at: Place | null): this {
    this.now = at ? { ...at } : place()
    return this
  }

  /** From here to where it is drawn. */
  private put(x: number, y: number): [number, number] {
    const { now } = this
    if (!now.rotation) return [now.x + x * now.scale, now.y + y * now.scale]
    const c = Math.cos(now.rotation) * now.scale, s = Math.sin(now.rotation) * now.scale
    return [now.x + x * c - y * s, now.y + x * s + y * c]
  }

  circle(x: number, y: number, radius: number, fill: ColorInput, options: PenFill = {}): void {
    this.rect(x, y, radius * 2, radius * 2, fill, { ...options, radius })
  }
  rect(x: number, y: number, width: number, height: number, fill: ColorInput, { radius = 0, rotation = 0, border, borderWidth = 0, to, shader, value = 0 }: PenFill & { radius?: number; rotation?: number } = {}): void {
    const [px, py] = this.put(x, y), { scale } = this.now
    this.paper.quads.add(KIND.shape | this.light, px, py, width * scale / 2, height * scale / 2, color(fill), NO_CLIP, radius * scale,
      border === undefined ? 0 : color(border), borderWidth * scale, this.now.rotation + rotation, 0, color(to ?? fill), shader ? value : to === undefined ? 0 : Math.PI / 2, NO_UV, shader ?? null)
  }
  /** Through `points`, which are x, y, x, y and so on. */
  line(points: readonly number[], fill: ColorInput, { width = 2, closed = false, to, round = false, border, borderWidth = 1 }: PenLine = {}): void {
    const path = round ? curved(points, closed) : points
    if (border !== undefined) this.draw(path, border, width + borderWidth * 2, closed)
    this.draw(path, fill, width, closed, to)
  }
  private draw(points: readonly number[], fill: ColorInput, width: number, closed: boolean, to?: ColorInput): void {
    const half = width * this.now.scale / 2, last = Math.max(1, points.length / 2 - 1)
    const from = color(fill), knots = []
    for (let i = 0; i + 1 < points.length; i += 2) {
      const [x, y] = this.put(points[i], points[i + 1])
      knots.push({ x, y, half, color: to === undefined ? from : blendOf(from, color(to), i / 2 / last) })
    }
    stroke(this.paper.quads, knots, closed, this.light > 0)
  }
  /** Filled, around `points`, with a corner at each. It can have dents, but must not cross itself. */
  polygon(points: readonly number[], fill: ColorInput, { to, border, borderWidth = 1 }: PenShape = {}): void {
    // Half of the line is under the shape, so no gap shows between them.
    if (border !== undefined) this.draw(points, border, borderWidth * 2, true)
    fillPolygon(this.paper.quads, points, 0, color(fill), color(to ?? fill), this.light > 0, this.now, null)
  }
  /** Like `polygon`, but round: it goes through all the points in curves. For whatever is not made of straight lines, such as a leaf or a face. */
  curve(points: readonly number[], fill: ColorInput, options: PenShape = {}): void { this.polygon(curved(points, true), fill, options) }
  /** A circle that is wider than high, or the other way round. */
  oval(x: number, y: number, width: number, height: number, fill: ColorInput, { rotation = 0, ...options }: PenShape & { rotation?: number } = {}): void {
    const corners = Math.max(12, Math.min(64, Math.ceil(Math.sqrt(Math.max(width, height) * this.now.scale) * 3))), points: number[] = []
    const c = Math.cos(rotation), s = Math.sin(rotation)
    for (let i = 0; i < corners; i++) {
      const px = Math.cos(i / corners * Math.PI * 2) * width / 2, py = Math.sin(i / corners * Math.PI * 2) * height / 2
      points.push(x + px * c - py * s, y + px * s + py * c)
    }
    this.polygon(points, fill, options)
  }
  /** A frame of a sheet, or a Canvas. */
  image(sheet: Sheet, x: number, y: number, { frame = 0, width = 0, height = 0, rotation = 0, scale = 1, flip = false, tint = 0xffffffff }: PenImage = {}): void {
    if (!sheet.width) return
    const [px, py] = this.put(x, y), by = this.now.scale * scale / 2
    const [u0, v0, u1, v1] = sheet.rect(frame)
    this.paper.quads.add(KIND.sprite | this.light, px, py, (width || sheet.frameWidth) * by, (height || sheet.frameHeight) * by, color(tint), NO_CLIP, 0, 0, 0,
      this.now.rotation + rotation, 0, 0, sheet.smooth ? 1 : 0, flip ? [u1, v0, u0, v1] : [u0, v0, u1, v1], null, sheet)
  }
  /** A bent picture, see `Mesh`. Without a sheet, only its colors. */
  mesh(shape: MeshShape, sheet: Sheet | null = null, { frame = 0, tint = 0xffffffff }: { frame?: number; tint?: ColorInput } = {}): void {
    drawShape(this.paper.quads, shape, sheet, frame, color(tint), this.light > 0, this.now)
  }
  /** One line of text, around its middle. */
  text(text: string | number, x: number, y: number, { size = 16, color: ink = 0xffffffff, font, weight = 700, shadow }: PenText = {}): void {
    const { quads, atlas, grid } = this.paper, { rotation, scale } = this.now
    const [px, py] = this.put(x, y)
    const words = { text: String(text), font: font ?? null, size: size * scale, weight, color: color(ink), shadow: shadow === undefined ? 0 : color(shadow), opacity: 1 }
    if (!words.text) return
    if (atlas) this.fits = drawWords(quads, atlas, grid, words, px, py, rotation) && this.fits
    else quads.missing.push({ before: quads.count, blend: quads.blend, mask: quads.mask, write: (to, a) => drawWords(to, a, grid, words, px, py, rotation) })
  }

  /** Everything in `draw` counts from this place, and turns and grows with it. */
  at({ x = 0, y = 0, rotation = 0, scale = 1 }: PenPlace, draw: (g: this) => void): void {
    const before = this.now, now = { ...place(), x, y, rotation, scale }
    compose(now, before)
    this.now = now
    try { draw(this) } finally { this.now = before }
  }
  /** How everything in `draw` meets what is below it. `erase` takes away what is on a Canvas, and elsewhere leaves black. */
  blend(mode: BlendMode, draw: (g: this) => void): void {
    const { quads } = this.paper, { light } = this, before = quads.blend
    this.light = mode === 'add' ? GLOW : 0
    quads.blend = mode === 'add' ? 'normal' : mode
    try { draw(this) } finally { this.light = light; quads.blend = before }
  }
  /**
   * What `draw` draws can only be seen where `shape` has drawn, as much as that covers. With `outside`, only where it has not.
   * One can be inside of another. Each one costs a picture as large as the screen, so a few are fine, and one for every enemy is not.
   */
  mask(shape: (g: this) => void, draw: (g: this) => void, { outside = false }: { outside?: boolean } = {}): void {
    if (this.masking) throw new Error('The shape of a mask cannot have a mask of its own')
    const { paper, light } = this, { quads } = paper, inside = quads.mask, before = quads.blend
    const own = new Quads()
    if (outside) {
      own.add(KIND.shape, 0, 0, 1e6, 1e6, 0xffffffff)
      own.blend = 'erase'
    }
    this.masking = true
    this.light = 0
    this.paper = { ...paper, quads: own }
    try { shape(this) } finally { this.paper = paper; this.masking = false; this.light = light }
    own.mask = -1
    quads.mask = quads.masks.push({ quads: own, inside }) - 1
    try { draw(this) } finally { quads.mask = inside; quads.blend = before }
  }
  /** Where a thing is in this picture. Its own numbers are a little ahead, because drawing happens between two steps. */
  place(thing: At): Readonly<Place> {
    if (!this.paper.placeOf) throw new Error('A Canvas does not know where things are drawn. Use placeOf(thing).')
    return this.paper.placeOf(thing)
  }
}

function blendOf(a: number, b: number, t: number): number {
  let out = 0
  for (let s = 0; s < 32; s += 8) out |= Math.round(((a >>> s) & 255) + (((b >>> s) & 255) - ((a >>> s) & 255)) * t) << s
  return out >>> 0
}
