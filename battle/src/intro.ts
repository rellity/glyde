import { column, ease, Rect, Scene, text, tween, type Script } from 'glyde'
import { web } from 'glyde/web'
import { circle } from './fills'

/** A summoning circle opens behind the name. */
export class Intro extends Scene {
  background = '#121233' as const
  private circle = this.add(new Rect(340, 340, '#ff7a3c00', { scale: 0.2, shader: circle }))

  enter() { this.play(this.show()) }
  private *show(): Script {
    const { circle } = this
    yield [tween(circle, { scale: 1 }, 0.7, ease.out), tween(circle, { fill: '#ff7a3ccc' }, 0.5)]
    yield 0.6
    yield [tween(circle, { scale: 2.4 }, 0.3, ease.in), tween(circle, { fill: '#ff7a3c00' }, 0.3)]
  }

  @web
  ui() {
    return column({ width: 'grow', height: 'grow', align: 'center', justify: 'center' },
      text('Cinderfall', { size: 60, weight: 800, lineHeight: 1.1, color: '#f3f5ff' }))
  }
}
