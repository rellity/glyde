import { alpha, color, type ColorInput } from '../core/color'
import { clamp } from '../core/math'
import type { Atlas } from '../gpu/atlas'
import { KIND, NO_CLIP, Quads } from '../gpu/quads'
import { inkOn, PLAYED, SIZE, TIME, WORD, type Splash } from '../splash'
import { DEFAULT_FONT } from '../ui/layout'
import { measure } from '../ui/text'

const soft = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)
const part = (t: number, from: number, length: number) => clamp((t - from) / length)

/** The same splash as in tool/splash.ts, drawn by the engine. */
export class DrawnSplash implements Splash {
  private begun = 0
  private leaving = 0
  private quads = new Quads()
  private resolve = () => {}
  private seen = new Promise<void>((resolve) => { this.resolve = resolve })
  constructor(private ground: ColorInput) {}

  played(): Promise<void> { return this.seen }
  skip(): void { this.resolve() }
  leave(): void { this.leaving = performance.now() }

  /** Null once it is gone. */
  draw(atlas: Atlas, width: number, height: number, dpr: number): Quads | null {
    const now = performance.now()
    this.begun ||= now
    const t = (now - this.begun) / 1000
    if (t >= PLAYED) this.resolve()
    const shown = this.leaving ? 1 - (now - this.leaving) / 1000 / TIME.fade : 1
    if (shown <= 0) return null
    const { quads } = this
    quads.clear()
    const font = { ...DEFAULT_FONT, size: Math.min(SIZE.font, width / dpr * 0.15), weight: SIZE.weight, spacing: 0 }
    font.spacing = SIZE.spacing * font.size
    const size = font.size * dpr
    const word = measure().width(WORD, font) * dpr, mark = SIZE.mark * size, gap = SIZE.gap * size
    const go = soft(part(t, TIME.still, TIME.roll))
    // The logo is always in the middle, and gets wider as the word comes out.
    const x = width / 2 - (gap + word) / 2 * go, y = height / 2
    const ink = alpha(inkOn(this.ground), shown)
    const turn = (1 - go) * Math.PI * 2
    const corner = 0.5 + (SIZE.corner - 0.5) * soft(part(t, TIME.square.from, TIME.square.for))
    quads.add(KIND.shape, width / 2, height / 2, width / 2, height / 2, alpha(color(this.ground), shown))
    const g = go > 0 ? atlas.get(WORD, font, dpr, 0xffffffff) : null
    if (g) {
      const left = Math.round(x + mark / 2 + gap - (1 - go) * (word + gap + mark / 2)) - g.originX, top = Math.round(y + mark / 2) - g.originY
      quads.add(KIND.mask, left + g.width / 2, top + g.height / 2, g.width / 2, g.height / 2, ink, [x, 0, width, height], 0, 0, 0, 0, 0, ink, 0,
        [g.u, g.v, g.u + g.width, g.v + g.height])
    }
    const ring = SIZE.ring * size
    // Not while it fades, or it would show against the game.
    if (!this.leaving) quads.add(KIND.shape, x, y, mark / 2 + ring, mark / 2 + ring, color(this.ground), NO_CLIP, mark * corner + ring, 0, 0, turn)
    quads.add(KIND.shape, x, y, mark / 2, mark / 2, ink, NO_CLIP, mark * corner, 0, 0, turn)
    const dot = Math.min(part(go, 0, 0.15), 1 - part(go, 0.6, 0.4)) * shown
    const r = mark * SIZE.dot / 2, far = mark * SIZE.dotAt
    if (dot > 0) quads.add(KIND.shape, x + Math.sin(turn) * far, y - Math.cos(turn) * far, r, r, alpha(this.ground, dot), NO_CLIP, r)
    return quads
  }
}
