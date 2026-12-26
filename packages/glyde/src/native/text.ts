// Text through SDL_ttf. Words are drawn four times too large and shrunk, so that they are smooth and exactly as wide as measured.

import type { Ink } from '../gpu/atlas'
import type { FontSpec, Measurer } from '../ui/text'
import { findFont, otherFonts } from './fonts'
import { system, type Font } from './system'
import { fontInfo } from './ttf'

const first = (css: string) => css.split(',')[0].trim().replace(/^["']|["']$/g, '')
/** Fonts from files of the game, by the names that the engine gives them. */
const own = new Map<string, Uint8Array>()
export function addFont(name: string, bytes: Uint8Array): void {
  fontInfo(bytes)
  own.set(name, bytes)
  system().openFont(bytes, 0, 16)
}

const fonts = new Map<string, { font: Font; seen: Set<number>; helped: boolean }>()
/** `size` is the size of the letter M, in pixels. The text says which letters it has to have. */
function fontFor(f: FontSpec, size: number, text = ''): Font {
  const bytes = own.get(first(f.family)), key = `${f.family}|${bytes ? 0 : f.weight}|${size}`
  let known = fonts.get(key)
  if (!known) {
    const file = bytes ? null : findFont(f.family, f.weight), font = system().openFont(bytes ?? file!.path, file?.face ?? 0, size)
    // There is no bold one: SDL makes it thicker.
    if (file && f.weight >= 600 && file.weight < 600) system().makeBold(font)
    fonts.set(key, (known = { font, seen: new Set(), helped: false }))
  }
  if (!known.helped) for (const letter of text) {
    const code = letter.codePointAt(0)!
    if (code < 0x7f || known.seen.has(code)) continue
    known.seen.add(code)
    if (system().hasLetter(known.font, code) || /\p{Default_Ignorable_Code_Point}/u.test(letter)) continue
    // Other fonts for what this one does not have, all at once, but only when they are needed.
    known.helped = true
    for (const other of otherFonts(f.weight)) system().helpWith(known.font, system().openFont(other.path, other.face, size))
    break
  }
  return known.font
}

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/
/** In whole pixels. Ink that sticks out would count as well, but not between two spaces. */
function advance(font: Font, text: string): number {
  const of = (t: string) => system().textWidth(font, t)
  // SDL loses a space before a word that runs from right to left.
  return RTL.test(text) ? of(text) : of(` ${text} `) - of('  ')
}

/** Large, so that rounding to whole pixels does not matter. */
const RULER = 1000
/** For the height of lines, where half a pixel decides. */
const TALL = 16_000
export function fontMeasurer(): Measurer {
  const widths = new Map<string, number>(), lines = new Map<string, [up: number, down: number]>()
  return {
    width(text, font) {
      if (!text) return 0
      const key = `${font.family}|${font.weight}|${text}`
      let w = widths.get(key)
      if (w === undefined) {
        if (widths.size > 20_000) widths.clear()
        widths.set(key, (w = advance(fontFor(font, RULER, text), text) / RULER))
      }
      return w * font.size + font.spacing * text.length
    },
    baseline(font) {
      const key = `${font.family}|${font.weight}`
      let line = lines.get(key)
      if (!line) lines.set(key, (line = system().fontHeight(fontFor(font, TALL))))
      const up = Math.round(line[0] * font.size / TALL), down = Math.round(line[1] * font.size / TALL)
      return Math.floor((font.line - up - down) / 2) + up
    },
  }
}

const SHRINK = 4
export class FontInk implements Ink {
  private size = 0
  private pixels = new Uint8ClampedArray(0)
  private word = { left: 0, up: 0, width: 0, height: 0 }
  private font: Font = null!
  private spacing = 0

  clear(size: number): void {
    this.size = size
    this.pixels = new Uint8ClampedArray(size * size * 4)
  }

  reach(text: string, font: FontSpec, dpr: number) {
    const size = Math.round(font.size * dpr * SHRINK)
    this.font = fontFor(font, size, text)
    this.spacing = font.spacing * dpr * SHRINK
    // Letters may lean a little out of their box.
    const lean = Math.ceil(size / SHRINK * 0.12) + 1
    const [above, below] = system().fontHeight(this.font), up = Math.ceil(above / SHRINK) + 1, down = Math.ceil(below / SHRINK) + 1
    const right = Math.ceil((advance(this.font, text) + this.spacing * text.length) / SHRINK) + lean
    this.word = { left: lean, up, width: lean + right, height: up + down }
    return { left: lean, up, right, down }
  }

  draw(text: string, x: number, y: number, dark: boolean): void {
    const { left, up, width, height } = this.word, sums = new Float32Array(width * height * 4)
    if (!this.spacing) this.add(sums, text, 0, dark)
    else {
      // One after the other, each where it would be without the space, and then further.
      let before = ''
      for (const letter of text) {
        this.add(sums, letter, (before ? advance(this.font, before) : 0) + this.spacing * before.length, dark)
        before += letter
      }
    }
    for (let row = 0; row < height; row++) {
      const from = row * width * 4
      this.pixels.set(sums.subarray(from, from + width * 4), ((y - up + row) * this.size + x - left) * 4)
    }
  }

  /** Adds a piece of text to small pixels, premultiplied. Emoji have colors of their own. */
  private add(sums: Float32Array, text: string, offset: number, dark: boolean): void {
    const { left, up, width, height } = this.word, picture = system().drawText(this.font, text, dark)
    if (!picture) return // only spaces
    const { width: w, height: h, pixels: from } = picture, pitch = w * 4, [above] = system().fontHeight(this.font)
    // SDL moves the picture if ink sticks out to the left or above.
    const letters = [...text]
    let high = 0
    for (const l of letters) high = Math.max(high, system().letterReach(this.font, l.codePointAt(0)!)?.[1] ?? 0)
    const start = (RTL.test(text) ? letters.at(-1) : letters[0])!.codePointAt(0)!
    const out = Math.max(0, -(system().letterReach(this.font, start)?.[0] ?? 0))
    const atX = left * SHRINK + Math.round(offset) - out, atY = up * SHRINK - Math.max(above, high)
    const share = 1 / (SHRINK * SHRINK)
    for (let row = Math.max(0, -atY); row < h; row++) {
      const y = (atY + row) >> 2
      if (y >= height) break
      for (let col = Math.max(0, -atX), at = row * pitch + col * 4; col < w; col++, at += 4) {
        const a = from[at + 3]
        if (!a) continue
        const x = (atX + col) >> 2
        if (x >= width) break
        const to = (y * width + x) * 4, k = a / 255 * share
        sums[to] += from[at + 2] * k; sums[to + 1] += from[at + 1] * k; sums[to + 2] += from[at] * k; sums[to + 3] += a * share
      }
    }
  }

  read(top: number, rows: number): Uint8ClampedArray<ArrayBuffer> {
    return this.pixels.subarray(top * this.size * 4, (top + rows) * this.size * 4)
  }
}
