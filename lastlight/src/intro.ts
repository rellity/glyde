import { column, ease, rect, Scene, Shape, text, Transform, tween, type Child, type Script } from 'glyde'
import { web } from 'glyde/web'
import { beamValue, SEA, sea } from './fills'
import { title } from './ui'

const Name = (below: Child = null) =>
  column({ width: 'grow', height: 'grow', align: 'center', justify: 'center', gap: 10 }, [text('Last Light', [title, { size: 64 }]), below])

/** Browsers have files to wait for, so they say so. */
const page = () => Name(text('Lighting the lamp', { size: 17, color: '#f7ebcfb8' }))

/** The lamp comes on, and its beam passes over the sea. */
export class Intro extends Scene {
  background = '#04100f' as const
  private light = { bright: 0, angle: 2.85 }
  // Below the name, so that this stays readable.
  private water = this.world.spawn(Transform.with({ y: 210 }), rect(SEA, SEA, '#ffe2a000', { shader: sea, z: -10 }))

  enter() { this.play(this.show()) }
  private *show(): Script {
    yield [tween(this.light, { bright: 1 }, 0.5), tween(this.light, { angle: 0.29 }, 1.7, ease.inOut)]
    yield 0.2
  }
  step() {
    const look = this.water.get(Shape)
    look.value = beamValue(this.light.angle, 0.32)
    look.fill = ((look.fill & 0xffffff) | (Math.round(this.light.bright * 255) << 24)) >>> 0
  }

  @web(page)
  ui() { return Name() }
}
