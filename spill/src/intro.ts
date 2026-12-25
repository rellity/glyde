import { Canvas, column, Drawn, ease, Scene, text, Transform, tween, type Script } from 'glyde'
import { web } from 'glyde/web'
import { Roller } from './court'
import { drawRoller, TEAMS } from './look'

/** A roller paints a stripe under the name, which is in the page before anything has loaded. */
export class Intro extends Scene {
  background = '#fffaf0' as const
  private hero = new Roller(0, 0, 0)
  private stripe = new Canvas(1200, 90)
  private at = this.world.spawn(Transform.with({ x: -560, y: 90 }), Drawn.with({ z: 2, draw: (g) => g.at({ scale: 2.2 }, () => drawRoller(g, this.hero, 0, null, false)) }))
  private last = -560
  override enter() {
    this.hero.angle = 0
    this.world.spawn(Transform.with({ y: 90 }), Drawn.with({ draw: (g) => g.image(this.stripe, 0, 0) }))
    this.play(this.show())
  }
  override exit() { this.stripe.free() }
  override step() {
    const { x } = this.at.get(Transform)
    this.hero.rolled = x / 2.2
    this.stripe.draw((g) => g.line([this.last + 600, 45, x + 601, 45], TEAMS[0].color, { width: 52 }))
    this.last = x
  }
  private *show(): Script {
    yield* tween(this.at.get(Transform), { x: 190 }, 1.1, ease.inOut)
    yield 0.35
  }
  @web
  ui() {
    return column({ width: 'grow', height: 'grow', align: 'center', justify: 'center', padding: [0, 0, 90, 0] },
      text('Spill', { size: 110, weight: 900, lineHeight: 1.1, color: TEAMS[0].color }))
  }
}
