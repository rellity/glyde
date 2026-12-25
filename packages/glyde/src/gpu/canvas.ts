import { color, type Color, type ColorInput } from '../core/color'
import { Pen } from '../pen'
import { Quads } from './quads'
import { Sheet } from './sheet'

export interface CanvasOptions {
  /** Blend pixels when it is shown larger or smaller. On by default, unlike for a Sheet. */
  smooth?: boolean
  /** Size of one frame, for a canvas that is used as a sheet of them. */
  frameWidth?: number
  frameHeight?: number
  /** Browsers can lose what is on it, for example after a new driver. This draws it again. Without it, the canvas is then empty. */
  restore?: (g: Pen) => void
}

const GRID = { zoom: 1, middleX: 0, middleY: 0 }

/**
 * A picture to draw into. What is there stays, so it can collect footprints, paint or a whole map. It is a Sheet: Sprites, `image()` and
 * particles can show it. 0, 0 is its top left corner, and one unit is one pixel.
 */
export class Canvas extends Sheet {
  private waiting = new Quads()
  private pen = new Pen({ quads: this.waiting, atlas: null, grid: GRID })
  private ground: Color | null = 0
  /** Set by `free`. */
  freed = false

  constructor(width: number, height: number, { restore, smooth = true, ...options }: CanvasOptions = {}) {
    super('a canvas', { ...options, smooth })
    if (!(width >= 1 && height >= 1)) throw new Error(`A canvas needs a size, not ${width} by ${height}`)
    this.width = Math.round(width)
    this.height = Math.round(height)
    this.restore = restore
  }
  private restore: CanvasOptions['restore']
  override load(): Promise<void> { return Promise.resolve() }

  /** Draw on it, over what is there. It is on screen with the next frame. */
  draw(draw: (g: Pen) => void): void { draw(this.pen.begin({ quads: this.waiting, atlas: null, grid: GRID })) }

  /** Start over, with nothing or with one color. */
  clear(to: ColorInput = 0): void {
    this.ground = color(to)
    this.waiting.clear()
  }

  /** Give its memory on the graphics card back. It cannot be used after that. Better: keep one, and `clear` it. */
  free(): void { this.freed = true; this.waiting.clear() }

  /** For the renderer: what is new since the last time. `ground` is null if the rest stays. */
  take(): { quads: Quads; ground: Color | null } | null {
    if (!this.waiting.count && !this.waiting.missing.length && this.ground === null) return null
    const news = { quads: this.waiting, ground: this.ground }
    this.waiting = new Quads()
    this.ground = null
    return news
  }
  /** For the renderer: it could not be done yet. */
  putBack(news: { quads: Quads; ground: Color | null }): void { this.waiting = news.quads; this.ground = news.ground }
  /** For the renderer: everything on it is gone. */
  lost(): void {
    this.clear()
    if (this.restore) this.draw(this.restore)
  }
}
