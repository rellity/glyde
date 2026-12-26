import { column, ease, Scene, text, tween, type Script } from 'glyde'
import { web } from 'glyde/web'
import { glow, jersey, PAINT } from './look'

/** Two eyes in the dark, and a torch that comes too late. The name is in the page before anything has loaded. */
export class Intro extends Scene {
  background = PAINT.night
  assets = [jersey]
  private eyes = [-15, 15].map((x) => this.add(glow(26, '#7fb4ff60', { x, y: -74, z: 1 })))
  private light = this.add(glow(230, '#ffe9a8a0', { x: -900, z: 2 }))

  enter() { this.play(this.show()) }
  private *show(): Script {
    yield 0.35
    yield* this.blink()
    yield 0.25
    yield [tween(this.light, { x: 900 }, 1.1, ease.inOut), this.hide()]
  }
  private *hide(): Script {
    yield 0.32
    yield* this.shut(0)
  }
  private *shut(scale: number): Script { yield this.eyes.map((e) => tween(e, { scale }, 0.07)) }
  private *blink(): Script { yield* this.shut(0); yield* this.shut(1) }

  @web
  ui() {
    return column({ width: 'grow', height: 'grow', align: 'center', justify: 'center', padding: [40, 0, 0, 0] },
      text('Night Shift', { font: jersey, size: 84, lineHeight: 1.1, color: PAINT.gold }))
  }
}
