import { channels, color, rgb, type Color, type ColorInput } from '../core/color'
import { platform } from '../platform'

let nextId = 1

export interface SheetOptions {
  /** Size of one frame. Leave out for an image with a single frame. */
  frameWidth?: number
  frameHeight?: number
  /** Blend pixels when scaled. Off keeps pixel art crisp. */
  smooth?: boolean
}

/** An image, possibly split into equal frames that count left to right, then down. */
export class Sheet {
  readonly id = nextId++
  readonly smooth: boolean
  width = 0
  height = 0
  /** Premultiplied, or null until loaded. */
  pixels: Uint8ClampedArray<ArrayBuffer> | null = null
  /** Instead of `pixels`: something of the browser that the graphics card can read by itself. */
  source: unknown = null
  /** Goes up when a pixel changes, so that the graphics card gets the new ones. */
  version = 0
  private loading: Promise<void> | null = null

  constructor(readonly url: string, private options: SheetOptions = {}) { this.smooth = options.smooth ?? false }

  get frameWidth(): number { return this.options.frameWidth ?? this.width }
  get frameHeight(): number { return this.options.frameHeight ?? this.height }

  /** Texels covered by a frame. */
  rect(frame: number): [left: number, top: number, right: number, bottom: number] {
    const { frameWidth: w, frameHeight: h } = this
    const columns = Math.max(1, Math.floor(this.width / w))
    const x = (frame % columns) * w
    const y = Math.floor(frame / columns) * h
    return [x, y, x + w, y + h]
  }

  load(): Promise<void> {
    return (this.loading ??= this.fetch().catch((error) => {
      this.loading = null // so that it can be tried again
      throw error
    }))
  }

  /** A picture without a file, to be filled with `setPixel`. It is clear at first. */
  static empty(width: number, height: number, options: SheetOptions = {}): Sheet {
    const sheet = new Sheet('', options)
    Object.assign(sheet, { width, height, pixels: new Uint8ClampedArray(width * height * 4), loading: Promise.resolve() })
    return sheet
  }

  /** The color of one pixel. Clear outside of the picture, and before it is loaded. */
  getPixel(x: number, y: number): Color {
    const at = this.at(x, y)
    if (at < 0) return 0
    const p = this.pixels!, a = p[at + 3]
    return a ? rgb(p[at] * 255 / a, p[at + 1] * 255 / a, p[at + 2] * 255 / a, a / 255) : 0
  }
  /** Changes one pixel. The new picture is on screen with the next frame. For drawing whole shapes there is `Canvas`. */
  setPixel(x: number, y: number, to: ColorInput): void {
    const at = this.at(x, y)
    if (at < 0) return
    const [r, g, b, a] = channels(color(to)), p = this.pixels!
    p[at] = r * a; p[at + 1] = g * a; p[at + 2] = b * a; p[at + 3] = a * 255
    this.version++
  }
  private at(x: number, y: number): number {
    x = Math.floor(x); y = Math.floor(y)
    return this.pixels && x >= 0 && y >= 0 && x < this.width && y < this.height ? (y * this.width + x) * 4 : -1
  }

  private async fetch(): Promise<void> { Object.assign(this, await platform().image(this.url)) }
}

/** Frames to play in order. With `times`, each is shown for as many seconds, and `fps` does not count. */
export interface Clip { frames: readonly number[]; fps: number; loop: boolean; times?: readonly number[] }
export const clip = (frames: readonly number[], fps = 8, loop = true): Clip => ({ frames, fps, loop })
