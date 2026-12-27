import { rgb } from './core/color'
import type { Atlas } from './gpu/atlas'
import { KIND, NO_CLIP, type Quads } from './gpu/quads'
import { DEFAULT_FONT } from './ui/layout'

const FONT = { ...DEFAULT_FONT, size: 13, weight: 400 }
const LINE = 18, WIDE = 8, EDGE = 8, INK = rgb(255, 255, 255)

/** How large `letters` will be, in CSS pixels. */
export const sizeOfLetters = (lines: readonly string[]) => ({ width: Math.max(...lines.map((l) => l.length)) * WIDE + EDGE * 2, height: lines.length * LINE + EDGE * 2 })

/** Plain lines on a dark box, in CSS pixels. */
export function letters(quads: Quads, lines: readonly string[], x: number, y: number, atlas: Atlas, dpr: number): void {
  const { width: w, height: h } = sizeOfLetters(lines)
  quads.add(KIND.shape, x + w / 2, y + h / 2, w / 2, h / 2, rgb(0, 0, 0, 0.75), NO_CLIP, 4)
  // One letter at a time: whole lines would fill the atlas with numbers that are never seen again.
  lines.forEach((line, row) => [...line].forEach((letter, i) => {
    if (letter === ' ') return
    const g = atlas.get(letter, FONT, dpr, 0xffffffff)
    if (!g) return
    const left = Math.round((x + EDGE + (i + 0.5) * WIDE) * dpr - g.width / 2), top = Math.round((y + EDGE + row * LINE + 13) * dpr) - g.originY
    quads.add(KIND.mask, (left + g.width / 2) / dpr, (top + g.height / 2) / dpr, g.width / 2 / dpr, g.height / 2 / dpr, INK,
      NO_CLIP, 0, 0, 0, 0, 0, INK, 0, [g.u, g.v, g.u + g.width, g.v + g.height])
  }))
}

/** Often enough to follow, and slow enough to read. */
const EVERY = 500

/** Counts frames for `game.showFps`. */
export class Meter {
  private since = 0
  private last = 0
  private frames = 0
  private slowest = 0
  private work = 0
  lines: string[] = ['- fps', 'slowest - ms', 'game - ms']

  /** A frame begins. */
  frame(now: number): void {
    if (this.last) { this.frames++; this.slowest = Math.max(this.slowest, now - this.last) }
    else this.since = now
    this.last = now
    const time = now - this.since
    if (time < EVERY) return
    this.lines = [`${Math.round(this.frames * 1000 / time)} fps`, `slowest ${Math.round(this.slowest)} ms`, `game ${(this.work / this.frames).toFixed(1)} ms`]
    this.since = now
    this.frames = this.slowest = this.work = 0
  }
  /** What the game and the engine needed for it, without waiting for the screen. */
  worked(ms: number): void { this.work += ms }
}
