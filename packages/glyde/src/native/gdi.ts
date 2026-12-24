// Text through GDI, which every Windows has. Words are drawn four times too
// large and shrunk, so that they are smooth and exactly as wide as measured.

import type { Ink } from '../gpu/atlas'
import type { FontSpec, Measurer } from '../ui/text'
import { fontInfo } from './ttf'
import { i32, library, P, Struct, toArrayBuffer, u32, wide, type Pointer } from './ffi'

const gdi = () => (loaded ??= library('gdi32.dll', {
  CreateCompatibleDC: [[P], P], CreateDIBSection: [[P, P, u32, P, P, u32], P], SelectObject: [[P, P], P], DeleteObject: [[P], i32],
  CreateFontW: [[i32, i32, i32, i32, i32, u32, u32, u32, u32, u32, u32, u32, u32, P], P],
  SetTextColor: [[P, u32], u32], SetBkMode: [[P, i32], i32], SetTextAlign: [[P, u32], u32], SetTextCharacterExtra: [[P, i32], i32],
  AddFontMemResourceEx: [[P, u32, P, P], P],
  TextOutW: [[P, i32, i32, P, i32], i32], GetTextExtentPoint32W: [[P, P, i32, P], i32], GetTextMetricsW: [[P, P], i32], GdiFlush: [[], i32],
}))
let loaded: any = null

