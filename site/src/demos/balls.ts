import { Circle, Physics, random, Scene, type Pointer } from 'glyde'

export class Balls extends Scene {
  private physics = new Physics({ gravity: { x: 0, y: 700 }, bounds: { left: -170, top: -400, right: 170, bottom: 135 } })
  private dice = random()

  enter() {
    // mass: 0 never moves.
    this.physics.add(this.add(new Circle(38, '#1428b8', { x: -50, y: 40 })), { radius: 38, mass: 0 })
    this.physics.add(this.add(new Circle(28, '#1428b8', { x: 75, y: -10 })), { radius: 28, mass: 0 })
    for (let i = 0; i < 70; i++) this.ball(this.dice() * 300 - 150, -140 - i * 3)
  }

  ball(x: number, y: number) {
    const radius = 5 + this.dice() * 9
    const ball = this.add(new Circle(radius, this.dice() < 0.2 ? '#ffd60a' : '#ffffff', { x, y }))
    this.physics.add(ball, { radius, mass: radius * radius, bounce: 0.5 })
  }

  step(dt: number) { this.physics.step(dt) }

  pointerDown(p: Pointer) { for (let i = 0; i < 6; i++) this.ball(p.x + i * 3 - 8, p.y - i * 9) }
}
