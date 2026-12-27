// Text through SDL_ttf. Words are drawn four times too large and shrunk, so that they are smooth and exactly as wide as measured.

import type { Color } from '../core/color'
import type { Ink } from '../gpu/atlas'
import type { FontSpec, Measurer } from '../ui/text'
import { findFont, otherFonts, type FontFile } from './fonts'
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

/** A font at a size, with others for the letters that it does not have. */
interface Known { font: Font; size: number; weight: number; helpers: Map<string, Font>; /** Which font has which letter. */ who: Map<number, Font> }
const fonts = new Map<string, Known>()
/** `size` is the size of the letter M, in pixels. */
function fontFor(f: FontSpec, size: number): Known {
  const bytes = own.get(first(f.family)), key = `${f.family}|${bytes ? 0 : f.weight}|${size}`
  let known = fonts.get(key)
  if (!known) {
    const file = bytes ? null : findFont(f.family, f.weight), font = system().openFont(bytes ?? file!.path, file?.face ?? 0, size)
    // There is no bold one: SDL makes it thicker.
    if (file && f.weight >= 600 && file.weight < 600) system().makeBold(font)
    fonts.set(key, (known = { font, size, weight: f.weight, helpers: new Map(), who: new Map() }))
  }
  return known
}

/** Emoji can be pictures of one size, and SDL does not make them fit. Here is the size of the letters that they belong to. */
const pictures = new Map<Font, number>()
/** The size of the pictures in Noto Color Emoji. A font with shapes has every size. */
const STRIKE = 109
/** Only to ask them for letters. Those that are null cannot be used. */
const others = new Map<string, Font | null>(), answers = new Map<string, FontFile | null>()
const nameOf = (f: FontFile) => `${f.path}|${f.face}`
function open(file: FontFile): Font | null {
  const name = nameOf(file)
  let font = others.get(name)
  if (font === undefined) {
    font = system().openFont(file.path, file.face, STRIKE)
    if (!system().hasShapes(font)) {
      const wide = system().textWidth(font, '😀') || system().textWidth(font, '🇵🇭')
      // Not every FreeType can read these pictures.
      if (wide) pictures.set(font, wide / 1.245)
      else font = null
    }
    others.set(name, font)
  }
  return font
}
/** Another font for a letter. */
function whoHas(code: number, weight: number, colorful: boolean): FontFile | null {
  const key = `${code}|${weight}|${colorful}`
  let found = answers.get(key)
  if (found === undefined) answers.set(key, (found = otherFonts(weight, colorful).find((f) => { const font = open(f); return font && system().hasLetter(font, code) }) ?? null))
  return found
}
function fontOf(known: Known, code: number, colorful: boolean): Font {
  const key = colorful ? -code : code
  let font = known.who.get(key)
  if (font) return font
  font = known.font
  if (colorful || !system().hasLetter(font, code)) {
    const file = whoHas(code, known.weight, colorful), same = file && open(file)
    if (same && pictures.has(same)) font = same
    else if (file) {
      const name = nameOf(file)
      font = known.helpers.get(name) ?? system().openFont(file.path, file.face, known.size)
      known.helpers.set(name, font)
    }
  }
  known.who.set(key, font)
  return font
}

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/
interface Part { text: string; font: Font }
/** SDL can use other fonts by itself, but then the letters are not on the same line. It also writes all of a piece in one direction. */
function parts(known: Known, text: string): Part[] {
  if (/^[\x00-\x7e]*$/.test(text)) return [{ text, font: known.font }]
  const all: Part[] = []
  const letters = [...text]
  for (const [i, letter] of letters.entries()) {
    const code = letter.codePointAt(0)!, last = all.at(-1)
    // What joins and changes others belongs to them, and signs between two words of a language to that language.
    const same = last && (/[\p{Default_Ignorable_Code_Point}\p{M}\p{Emoji_Modifier}]/u.test(letter) || (last.font !== known.font && !pictures.has(last.font) && /[\s\p{P}]/u.test(letter) && system().hasLetter(last.font, code)))
    const font = same ? last.font : fontOf(known, code, letters[i + 1] === '\ufe0f' || /\p{Emoji_Presentation}/u.test(letter))
    const turns = last && !/[\s\p{P}\p{M}\p{Default_Ignorable_Code_Point}]/u.test(letter) && RTL.test(letter) !== RTL.test(last.text)
    if (last?.font === font && !turns) { last.text += letter; continue }
    // A space between two directions belongs to what runs from left to right, or it ends up on the wrong side.
    const space = last && turns && !RTL.test(letter) ? /\s*$/.exec(last.text)![0] : ''
    if (space) { last!.text = last!.text.slice(0, -space.length); all.push({ text: space, font: known.font }) }
    all.push({ text: letter, font })
  }
  return all
}

