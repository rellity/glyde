import { Canvas, column, Drawing, ease, Scene, text, tween, type Script } from 'glyde'
import { web } from 'glyde/web'
import { Roller } from './court'
import { drawRoller, TEAMS } from './look'

/** A roller paints a stripe under the name, which is in the page before anything has loaded. */
export class Intro extends Scene {
  background = '#fffaf0' as const
  private hero = new Roller(0, 0, 0)
  private stripe = new Canvas(1200, 90)
  private picture = this.add(new Drawing((g) => drawRoller(g, this.hero, 0, null, false), { x: -560, y: 90, scale: 2.2, z: 2 }))
  private last = -560
  override enter() {
    this.hero.angle = 0
    this.add(new Drawing((g) => g.image(this.stripe, 0, 0), { y: 90 }))
    this.play(this.show())
  }
  override exit() { this.stripe.free() }
  override step() {
    const { x } = this.picture
    this.hero.rolled = x / 2.2
    this.stripe.draw((g) => g.line([this.last + 600, 45, x + 601, 45], TEAMS[0].color, { width: 52 }))
    this.last = x
  }
  private *show(): Script {
    yield* tween(this.picture, { x: 190 }, 1.1, ease.inOut)
    yield 0.35
  }
  @web
  ui() {
    return column({ width: 'grow', height: 'grow', align: 'center', justify: 'center', padding: [0, 0, 90, 0] },
      text('Spill', { size: 110, weight: 900, lineHeight: 1.1, color: TEAMS[0].color }))
  }
}