const FAMILIES: Record<string, string> = { 'system-ui': 'Segoe UI', 'sans-serif': 'Segoe UI', serif: 'Georgia', monospace: 'Consolas' }
const family = (css: string): string => {
  const first = css.split(',')[0].trim().replace(/^["']|["']$/g, '')
  return FAMILIES[first] ?? first
}

/** Fonts from files, by the names that the engine gives them. */
const files = new Map<string, ReturnType<typeof fontInfo>>()
export function addFont(name: string, bytes: Uint8Array): void {
  const info = fontInfo(bytes)
  // Only this program sees it, and Windows forgets it when the program ends.
  if (!gdi().AddFontMemResourceEx(bytes, bytes.length, null, new Uint32Array(1))) throw new Error(`Windows cannot read the font ${info.family}`)
  files.set(name, info)
}

const fonts = new Map<string, Pointer>()
/** `size` is the size of the letter M, in pixels. */
function fontHandle(f: FontSpec, size: number): Pointer {
  const face = family(f.family)
  const file = files.get(face)
  const weight = file?.weight ?? f.weight
  const key = `${face}|${weight}|${size}`
  let h = fonts.get(key)
  if (!h) fonts.set(key, (h = gdi().CreateFontW(-size, 0, 0, 0, weight, Number(file?.italic ?? false), 0, 0, 1 /* any character set */, 0, 0, 4 /* smooth */, 0, wide(file?.family ?? face))))
  return h!
}

/** Large, so that rounding to whole pixels does not matter. */
const RULER = 1000
export function gdiMeasurer(): Measurer {
  const dc: Pointer = gdi().CreateCompatibleDC(null)
  const widths = new Map<string, number>()
  const use = (f: FontSpec) => gdi().SelectObject(dc, fontHandle(f, RULER))
  return {
    width(text, font) {
      if (!text) return 0
      const key = `${font.family}|${font.weight}|${text}`
      let w = widths.get(key)
      if (w === undefined) {
        if (widths.size > 20_000) widths.clear()
        use(font)
        const size = new Int32Array(2)
        gdi().GetTextExtentPoint32W(dc, wide(text), text.length, size)
        widths.set(key, (w = size[0] / RULER))
      }
      return w * font.size + font.spacing * text.length
    },
    baseline(font) {
      use(font)
      const m = new Struct(64)
      gdi().GetTextMetricsW(dc, m.bytes)
      const up = Math.round(m.getI32(4) * font.size / RULER)
      const down = Math.round(m.getI32(8) * font.size / RULER)
      return Math.floor((font.line - up - down) / 2) + up
    },
  }
}

const SHRINK = 4
export class GdiInk implements Ink {
  private size = 0
  private pixels = new Uint8ClampedArray(0)
  private dc: Pointer = gdi().CreateCompatibleDC(null)
  private bitmap: { handle: Pointer; width: number; height: number; bits: Uint8Array } | null = null
  private word = { left: 0, up: 0, width: 0, height: 0 }

  constructor() {
    gdi().SetBkMode(this.dc, 1)
    gdi().SetTextColor(this.dc, 0xffffff)
    gdi().SetTextAlign(this.dc, 24 /* baseline */)
  }

  clear(size: number): void {
    this.size = size
    this.pixels = new Uint8ClampedArray(size * size * 4)
  }

  reach(text: string, font: FontSpec, dpr: number) {
    const size = Math.round(font.size * dpr * SHRINK)
    gdi().SelectObject(this.dc, fontHandle(font, size))
    gdi().SetTextCharacterExtra(this.dc, Math.round(font.spacing * dpr * SHRINK))
    const extent = new Int32Array(2)
    gdi().GetTextExtentPoint32W(this.dc, wide(text), text.length, extent)
    const m = new Struct(64)
    gdi().GetTextMetricsW(this.dc, m.bytes)
    // Letters may lean a little out of their box.
    const lean = Math.ceil(size / SHRINK * 0.12) + 1
    const up = Math.ceil(m.getI32(4) / SHRINK) + 1
    const down = Math.ceil(m.getI32(8) / SHRINK) + 1
    const right = Math.ceil(extent[0] / SHRINK) + lean
    this.word = { left: lean, up, width: lean + right, height: up + down }
    return { left: lean, up, right, down }
  }

  draw(text: string, x: number, y: number, dark: boolean): void {
    const { left, up, width, height } = this.word
    const { bits, width: stride } = this.canvas(width * SHRINK, height * SHRINK)
    bits.fill(0, 0, stride * height * SHRINK * 4)
    gdi().TextOutW(this.dc, left * SHRINK, up * SHRINK, wide(text), text.length)
    gdi().GdiFlush()
    const value = dark ? 0 : 1
    for (let row = 0; row < height; row++) {
      const out = ((y - up + row) * this.size + x - left) * 4
      for (let col = 0; col < width; col++) {
        let sum = 0
        for (let j = 0; j < SHRINK; j++) {
          let at = ((row * SHRINK + j) * stride + col * SHRINK) * 4
          for (let i = 0; i < SHRINK; i++, at += 4) sum += bits[at]
        }
        const a = sum / (SHRINK * SHRINK)
        const to = out + col * 4
        this.pixels[to] = this.pixels[to + 1] = this.pixels[to + 2] = a * value
        this.pixels[to + 3] = a
      }
    }
  }

  read(top: number, rows: number): Uint8ClampedArray<ArrayBuffer> {
    return this.pixels.subarray(top * this.size * 4, (top + rows) * this.size * 4)
  }

  /** A bitmap that GDI can draw on, at least this large. */
  private canvas(width: number, height: number) {
    const old = this.bitmap
    if (old && old.width >= width && old.height >= height) return old
    const w = Math.max(width, old?.width ?? 512), h = Math.max(height, old?.height ?? 128)
    const info = new Struct(44).u32(0, 40, w, -h /* top row first */, 1 | (32 << 16))
    const bits = new BigUint64Array(1)
    const handle: Pointer = gdi().CreateDIBSection(this.dc, info.bytes, 0, bits, null, 0)
    if (!handle) throw new Error('Windows has no room for a text bitmap')
    gdi().SelectObject(this.dc, handle)
    if (old) gdi().DeleteObject(old.handle)
    return (this.bitmap = { handle, width: w, height: h, bits: new Uint8Array(toArrayBuffer(Number(bits[0]) as Pointer, 0, w * h * 4)) })
  }
}
