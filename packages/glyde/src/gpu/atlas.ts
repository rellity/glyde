import { channels, rgb, type Color } from '../core/color'
import { cssFont, type FontSpec } from '../ui/text'

/** Draws words into a square picture. */
export interface Ink {
  /** Start with an empty picture of this size. */
  clear(size: number): void
  /** How far the ink of a word reaches from its starting point. */
  reach(text: string, font: FontSpec, dpr: number): { left: number; up: number; right: number; down: number }
  /** Draw the word that was measured last. Emoji keep their own colors. */
  draw(text: string, x: number, y: number, ink: Color): void
  /** Some rows, premultiplied. */
  read(top: number, rows: number): Uint8ClampedArray<ArrayBuffer>
}

export interface Glyphs { u: number; v: number; width: number; height: number; originX: number; originY: number; image: boolean }

const GAP = 2
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u

const WHITE = rgb(255, 255, 255), BLACK = rgb(0, 0, 0)

/** Words drawn once, then reused as textures. */
export class Atlas {
  size = 2048
  dirtyTop = 0
  dirtyBottom = 0
  /** Text on a canvas found no room. The game then starts it over. */
  full = false
  private cache = new Map<string, Glyphs>()
  private shelf = { x: 0, y: 0, height: 0 }

  constructor(private ink: Ink) { ink.clear(this.size) }

  /** Null means it is full: `reset()` and draw everything again. */
  get(text: string, font: FontSpec, dpr: number, look: Color): Glyphs | null {
    const image = EMOJI.test(text), [r, g, b] = channels(look)
    // The shader gives most words their color. Browsers adjust their weight for light and dark ink, so each gets its own copy.
    // Next to an emoji the letters have to have it from the start.
    const color = image ? rgb(r, g, b) : r * 0.3 + g * 0.6 + b * 0.1 < 128 ? BLACK : WHITE
    const key = `${cssFont(font, dpr)}|${font.spacing}|${color}|${text}`
    const hit = this.cache.get(key)
    if (hit) return hit
    const { ink, size } = this
    const m = ink.reach(text, font, dpr)
    const originX = Math.ceil(m.left) + 1
    const originY = Math.ceil(m.up) + 1
    const width = Math.max(1, originX + Math.ceil(m.right) + 1)
    const height = Math.max(1, originY + Math.ceil(m.down) + 1)
    if (this.shelf.x + width > size) this.shelf = { x: 0, y: this.shelf.y + this.shelf.height + GAP, height: 0 }
    const { shelf } = this
    if (width > size || shelf.y + height > size) return null
    ink.draw(text, shelf.x + originX, shelf.y + originY, color)
    const glyphs: Glyphs = { u: shelf.x, v: shelf.y, width, height, originX, originY, image }
    if (this.dirtyBottom <= this.dirtyTop) this.dirtyTop = this.dirtyBottom = glyphs.v
    this.dirtyTop = Math.min(this.dirtyTop, glyphs.v)
    this.dirtyBottom = Math.max(this.dirtyBottom, glyphs.v + height)
    shelf.x += width + GAP
    shelf.height = Math.max(shelf.height, height)
    this.cache.set(key, glyphs)
    return glyphs
  }

  /** Forget everything, optionally with more room. */
  reset(size = this.size): void {
    this.cache.clear()
    this.full = false
    this.shelf = { x: 0, y: 0, height: 0 }
    this.dirtyTop = this.dirtyBottom = 0
    this.size = size
    this.ink.clear(size)
  }

  /** Changed rows, premultiplied, or null. */
  takeDirty(): { top: number; rows: number; pixels: Uint8ClampedArray<ArrayBuffer> } | null {
    const top = this.dirtyTop
    const rows = this.dirtyBottom - top
    if (rows <= 0) return null
    this.dirtyTop = this.dirtyBottom = 0
    return { top, rows, pixels: this.ink.read(top, rows) }
  }
}
