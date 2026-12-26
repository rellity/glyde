import { Circle, clip, ease, Label, random, Rect, Scene, Sheet, signal, Sprite, text, tween, type Script } from 'glyde'
import { web } from 'glyde/web'
import { page } from './page'
import sprites from './sprites.png'

export const sheet = new Sheet(sprites, { frameWidth: 16, frameHeight: 16 })

export class Intro extends Scene {
  background = '#182236' as const
  assets = [sheet]
  private dice = random()
  said = signal('...')
  stars = Array.from({ length: 30 }, () => {
    const x = this.dice() * 600 - 300, y = this.dice() * 360 - 180
    return this.add(new Circle(1 + this.dice() * 1.5, '#ffffff99', { x, y }))
  })
  logo = this.add(new Rect(70, 70, '#ff7a45', { y: -200, radius: 35, border: '#ffd0b8', borderWidth: 6, z: 1 }))
  moon = this.logo.add(new Circle(9, '#ffe08a', { x: 70, z: 1 }))
  runner = this.add(new Sprite(sheet, { x: -160, y: 90, scale: 3, anchorX: 0.3, anchorY: 1, flip: true, clip: clip([0, 1, 2, 3], 8) }))
  tinted = this.add(new Sprite(sheet, { x: 160, y: 66, scale: 3, frame: 1, tint: 0xccff8080 }))
  name = this.add(new Label('My Studio', { y: 70, size: 34, shadow: '#000', opacity: 0 }))

  enter() {
    this.said.value = 'Loading'
    this.play(this.show())
  }
  frame() { this.camera.fit(600, 360) }
  *show(): Script {
    yield [
      tween(this.logo, { y: -30, rotation: Math.PI * 2 }, 0.8, ease.out),
      tween(this.logo, { radius: 14, fill: '#4a7dff' }, 0.8),
      tween(this.runner, { x: 40 }, 1.6, ease.linear),
    ]
    this.said.value = 'Ready'
    yield* tween(this.name, { opacity: 1 }, 0.4)
    const flash = this.overlay.add(new Rect(60, 60, '#ffffff', { z: 9 }))
    yield 0.2
    flash.remove()
    yield 1
  }
  @web(page)
  ui() { return text('For native builds', { size: 20, color: '#fff' }) }
}
