import { channels, type Color } from '../core/color'
import type { Ink } from '../gpu/atlas'
import { cssFont, type FontSpec, type Measurer } from '../ui/text'

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
function setFont(ctx: Context2D, f: FontSpec, scale = 1): void {
  ctx.font = cssFont(f, scale)
  ctx.letterSpacing = f.spacing * scale + 'px'
  ctx.fontKerning = 'normal'
  ctx.textRendering = 'geometricPrecision'
}

export function browserMeasurer(): Measurer {
  const ctx = new OffscreenCanvas(1, 1).getContext('2d')!
  const cache = new Map<string, number>()
  return {
    width(text, font) {
      const key = cssFont(font) + '|' + font.spacing + '|' + text
      let w = cache.get(key)
      if (w === undefined) {
        if (cache.size > 20_000) cache.clear()
        setFont(ctx, font)
        cache.set(key, (w = ctx.measureText(text).width))
      }
      return w
    },
    baseline(font) {
      setFont(ctx, font)
      const m = ctx.measureText('x')
      // Chrome rounds ascent and descent before centring them in the line box.
      const up = Math.round(m.fontBoundingBoxAscent)
      const down = Math.round(m.fontBoundingBoxDescent)
      return Math.floor((font.line - up - down) / 2) + up
    },
  }
}

export class CanvasInk implements Ink {
  private canvas = new OffscreenCanvas(1, 1)
  private ctx = this.canvas.getContext('2d', { willReadFrequently: true })!

  clear(size: number): void {
    if (this.canvas.width !== size) this.canvas.width = this.canvas.height = size
    else this.ctx.clearRect(0, 0, size, size)
  }
  reach(text: string, font: FontSpec, dpr: number) {
    setFont(this.ctx, font, dpr)
    const m = this.ctx.measureText(text)
    return { left: m.actualBoundingBoxLeft, up: m.actualBoundingBoxAscent, right: m.actualBoundingBoxRight, down: m.actualBoundingBoxDescent }
  }
  draw(text: string, x: number, y: number, ink: Color): void {
    const [r, g, b] = channels(ink)
    this.ctx.fillStyle = `rgb(${r} ${g} ${b})`
    this.ctx.fillText(text, x, y)
  }
  read(top: number, rows: number): Uint8ClampedArray<ArrayBuffer> {
    const pixels = this.ctx.getImageData(0, top, this.canvas.width, rows).data as Uint8ClampedArray<ArrayBuffer>
    premultiply(pixels)
    return pixels
  }
}

export function premultiply(pixels: Uint8ClampedArray): void {
  for (let i = 0; i < pixels.length; i += 4) {
    const a = pixels[i + 3]
    if (a === 255 || a === 0) continue
    pixels[i] = pixels[i] * a / 255
    pixels[i + 1] = pixels[i + 1] * a / 255
    pixels[i + 2] = pixels[i + 2] * a / 255
  }
}
