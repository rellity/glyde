import { Component, type World } from './ecs/world'
import { KIND, NO_CLIP, type Quads } from './gpu/quads'
import type { Sheet } from './gpu/sheet'
import type { Bounds } from './physics'
import type { Place } from './components'

/**
 * A picture far behind the world, or in front of it. `follow` says how much it
 * moves with the world: 1 like everything else, 0 not at all. `followY` is the
 * same for up and down, if that should differ. `drift` moves it by itself, in
 * units per second. The Transform is its middle while the camera is at 0, 0.
 */
export const Backdrop = new Component({
  sheet: null as Sheet | null, frame: 0, follow: 0.5, followY: null as number | null, driftX: 0, driftY: 0,
  repeat: 'none' as 'none' | 'x' | 'y' | 'both', tint: 0xffffffff, z: -100,
})

/** `middleX` and `middleY` say where the world's 0 is, in pixels. */
export function drawBackdrop(
  quads: Quads, world: World, row: number, at: Place, camera: { x: number; y: number }, view: Bounds, time: number,
  pixels: { zoom: number; middleX: number; middleY: number },
): void {
  const b = world.store(Backdrop)
  const sheet = b.sheet[row]
  if (!sheet) return
  const w = sheet.frameWidth * at.scale, h = sheet.frameHeight * at.scale
  if (!(w > 0 && h > 0)) return
  const { zoom, middleX, middleY } = pixels
  const repeat = b.repeat[row]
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
  const x = at.x + camera.x * (1 - b.follow[row]) + b.driftX[row] * time
  const y = at.y + camera.y * (1 - (b.followY[row] ?? b.follow[row])) + b.driftY[row] * time
  const uv = sheet.rect(b.frame[row])
  for (const top of starts(y, h, view.top, view.bottom, repeat === 'y' || repeat === 'both')) {
    const y0 = edge(top, middleY), y1 = edge(top + h, middleY)
    for (const left of starts(x, w, view.left, view.right, repeat === 'x' || repeat === 'both')) {
      const x0 = edge(left, middleX), x1 = edge(left + w, middleX)
      quads.add(KIND.sprite, (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, b.tint[row], NO_CLIP, 0, 0, 0, 0, 0, 0, sheet.smooth ? 1 : 0, uv, null, sheet)
    }
  }
}
