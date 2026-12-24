import { Body, circle, Physics, Scene, Transform, type Pointer } from 'glyde'

export class Balls extends Scene {
  systems = [new Physics({ gravity: { x: 0, y: 700 }, bounds: { left: -170, top: -400, right: 170, bottom: 135 } })]

  enter() {
    // mass: 0 never moves.
    this.world.spawn(Transform.with({ x: -50, y: 40 }), Body.with({ radius: 38, mass: 0 }), circle(38, '#1428b8'))
    this.world.spawn(Transform.with({ x: 75, y: -10 }), Body.with({ radius: 28, mass: 0 }), circle(28, '#1428b8'))
    for (let i = 0; i < 70; i++) this.ball(this.world.random() * 300 - 150, -140 - i * 3)
  }

  ball(x: number, y: number) {
    const radius = 5 + this.world.random() * 9
    this.world.spawn(
      Transform.with({ x, y }),
      Body.with({ radius, mass: radius * radius, bounce: 0.5 }),
      circle(radius, this.world.random() < 0.2 ? '#ffd60a' : '#ffffff'),
    )
  }

  pointerDown(p: Pointer) { for (let i = 0; i < 6; i++) this.ball(p.x + i * 3 - 8, p.y - i * 9) }
}
