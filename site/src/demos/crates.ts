import { Circle, Physics, random, Rect, Scene, type Pointer } from 'glyde'

export class Crates extends Scene {
  private plate = this.add(new Rect(120, 50, '#ffffff22', { y: 90, radius: 4 }))
  /** How many things are on the plate. */
  private load = 0
  private dice = random()

  private physics = new Physics({ gravity: { x: 0, y: 900 }, bounds: { left: -170, top: -600, right: 170, bottom: 115 } })
    // Whatever it is that touches the plate.
    .touch(this.plate, () => true, () => { this.load++ })
    .part(this.plate, () => true, () => { this.load-- })

  enter() {
    const { physics } = this
    physics.add(this.plate, { width: 120, height: 50, mass: 0, sensor: true })
    physics.add(this.add(new Rect(90, 12, '#1428b8', { x: -110, y: 10 })), { width: 90, height: 12, mass: 0 })
    // One way: things fall onto it, and can be thrown through it from below.
    physics.add(this.add(new Rect(90, 6, '#7d90ff', { x: 110, y: 10 })), { width: 90, height: 6, mass: 0, oneWay: true })
    for (let i = 0; i < 16; i++) this.drop((i % 4) * 70 - 105 + this.dice() * 24, -140 - i * 30)
  }

  step(dt: number) {
    this.physics.step(dt)
    // It glows while something is on it.
    this.plate.fill = this.load ? '#ffd60a99' : '#ffffff22'
  }

  private drop(x: number, y: number) {
    const size = 16 + this.dice() * 16
    if (this.dice() < 0.3) this.physics.add(this.add(new Circle(size / 2, '#ffd60a', { x, y })), { radius: size / 2, bounce: 0.5 })
    else this.physics.add(this.add(new Rect(size, size, '#ffffff', { x, y, radius: 2 })), { width: size, height: size, friction: 0.5, bounce: 0.1 })
  }

  pointerDown(p: Pointer) { this.drop(p.x, p.y) }
}
