import { button, Circle, column, Physics, type Pointer, Rect, Scene, signal, text, when } from 'glyde'

export class Tilt extends Scene {
  private physics = new Physics({ gravity: { x: 0, y: 0 }, bounds: { left: -170, top: -160, right: 170, bottom: 160 } })
  private felt = signal<boolean | null>(null)
  private hand = { x: 0, y: 0 }

  enter() {
    for (let i = 0; i < 24; i++) {
      const radius = 9 + i % 3 * 3
      const ball = this.add(new Circle(radius, i % 4 ? '#7d90ff' : '#ffd60a', { x: (i % 6) * 40 - 100, y: Math.floor(i / 6) * 40 - 60 }))
      this.physics.add(ball, { radius, bounce: 0.4 })
    }
    this.physics.add(this.add(new Rect(90, 14, '#ffffff', { radius: 4 })), { width: 90, height: 14, mass: 0 })
  }
  // For everyone without a sensor.
  pointerMove(p: Pointer) { this.hand = { x: p.x / 170, y: p.y / 160 } }

  step(dt: number) {
    const { physics } = this
    physics.step(dt)
    const down = this.felt.value ? this.input.tilt : this.hand
    physics.gravity.x = down.x * 900
    physics.gravity.y = down.y * 900
  }
  ui() {
    // iPhones only ask right after a touch.
    const ask = async () => { this.felt.value = await this.game.feelMotion() }
    return column({ place: 'bottom', padding: 12, gap: 8, color: '#fff' }, [
      when(() => this.felt.value === null, () => button({ padding: [8, 14], radius: 8, fill: '#0b1470' }, () => { void ask() }, 'Use my phone')),
      when(() => this.felt.value === false, () => text('No sensor here. Move the mouse instead.')),
    ])
  }
  exit() { this.game.stopMotion() }
}
