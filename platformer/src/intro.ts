import { column, ease, Particles, Scene, Sprite, text, tween, type Script } from 'glyde'
import { web } from 'glyde/web'
import { fire, FRAME, idle, run, sprites } from './look'

/** The hero runs in and lights a fire. The name is in the page before anything has loaded. */
export class Intro extends Scene {
  background = '#1d2737' as const
  assets = [sprites]
  private glow = this.add(new Particles({ life: [0.4, 1], speed: [8, 60], size: [3, 6], sizeTo: 1, gravity: { x: 0, y: -160 }, colors: ['#fff4d6', '#ffa62b', '#e5483b00'], round: 0, z: 4 }))
  private flame = this.add(new Sprite(sprites, { x: 24, y: -80, scale: 4, frame: FRAME.cold }))
  private hero = this.add(new Sprite(sprites, { x: -260, y: -80, scale: 4, clip: run }))

  enter() { this.play(this.show()) }
  private *show(): Script {
    yield* tween(this.hero, { x: -36 }, 0.7, ease.out)
    this.hero.animation!.clip = idle
    this.flame.play(fire)
    this.glow.burst(24, -80, 24)
    yield 0.9
  }

  @web
  ui() {
    return column({ width: 'grow', height: 'grow', align: 'center', justify: 'center', padding: [40, 0, 0, 0] },
      text('Ember', { size: 72, weight: 800, lineHeight: 1.1, color: '#f6ead2' }))
  }
}
