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

  private async fetch(): Promise<void> { Object.assign(this, await platform().image(this.url)) }
}

/** Frames to play in order. With `times`, each is shown for as many seconds, and `fps` does not count. */
export interface Clip { frames: readonly number[]; fps: number; loop: boolean; times?: readonly number[] }
export const clip = (frames: readonly number[], fps = 8, loop = true): Clip => ({ frames, fps, loop })
