import { Label, Rect, Scene } from 'glyde'

export class Hello extends Scene {
  private box = this.add(new Rect(120, 120, '#ffd60a', { radius: 14 }))
  private words = this.add(new Label('Hello', { size: 28, color: '#0b1240' }))

  step(dt: number) { this.box.rotation += dt }
}
