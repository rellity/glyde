import { Body, button, circle, column, Physics, type Pointer, rect, Scene, signal, text, Transform, when } from 'glyde'

export class Tilt extends Scene {
  physics = new Physics({ gravity: { x: 0, y: 0 }, bounds: { left: -170, top: -160, right: 170, bottom: 160 } })
  systems = [this.physics]
  private felt = signal<boolean | null>(null)
  private hand = { x: 0, y: 0 }

  enter() {
    for (let i = 0; i < 24; i++) this.world.spawn(Transform.with({ x: (i % 6) * 40 - 100, y: Math.floor(i / 6) * 40 - 60 }), Body.with({ radius: 9 + i % 3 * 3, bounce: 0.4 }), circle(9 + i % 3 * 3, i % 4 ? '#7d90ff' : '#ffd60a'))
    this.world.spawn(Transform, Body.with({ width: 90, height: 14, mass: 0 }), rect(90, 14, '#ffffff', { radius: 4 }))
  }
  // For everyone without a sensor.
  pointerMove(p: Pointer) { this.hand = { x: p.x / 170, y: p.y / 160 } }

  step() {
    const down = this.felt.value ? this.input.tilt : this.hand
    Object.assign(this.physics.gravity, { x: down.x * 900, y: down.y * 900 })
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
