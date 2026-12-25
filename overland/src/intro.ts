import { circle, column, ease, polygon, rect, Scene, text, Transform, tween, type Script } from 'glyde'
import { web } from 'glyde/web'
import { INK, PAPER, RED } from './look'

/** The truck drives in under the name, which is in the page before anything has loaded. */
export class Intro extends Scene {
  background = PAPER
  private truck = this.world.spawn(Transform.with({ x: -900, y: 40, scale: 1.6 }))
  enter() {
    const { truck } = this
    truck.spawn(Transform, polygon([-62, -7, 62, -7, 62, 5, -62, 5], '#5b5168'))
    truck.spawn(Transform, polygon([19, -7, 19, -50, 42, -50, 55, -28, 62, -25, 62, -7], RED))
    truck.spawn(Transform, polygon([25, -29, 25, -45, 40, -45, 49, -29], '#bfe6ee'))
    truck.spawn(Transform.with({ x: -60, y: -17 }), rect(5, 20, '#b98555'))
    for (const [x, y] of [[-42, -18], [-18, -18], [5, -18], [-30, -40], [-6, -40]]) truck.spawn(Transform.with({ x, y }), rect(23, 21, '#d9a566', { border: '#8a5a35', borderWidth: 2 }))
    for (const x of [-38, 41]) { truck.spawn(Transform.with({ x, y: 15 }), circle(15, INK)); truck.spawn(Transform.with({ x, y: 15 }), circle(8, '#d8d2dc')) }
    this.world.spawn(Transform.with({ y: 90 }), rect(4000, 4, INK))
    this.play(this.show())
  }
  private *show(): Script {
    yield* tween(this.truck.get(Transform), { x: 0 }, 0.9, ease.out)
    yield 0.6
  }
  @web
  ui() {
    return column({ width: 'grow', height: 'grow', align: 'center', justify: 'center', padding: [0, 0, 220, 0] },
      text('Overland', { size: 72, weight: 900, lineHeight: 1.1, color: RED }))
  }
}