/** Ink that sticks out would count as well, but not between two spaces. */
function wide(known: Known, { text, font }: Part): number {
  const of = (t: string) => system().textWidth(font, t)
  const em = pictures.get(font)
  if (em) return of(text) * known.size / em
  // SDL loses the space before a word that runs from right to left.
  return RTL.test(text) ? of(text) : of(` ${text} `) - of('  ')
}
const advance = (known: Known, text: string): number => parts(known, text).reduce((sum, p) => sum + wide(known, p), 0)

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
        widths.set(key, (w = advance(fontFor(font, RULER), text) / RULER))
      }
      return w * font.size + font.spacing * text.length
    },
    baseline(font) {
      const key = `${font.family}|${font.weight}`
      let line = lines.get(key)
      if (!line) lines.set(key, (line = system().fontHeight(fontFor(font, TALL).font)))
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
  private known: Known = null!
  private spacing = 0

  clear(size: number): void {
    this.size = size
    this.pixels = new Uint8ClampedArray(size * size * 4)
  }

  reach(text: string, font: FontSpec, dpr: number) {
    const size = Math.round(font.size * dpr * SHRINK)
    this.known = fontFor(font, size)
    this.spacing = font.spacing * dpr * SHRINK
    // Letters may lean a little out of their box.
    const lean = Math.ceil(size / SHRINK * 0.12) + 1
    const [above, below] = system().fontHeight(this.known.font), up = Math.ceil(above / SHRINK) + 1, down = Math.ceil(below / SHRINK) + 1
    const right = Math.ceil((advance(this.known, text) + this.spacing * text.length) / SHRINK) + lean
    this.word = { left: lean, up, width: lean + right, height: up + down }
    return { left: lean, up, right, down }
  }

  draw(text: string, x: number, y: number, ink: Color): void {
    const { left, up, width, height } = this.word, sums = new Float32Array(width * height * 4)
    if (!this.spacing) this.add(sums, text, 0, ink)
    else {
      // One after the other, each where it would be without the space, and then further.
      let before = ''
      for (const letter of text) {
        this.add(sums, letter, (before ? advance(this.known, before) : 0) + this.spacing * before.length, ink)
        before += letter
      }
    }
    for (let row = 0; row < height; row++) {
      const from = row * width * 4
      this.pixels.set(sums.subarray(from, from + width * 4), ((y - up + row) * this.size + x - left) * 4)
    }
  }

  private add(sums: Float32Array, text: string, offset: number, ink: Color): void {
    for (const p of parts(this.known, text)) {
      if (pictures.has(p.font)) this.addPicture(sums, p, offset)
      else this.addWords(sums, p, offset, ink)
      offset += wide(this.known, p)
    }
  }
  private addPicture(sums: Float32Array, { text, font }: Part, offset: number): void {
    const { left, up, width, height } = this.word, picture = system().drawText(font, text, 0)
    if (!picture) return
    // From one of our pixels to those of the picture.
    const { width: w, height: h, pixels: from } = picture, scale = pictures.get(font)! / this.known.size * SHRINK
    const high = system().letterReach(font, text.codePointAt(0)!)?.[1] ?? h, startX = left + offset / SHRINK, startY = up - high / scale
    const FINE = 6, share = 1 / (FINE * FINE)
    for (let y = Math.max(0, Math.floor(startY)); y < height && y < startY + h / scale; y++) for (let x = Math.max(0, Math.floor(startX)); x < width && x < startX + w / scale; x++) {
      const to = (y * width + x) * 4
      for (let i = 0; i < FINE * FINE; i++) {
        const col = Math.floor((x + (i % FINE + 0.5) / FINE - startX) * scale), row = Math.floor((y + (Math.floor(i / FINE) + 0.5) / FINE - startY) * scale)
        if (col < 0 || row < 0 || col >= w || row >= h) continue
        const at = (row * w + col) * 4, a = from[at + 3], k = a / 255 * share
        sums[to] += from[at + 2] * k; sums[to + 1] += from[at + 1] * k; sums[to + 2] += from[at] * k; sums[to + 3] += a * share
      }
    }
  }
  /** Adds a piece of text to small pixels, premultiplied. */
  private addWords(sums: Float32Array, { text, font }: Part, offset: number, ink: Color): void {
    const { left, up, width, height } = this.word, picture = system().drawText(font, text, ink)
    if (!picture) return // only spaces
    const { width: w, height: h, pixels: from } = picture, pitch = w * 4, [above] = system().fontHeight(font)
    // SDL moves the picture if ink sticks out to the left or above.
    const letters = [...text]
    let high = 0
    for (const l of letters) high = Math.max(high, system().letterReach(font, l.codePointAt(0)!)?.[1] ?? 0)
    const start = (RTL.test(text) ? letters.at(-1) : letters[0])!.codePointAt(0)!
    const out = Math.max(0, -(system().letterReach(font, start)?.[0] ?? 0))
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
