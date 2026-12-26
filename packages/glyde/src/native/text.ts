// Text through SDL_ttf. Words are drawn four times too large and shrunk, so that they are smooth and exactly as wide as measured.

import type { Ink } from '../gpu/atlas'
import type { FontSpec, Measurer } from '../ui/text'
import { read, toArrayBuffer, type Pointer } from './ffi'
import { findFont, otherFonts, type FontFile } from './fonts'
import { lastError, sdl, ttf } from './sdl'
import { fontInfo } from './ttf'

const NO_HINTING = 3, BOLD = 1

const first = (css: string) => css.split(',')[0].trim().replace(/^["']|["']$/g, '')
const encoder = new TextEncoder()
const cstring = (text: string) => encoder.encode(`${text}\0`)

/** Fonts from files of the game, by the names that the engine gives them. SDL reads from them as long as the game runs. */
const own = new Map<string, Uint8Array>()
export function addFont(name: string, bytes: Uint8Array): void {
  fontInfo(bytes)
  own.set(name, bytes)
  open({ bytes }, 16)
}

function open(from: Partial<FontFile> & { bytes?: Uint8Array }, size: number): Pointer {
  const api = sdl(), how = api.SDL_CreateProperties()
  if (from.bytes) {
    api.SDL_SetPointerProperty(how, cstring('SDL_ttf.font.create.iostream'), api.SDL_IOFromConstMem(from.bytes, from.bytes.length))
    api.SDL_SetBooleanProperty(how, cstring('SDL_ttf.font.create.iostream.autoclose'), true)
  } else {
    api.SDL_SetStringProperty(how, cstring('SDL_ttf.font.create.filename'), cstring(from.path!))
    api.SDL_SetNumberProperty(how, cstring('SDL_ttf.font.create.face'), from.face ?? 0)
  }
  api.SDL_SetFloatProperty(how, cstring('SDL_ttf.font.create.size'), size)
  const font: Pointer | null = ttf().TTF_OpenFontWithProperties(how)
  api.SDL_DestroyProperties(how)
  if (!font) throw new Error(`The font ${from.path ?? 'of the game'} cannot be read: ${lastError()}`)
  ttf().TTF_SetFontHinting(font, NO_HINTING)
  return font
}

const fonts = new Map<string, { font: Pointer; seen: Set<number>; helped: boolean }>()
/** `size` is the size of the letter M, in pixels. The text says which letters it has to have. */
function fontFor(f: FontSpec, size: number, text = ''): Pointer {
  const bytes = own.get(first(f.family)), key = `${f.family}|${bytes ? 0 : f.weight}|${size}`
  let known = fonts.get(key)
  if (!known) {
    const file = bytes ? null : findFont(f.family, f.weight), font = open(file ?? { bytes }, size)
    // There is no bold one: SDL makes it thicker.
    if (file && f.weight >= 600 && file.weight < 600) ttf().TTF_SetFontStyle(font, BOLD)
    fonts.set(key, (known = { font, seen: new Set(), helped: false }))
  }
  if (!known.helped) for (const letter of text) {
    const code = letter.codePointAt(0)!
    if (code < 0x7f || known.seen.has(code)) continue
    known.seen.add(code)
    if (ttf().TTF_FontHasGlyph(known.font, code) || /\p{Default_Ignorable_Code_Point}/u.test(letter)) continue
    // Other fonts for what this one does not have, all at once, but only when they are needed.
    known.helped = true
    for (const other of otherFonts(f.weight)) ttf().TTF_AddFallbackFont(known.font, open(other, size))
    break
  }
  return known.font
}

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/
const size = new Int32Array(2)
/** In whole pixels. Ink that sticks out would count as well, but not between two spaces. */
function advance(font: Pointer, text: string): number {
  const of = (t: string) => { const b = encoder.encode(t); ttf().TTF_GetStringSize(font, b, b.length, size, size.subarray(1)); return size[0] }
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
      if (!line) { const f = fontFor(font, TALL); lines.set(key, (line = [ttf().TTF_GetFontAscent(f), -ttf().TTF_GetFontDescent(f)])) }
      const up = Math.round(line[0] * font.size / TALL), down = Math.round(line[1] * font.size / TALL)
      return Math.floor((font.line - up - down) / 2) + up
    },
  }
}

const SHRINK = 4
const box = new Int32Array(5)
export class FontInk implements Ink {
  private size = 0
  private pixels = new Uint8ClampedArray(0)
  private word = { left: 0, up: 0, width: 0, height: 0 }
  private font: Pointer = null!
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
    const up = Math.ceil(ttf().TTF_GetFontAscent(this.font) / SHRINK) + 1
    const down = Math.ceil(-ttf().TTF_GetFontDescent(this.font) / SHRINK) + 1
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
    const { left, up, width, height } = this.word, api = ttf(), bytes = encoder.encode(text)
    const surface: Pointer | null = api.TTF_RenderText_Blended(this.font, bytes, bytes.length, dark ? 0xff000000 : 0xffffffff)
    if (!surface) return // only spaces
    const w = read.i32(surface, 8), h = read.i32(surface, 12), pitch = read.i32(surface, 16)
    const from = new Uint8Array(toArrayBuffer(read.ptr(surface, 24) as Pointer, 0, pitch * h))
    // SDL moves the picture if ink sticks out to the left or above.
    const letters = [...text]
    let high = 0
    for (const l of letters) if (api.TTF_GetGlyphMetrics(this.font, l.codePointAt(0)!, null, null, null, box, null)) high = Math.max(high, box[0])
    const start = (RTL.test(text) ? letters.at(-1) : letters[0])!.codePointAt(0)!
    const out = api.TTF_GetGlyphMetrics(this.font, start, box, null, null, null, null) ? Math.max(0, -box[0]) : 0
    const atX = left * SHRINK + Math.round(offset) - out, atY = up * SHRINK - api.TTF_GetFontAscent(this.font) - Math.max(0, high - api.TTF_GetFontAscent(this.font))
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
    sdl().SDL_DestroySurface(surface)
  }

  read(top: number, rows: number): Uint8ClampedArray<ArrayBuffer> {
    return this.pixels.subarray(top * this.size * 4, (top + rows) * this.size * 4)
  }
}
