import { column, ease, rect, Scene, Shape, text, Transform, tween, type Script } from 'glyde'
import { web } from 'glyde/web'
import { circle } from './fills'

/** A summoning circle opens behind the name. */
export class Intro extends Scene {
  background = '#121233' as const
  private circle = this.world.spawn(Transform.with({ scale: 0.2 }), rect(340, 340, '#ff7a3c00', { shader: circle }))

  enter() { this.play(this.show()) }
  private *show(): Script {
    const at = this.circle.get(Transform), look = this.circle.get(Shape)
    yield [tween(at, { scale: 1 }, 0.7, ease.out), tween(look, { fill: '#ff7a3ccc' }, 0.5)]
    yield 0.6
    yield [tween(at, { scale: 2.4 }, 0.3, ease.in), tween(look, { fill: '#ff7a3c00' }, 0.3)]
  }

  @web
  ui() {
    return column({ width: 'grow', height: 'grow', align: 'center', justify: 'center' },
      text('Cinderfall', { size: 60, weight: 800, lineHeight: 1.1, color: '#f3f5ff' }))
  }
}
