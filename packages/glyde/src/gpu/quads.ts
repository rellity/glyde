import type { Color } from '../core/color'
import type { View } from '../platform'
import type { Atlas } from './atlas'
import type { Shader } from './shader'
import type { Sheet } from './sheet'

/** Values per quad. The layout matches the vertex buffer in renderer.ts. */
export const STRIDE = 21
export const KIND = { shape: 0, mask: 1, shadow: 2, image: 3, sprite: 4, /** From x, y to the point in place of the half size. */ line: 5, /** A sprite with a color for each corner of its tile. */ lit: 6, /** A part of a polygon: four corners, the last two in place of the uv. */ piece: 7 } as const
/** Added to a kind: light on top of what is there, instead of covering it. */
export const GLOW = 8

export type Rect = readonly [left: number, top: number, right: number, bottom: number]
export const NO_CLIP: Rect = [-1e9, -1e9, 1e9, 1e9]
export const NO_UV: Rect = [0, 0, 0, 0]

/** Which program draws them. Polygons and bent pictures have their own, because in a common one they would make everything else slower. */
export const PROGRAM = { quads: 0, pieces: 1, mesh: 2 } as const
/** How something meets what is below it. Light, which adds to it, is a part of each quad: see GLOW. */
export const BLENDS = ['normal', 'multiply', 'screen', 'erase'] as const
export type Mixing = (typeof BLENDS)[number]

export interface Batch { shader: Shader | null; sheet: Sheet | null; program: number; blend: Mixing; /** Which of the masks, or -1. */ mask: number; start: number; count: number }

/** Shapes that say where other quads can be seen. `inside` is the mask that they are themselves seen through, or -1. */
export interface Mask { quads: Quads; inside: number }
/** Text for a list that has no atlas yet, with the number of the quad that comes after it. */
export interface Word { before: number; blend: Mixing; mask: number; write(quads: Quads, atlas: Atlas): boolean }

/** A list of quads to draw, in order. Consecutive quads with the same shader and image share a draw call. */
export class Quads {
  count = 0
  batches: Batch[] = []
  floats = new Float32Array(STRIDE * 256)
  private words = new Uint32Array(this.floats.buffer)
  /** For the quads that follow. */
  blend: Mixing = 'normal'
  mask = -1
  masks: Mask[] = []
  /** Text that is still missing. */
  missing: Word[] = []

  clear(): void {
    this.count = 0
    this.batches.length = 0
    this.blend = 'normal'
    this.mask = -1
    if (this.masks.length) this.masks = []
    if (this.missing.length) this.missing = []
  }

