import { circle, column, ease, Scene, text, Transform, tween, type Script } from 'glyde'
import { web } from 'glyde/web'
import { glow, jersey, PAINT } from './look'

/** Two eyes in the dark, and a torch that comes too late. The name is in the page before anything has loaded. */
export class Intro extends Scene {
  background = PAINT.night
  assets = [jersey]
  private eyes = [-15, 15].map((x) => this.world.spawn(Transform.with({ x, y: -74 }), circle(7, '#f3f1e6'), glow(26, '#7fb4ff60', 1)))
  private light = this.world.spawn(Transform.with({ x: -900, y: 0 }), glow(230, '#ffe9a8a0', 2))

  enter() { this.play(this.show()) }
  private *show(): Script {
    yield 0.35
    yield* this.blink()
    yield 0.25
    yield [tween(this.light.get(Transform), { x: 900 }, 1.1, ease.inOut), this.hide()]
  }
  private *hide(): Script {
    yield 0.32
    yield* this.shut(0)
  }
  private *shut(scale: number): Script { yield this.eyes.map((e) => tween(e.get(Transform), { scale }, 0.07)) }
  private *blink(): Script { yield* this.shut(0); yield* this.shut(1) }

  @web
  ui() {
    return column({ width: 'grow', height: 'grow', align: 'center', justify: 'center', padding: [40, 0, 0, 0] },
      text('Night Shift', { font: jersey, size: 84, lineHeight: 1.1, color: PAINT.gold }))
  }
}
