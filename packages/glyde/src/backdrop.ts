import { color, type ColorInput } from './core/color'
import { KIND, NO_CLIP } from './gpu/quads'
import type { Sheet } from './gpu/sheet'
import { Group, PAINT, type GroupOptions, type Painting, type Place } from './thing'

export interface BackdropOptions extends GroupOptions {
  frame?: number
  /** How much it moves with the world: 1 like everything else, 0 not at all. */
  follow?: number
  /** The same for up and down, if that should differ. */
  followY?: number | null
  /** Moves it by itself, in units per second. */
  driftX?: number
  driftY?: number
  repeat?: 'none' | 'x' | 'y' | 'both'
  tint?: ColorInput
}

/** A picture far behind the world, or in front of it. Its place is its middle while the camera is at 0, 0. */
export class Backdrop extends Group {
  frame: number
  follow: number
  followY: number | null
  driftX: number
  driftY: number
  repeat: 'none' | 'x' | 'y' | 'both'
  tint: ColorInput
  constructor(public sheet: Sheet | null, options: BackdropOptions = {}) {
    super({ z: -100, ...options })
    const { frame = 0, follow = 0.5, followY = null, driftX = 0, driftY = 0, repeat = 'none', tint = 0xffffffff } = options
    this.frame = frame; this.follow = follow; this.followY = followY; this.driftX = driftX; this.driftY = driftY; this.repeat = repeat; this.tint = tint
  }
  [PAINT]({ quads, view, middle: camera, now, grid }: Painting, at: Place): void {
    const { sheet, repeat, follow } = this
    if (!sheet) return
    const w = sheet.frameWidth * at.scale, h = sheet.frameHeight * at.scale
    if (!(w > 0 && h > 0)) return
    const { zoom, middleX, middleY } = grid
    // Whole pixels, or thin lines would show between two copies.
    const edge = (v: number, middle: number) => (Math.round(v * zoom + middle) - middle) / zoom
    /** Left edges of all copies that can be seen. */
    const starts = (middle: number, size: number, from: number, to: number, again: boolean): number[] => {
      const first = middle - size / 2
      if (!again) return first < to && first + size > from ? [first] : []
      const out: number[] = []
      for (let i = Math.floor((from - first) / size); first + i * size < to; i++) out.push(first + i * size)
      return out
    }
    const x = at.x + camera.x * (1 - follow) + this.driftX * now
    const y = at.y + camera.y * (1 - (this.followY ?? follow)) + this.driftY * now
    const uv = sheet.rect(this.frame), tint = color(this.tint)
    for (const top of starts(y, h, view.top, view.bottom, repeat === 'y' || repeat === 'both')) {
      const y0 = edge(top, middleY), y1 = edge(top + h, middleY)
      for (const left of starts(x, w, view.left, view.right, repeat === 'x' || repeat === 'both')) {
        const x0 = edge(left, middleX), x1 = edge(left + w, middleX)
        quads.add(KIND.sprite, (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, tint, NO_CLIP, 0, 0, 0, 0, 0, 0, sheet.smooth ? 1 : 0, uv, null, sheet)
      }
    }
  }
}
