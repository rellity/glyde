import { circle, column, ease, Scene, text, Transform, tween, type Script } from 'glyde'
import { web } from 'glyde/web'
import { jersey, PAINT } from './look'

/** A few flakes fall past the name. It is in the page before anything has loaded. */
export class Intro extends Scene {
  background = PAINT.night
  assets = [jersey]
  private flakes = Array.from({ length: 26 }, (_, i) => this.world.spawn(Transform.with({ x: (i * 97 % 520) - 260, y: -420 - (i * 61 % 300) }), circle(1.5 + i % 3, '#f4ecdc', { z: 1 })))

  enter() { this.play(this.show()) }
  private *show(): Script {
    yield this.flakes.map((f, i) => { const at = f.get(Transform); return tween(at, { y: at.y + 1000, x: at.x + 40 + i % 5 * 12 }, 1.7 + i % 4 * 0.12, ease.linear) })
  }

  @web
  ui() {
    return column({ width: 'grow', height: 'grow', align: 'center', justify: 'center', gap: 6 }, [
      text('First Snow', { font: jersey, size: 84, lineHeight: 1.1, color: PAINT.gold }),
      text('in four days', { font: jersey, size: 28, lineHeight: 1.1, color: PAINT.dim }),
    ])
  }
}