  add(
    kind: number, x: number, y: number, halfWidth: number, halfHeight: number, fill: Color, clip: Rect = NO_CLIP,
    radius = 0, border: Color = 0, borderWidth = 0, rotation = 0, blur = 0, fillTo: Color = fill, angle = 0,
    uv: Rect = NO_UV, shader: Shader | null = null, sheet: Sheet | null = null,
  ): void {
    const at = this.room()
    const f = this.floats
    const w = this.words
    f[at] = x; f[at + 1] = y; f[at + 2] = halfWidth; f[at + 3] = halfHeight
    f[at + 4] = radius; f[at + 5] = borderWidth; f[at + 6] = rotation; f[at + 7] = blur
    f[at + 8] = uv[0]; f[at + 9] = uv[1]; f[at + 10] = uv[2]; f[at + 11] = uv[3]
    f[at + 12] = clip[0]; f[at + 13] = clip[1]; f[at + 14] = clip[2]; f[at + 15] = clip[3]
    w[at + 16] = fill; w[at + 17] = fillTo; w[at + 18] = border
    f[at + 19] = angle; f[at + 20] = kind
    this.join(shader, sheet, (kind & 7) === KIND.piece ? PROGRAM.pieces : PROGRAM.quads)
  }
  /**
   * A triangle of a picture: corners, places in the picture, and a color for each corner. `sides` has a bit for each side that is an edge and not
   * a seam: a to b, b to c, c to a.
   */
  bend(
    ax: number, ay: number, bx: number, by: number, cx: number, cy: number, au: number, av: number, bu: number, bv: number, cu: number, cv: number,
    a: Color, b: Color, c: Color, sides: number, glow: boolean, sheet: Sheet | null, frame: Rect,
  ): void {
    if ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) < 0) {
      this.bend(ax, ay, cx, cy, bx, by, au, av, cu, cv, bu, bv, a, c, b, (sides & 1) * 4 + (sides & 2) + (sides & 4) / 4, glow, sheet, frame)
      return
    }
    const at = this.room(), f = this.floats, w = this.words
    f[at] = ax; f[at + 1] = ay; f[at + 2] = bx; f[at + 3] = by
    f[at + 4] = cx; f[at + 5] = cy; f[at + 6] = cu; f[at + 7] = cv
    f[at + 8] = au; f[at + 9] = av; f[at + 10] = bu; f[at + 11] = bv
    f[at + 12] = frame[0]; f[at + 13] = frame[1]; f[at + 14] = frame[2]; f[at + 15] = frame[3]
    w[at + 16] = a; w[at + 17] = b; w[at + 18] = c
    f[at + 19] = sides + (sheet ? 16 + (sheet.smooth ? 8 : 0) : 0); f[at + 20] = glow ? GLOW : 0
    this.join(null, sheet, PROGRAM.mesh)
  }
  /** One that another list has. */
  take(from: Quads, i: number, shader: Shader | null, sheet: Sheet | null, program: number = (from.floats[i * STRIDE + 20] & 7) === KIND.piece ? PROGRAM.pieces : PROGRAM.quads): void {
    const at = this.room(), o = i * STRIDE
    const f = this.floats, g = from.floats
    // Not as numbers: some of them are colors, and as numbers they could change.
    for (let k = 0; k < STRIDE; k++) if (k < 16 || k > 18) f[at + k] = g[o + k]
    this.words[at + 16] = from.words[o + 16]; this.words[at + 17] = from.words[o + 17]; this.words[at + 18] = from.words[o + 18]
    this.join(shader, sheet, program)
  }
  /** Change the three colors of a quad. */
  recolor(i: number, change: (color: Color) => Color): void { for (let k = 16; k < 19; k++) this.words[i * STRIDE + k] = change(this.words[i * STRIDE + k]) }
  /** The place for one more. */
  private room(): number {
    const at = this.count * STRIDE
    if (at + STRIDE > this.floats.length) {
      const bigger = new Float32Array(this.floats.length * 2)
      const words = new Uint32Array(bigger.buffer)
      words.set(this.words)
      this.floats = bigger
      this.words = words
    }
    return at
  }
  private join(shader: Shader | null, sheet: Sheet | null, program: number): void {
    const { blend, mask } = this, last = this.batches[this.batches.length - 1]
    // Quads without an image can join any batch that has one.
    if (last && last.shader === shader && last.program === program && last.blend === blend && last.mask === mask && (sheet === null || last.sheet === null || last.sheet === sheet)) {
      last.sheet ??= sheet
      last.count++
    } else this.batches.push({ shader, sheet, program, blend, mask, start: this.count, count: 1 })
    this.count++
  }
}

/** The same list with the text that was missing, or null if there is no room for it in the atlas. */
export function settled(quads: Quads, atlas: Atlas): Quads | null {
  const masks: Mask[] = []
  for (const m of quads.masks) {
    const own = settled(m.quads, atlas)
    if (!own) return null
    masks.push({ ...m, quads: own })
  }
  if (!quads.missing.length) { quads.masks = masks; return quads }
  const out = new Quads(), words = [...quads.missing]
  out.masks = masks
  const write = (before: number): boolean => {
    while (words.length && words[0].before <= before) {
      const w = words.shift()!
      out.blend = w.blend; out.mask = w.mask
      if (!w.write(out, atlas)) return false
    }
    return true
  }
  for (const b of quads.batches) {
    for (let i = b.start; i < b.start + b.count; i++) {
      if (!write(i)) return null
      out.blend = b.blend; out.mask = b.mask
      out.take(quads, i, b.shader, b.sheet, b.program)
    }
  }
  return write(Infinity) ? out : null
}

const covering = new Quads()
/** One quad over the whole picture, for a filter, or with a sheet. */
export function cover(width: number, height: number, shader: Shader | null, sheet: Sheet | null = null): { quads: Quads; view: View } {
  covering.clear()
  covering.add(KIND.shape, width / 2, height / 2, width / 2, height / 2, 0xffffffff, NO_CLIP, 0, 0, 0, 0, 0, 0xffffffff, 0, NO_UV, shader, sheet)
  return { quads: covering, view: { scale: 1, x: 0, y: 0 } }
}
