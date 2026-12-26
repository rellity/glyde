import { alpha, column, ease, Scene, text, tween, type Pen, type Script } from 'glyde'
import { web } from 'glyde/web'

/** A light goes on in the dark, over the name. */
export class Intro extends Scene {
  background = '#15110f' as const
  private light = { on: 0 }
  enter() { this.play(this.show()) }
  private *show(): Script {
    for (const [to, seconds] of [[0.7, 0.05], [0.1, 0.09], [0.9, 0.05], [0.3, 0.12]]) { yield* tween(this.light, { on: to }, seconds); yield seconds }
    yield* tween(this.light, { on: 1 }, 0.4, ease.out)
    yield 0.5
  }
  draw(g: Pen) {
    const { on } = this.light, y = -150
    g.line([0, -900, 0, y], '#3a302a', { width: 4 }); g.polygon([-44, y + 34, -20, y, 20, y, 44, y + 34], '#4a6a5a')
    g.polygon([-40, y + 34, 40, y + 34, 330, 420, -330, 420], alpha('#f2a93b', on * 0.13), { to: alpha('#f2a93b', 0) })
    g.circle(0, y + 36, 13, alpha('#fff3c4', 0.15 + on * 0.85)); g.blend('add', (g) => { g.circle(0, y + 36, 34, alpha('#ffb85a', on * 0.25)); g.circle(0, y + 36, 70, alpha('#ffb85a', on * 0.12)) })
  }
  @web
  ui() {
    return column({ width: 'grow', height: 'grow', align: 'center', justify: 'center', padding: [40, 0, 0, 0] }, text('Last Stop', { size: 64, weight: 900, lineHeight: 1.1, letterSpacing: -1, color: '#f2a93b' }))
  }
}
