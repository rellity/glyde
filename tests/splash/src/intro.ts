import {
  Animated, animate, box, circle, clip, column, ease, gradient, Label, image, rect, row, Scene, Shape, Sheet, signal, Sprite, text,
  Transform, tween, type Script,
} from 'glyde'
import { web } from 'glyde/web'
import sprites from './sprites.png'

const sheet = new Sheet(sprites, { frameWidth: 16, frameHeight: 16 })

export class Intro extends Scene {
  background = '#182236' as const
  assets = [sheet]
  systems = [animate]
  said = signal('...')
  stars = Array.from({ length: 30 }, () => this.world.spawn(Transform.with({ x: this.world.random() * 600 - 300, y: this.world.random() * 360 - 180 }), circle(1 + this.world.random() * 1.5, '#ffffff99')))
  logo = this.world.spawn(Transform.with({ y: -200 }), rect(70, 70, '#ff7a45', { radius: 35, border: '#ffd0b8', borderWidth: 6, z: 1 }))
  moon = this.world.spawn(Transform.with({ x: 70 }), circle(9, '#ffe08a', { z: 2 }))
  runner = this.world.spawn(Transform.with({ x: -160, y: 90, scale: 3 }), Sprite.with({ sheet, anchorX: 0.3, anchorY: 1, flip: true }), Animated.with({ clip: clip([0, 1, 2, 3], 8) }))
  tinted = this.world.spawn(Transform.with({ x: 160, y: 66, scale: 3 }), Sprite.with({ sheet, frame: 1, tint: 0xccff8080 }))
  name = this.world.spawn(Transform.with({ y: 70 }), Label.with({ text: 'My Studio', size: 34, shadow: 0xff000000, opacity: 0 }))

  enter() {
    this.said.value = 'Loading'
    this.moon.attachTo(this.logo)
    this.play(this.show())
  }
  frame() { this.camera.fit(600, 360) }
  *show(): Script {
    const logo = this.logo.get(Transform)
    yield [
      tween(logo, { y: -30, rotation: Math.PI * 2 }, 0.8, ease.out),
      tween(this.logo.get(Shape), { radius: 14, fill: '#4a7dff' }, 0.8),
      tween(this.runner.get(Transform), { x: 40 }, 1.6, ease.linear),
    ]
    this.said.value = 'Ready'
    yield* tween(this.name.get(Label), { opacity: 1 }, 0.4)
    const flash = this.overlay.spawn(Transform, rect(60, 60, '#ffffff', { z: 9 }))
    yield 0.2
    flash.destroy()
    yield 1
  }
  @web
  ui() {
    return box({ width: '100%', height: '100%', direction: 'stack', padding: 16 }, [
      column({ place: 'top-left', fill: '#ffffff', radius: 10, padding: [8, 14], gap: 4, border: { width: 2, color: '#ff7a45' } }, [
        text('A splash', { size: 18, weight: 700 }), text(this.said, { size: 13, color: '#556' }),
      ]),
      row({ place: 'bottom', width: 'grow', maxWidth: 420, gap: 10, align: 'center', justify: 'between', fill: gradient(0, '#2a3a5c', '#4a7dff'), radius: 8, padding: 10, color: '#fff' }, [
        image(sheet, { width: 32, height: 32 }), text('This one is longer than the space there is for it on a phone, so it wraps', { width: 'grow', size: 13 }), text('v1', { size: 13 }),
      ]),
    ])
  }
}
