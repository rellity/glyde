// What a lens does to the picture of the world: blur, glow around bright
// things, dark corners. The interface over it stays sharp.

import { alpha, blue, green, red, rgb } from '../core/color'
import { smoothstep } from '../core/math'
import { GLOW, KIND, NO_CLIP, NO_UV, Quads } from './quads'
import { shader, type Shader } from './shader'

export interface LensOptions {
  /** How far everything is smeared, in pixels. It is a Gaussian blur, and this its standard deviation. */
  blur?: number
  /** Leave the middle sharp, up to so far from it. 1 is the height of the picture. Without it, all is blurred. */
  focus?: number
  /** How much bright things shine beyond their edges, from 0 to 1. */
  bloom?: number
  /** How dark the corners are, from 0 to 1. */
  vignette?: number
  /** 0 is black and white, 1 leaves colors as they are. */
  saturation?: number
}

/** One step: the picture `from`, drawn into the picture `to`. */
export interface LensPass { from: number; to: number; quads: Quads }

/** Every second pixel. Halfway between four of them, `screen` gives their mean. */
const shrink = shader(({ x, y, screen }) => screen(x, y))
// Across and down one after the other gives the same as both at once, with far fewer reads.
const across = shader(({ x, y, width, value, screen }) => {
  let r = 0, g = 0, b = 0, all = 0
  for (let i = -12; i <= 12; i++) {
    const w = Math.exp(-(i * i) / (2 * value * value))
    const c = screen(x + i / width, y)
    r += red(c) * w; g += green(c) * w; b += blue(c) * w; all += w
  }
  return rgb(r / all, g / all, b / all)
})
const down = shader(({ x, y, height, value, screen }) => {
  let r = 0, g = 0, b = 0, all = 0
  for (let i = -12; i <= 12; i++) {
    const w = Math.exp(-(i * i) / (2 * value * value))
    const c = screen(x, y + i / height)
    r += red(c) * w; g += green(c) * w; b += blue(c) * w; all += w
  }
  return rgb(r / all, g / all, b / all)
})
const sharp = shader(({ x, y, value, screen }) => {
  const c = screen(x, y), grey = red(c) * 0.3 + green(c) * 0.59 + blue(c) * 0.11
  return rgb(grey + (red(c) - grey) * value, grey + (green(c) - grey) * value, grey + (blue(c) - grey) * value)
})
const soft = shader(({ x, y, width, height, value, opacity, screen }) => {
  const far = Math.hypot((x - 0.5) * width / height, y - 0.5)
  return alpha(screen(x, y), value > 0 ? opacity * smoothstep(value * 0.7, value * 1.5, far) : opacity)
})
/** Only what is brighter than most. It is taken before the blur, or small lights would be lost in it. */
const bright = shader(({ x, y, screen }) => {
  const c = screen(x, y), k = smoothstep(120, 235, Math.max(red(c), Math.max(green(c), blue(c))))
  return rgb(red(c) * k, green(c) * k, blue(c) * k)
})
const shine = shader(({ x, y, opacity, screen }) => alpha(screen(x, y), opacity))
const corners = shader(({ x, y, opacity }) => alpha('#000', opacity * smoothstep(0.3, 0.72, Math.hypot(x - 0.5, y - 0.5))))

/** For `lens` in a scene. All of it can be changed at any time. */
export class Lens {
  blur: number
  focus: number
  bloom: number
  vignette: number
  saturation: number
  constructor({ blur = 0, focus = 0, bloom = 0, vignette = 0, saturation = 1 }: LensOptions = {}) {
    this.blur = blur; this.focus = focus; this.bloom = bloom; this.vignette = vignette; this.saturation = saturation
  }

  private pool: Quads[] = []
  private used = 0
  private cover(width: number, height: number, by: Shader, value = 0, opacity = 1, glow = 0): Quads {
    const quads = (this.pool[this.used++] ??= new Quads())
    quads.clear()
    const fill = (Math.round(Math.max(0, Math.min(1, opacity)) * 255) << 24 | 0xffffff) >>> 0
    quads.add(KIND.shape | glow, width / 2, height / 2, width / 2, height / 2, fill, NO_CLIP, 0, 0, 0, 0, 0, fill, value, NO_UV, by)
    return quads
  }

  /** Does it change anything? */
  get on(): boolean { return this.blur > 0.05 || this.bloom > 0 || this.vignette > 0 || this.saturation !== 1 }

  /**
   * What to draw for a picture of this size. Number 0 is the world, and the others are smaller. `last` go on the screen, over each other.
   * A wide blur would need hundreds of reads for each pixel, so it works on a smaller picture. Nobody sees that in something blurred.
   */
  plan(width: number, height: number, dpr: number): { sizes: [number, number][]; passes: LensPass[]; last: LensPass[] } {
    this.used = 0
    const sizes: [number, number][] = [[width, height]], passes: LensPass[] = [], last: LensPass[] = []
    const { blur, bloom } = this
    last.push({ from: 0, to: -1, quads: this.cover(width, height, sharp, this.saturation) })
    /** Makes a small, blurred copy, and returns its number. */
    const soften = (spread: number, first: Quads): number => {
      let at = 0
      do {
        const [w, h] = sizes[at], next = sizes.length
        sizes.push([Math.max(1, Math.ceil(w / 2)), Math.max(1, Math.ceil(h / 2))])
        passes.push({ from: at, to: next, quads: at ? this.cover(...sizes[next], shrink) : first })
        at = next
        spread /= 2
      } while (spread > 4 && sizes.length < 14)
      const size = sizes[at], wide = Math.max(0.3, spread)
      sizes.push(size)
      passes.push({ from: at, to: at + 1, quads: this.cover(...size, across, wide) }, { from: at + 1, to: at, quads: this.cover(...size, down, wide) })
      return at
    }
    const half = [Math.max(1, Math.ceil(width / 2)), Math.max(1, Math.ceil(height / 2))] as const
    // The first pixel of blur fades in, or it would begin with a jump.
    if (blur > 0.05) last.push({ from: soften(blur * dpr, this.cover(...half, sharp, this.saturation)), to: -1, quads: this.cover(width, height, soft, this.focus, blur / 1.5) })
    if (bloom > 0) last.push({ from: soften(9 * dpr, this.cover(...half, bright)), to: -1, quads: this.cover(width, height, shine, 0, bloom, GLOW) })
    if (this.vignette > 0) last.push({ from: 0, to: -1, quads: this.cover(width, height, corners, 0, this.vignette) })
    return { sizes, passes, last }
  }
}
export const lens = (options?: LensOptions): Lens => new Lens(options)
