// Words in the world.

import { alpha, channels, type Color } from './core/color'
import { faceOf, type Font } from './font'
import type { Atlas } from './gpu/atlas'
import { KIND, NO_CLIP, type Quads } from './gpu/quads'
import { DEFAULT_FONT } from './ui/layout'

/** How the pixels of a picture lie on what is drawn there. */
export interface Grid { zoom: number; middleX: number; middleY: number }
export interface Words { text: string; font: Font | string | null; size: number; weight: number; color: Color; shadow: Color; opacity: number }

/** Text around a point. False if the atlas has no room for it. */
export function drawWords(quads: Quads, atlas: Atlas, { zoom, middleX, middleY }: Grid, w: Words, x: number, y: number, rotation = 0): boolean {
  // Drawn at the size it has on screen, and placed on whole pixels, so it stays sharp.
  const g = atlas.get(w.text, { ...DEFAULT_FONT, ...faceOf(w.font, w.weight, DEFAULT_FONT), size: w.size }, zoom, w.color)
  if (!g) return false
  const left = Math.round(x * zoom + middleX - g.width / 2)
  const top = Math.round(y * zoom + middleY - g.height / 2)
  const draw = (kind: number, offset: number, c: Color) => quads.add(kind,
    (left + offset + g.width / 2 - middleX) / zoom, (top + offset + g.height / 2 - middleY) / zoom,
    g.width / 2 / zoom, g.height / 2 / zoom, alpha(c, channels(c)[3] * w.opacity), NO_CLIP, 0, 0, 0, rotation, 0, c, 0,
    [g.u, g.v, g.u + g.width, g.v + g.height])
  if (w.shadow >>> 24) draw(KIND.mask, Math.max(1, Math.round(w.size * zoom / 14)), w.shadow)
  draw(g.image ? KIND.image : KIND.mask, 0, w.color)
  return true
}
