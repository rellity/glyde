import { Body, circle, Component, Physics, rect, Scene, Shape, Transform, type Pointer } from 'glyde'

const Thing = new Component({})
const Scale = new Component({ load: 0 })

export class Crates extends Scene {
  private scale = this.world.spawn(Transform.with({ y: 90 }), Body.with({ width: 120, height: 50, mass: 0, sensor: true }), rect(120, 50, '#ffffff22', { radius: 4 }), Scale)

  systems = [new Physics({ gravity: { x: 0, y: 900 }, bounds: { left: -170, top: -600, right: 170, bottom: 115 } })
    // The plate glows while something is on it.
    .touch(Scale, Thing, (scale) => { scale.get(Scale).load++ })
    .part(Scale, Thing, (scale) => { scale.get(Scale).load-- })]

  enter() {
    this.world.spawn(Transform.with({ x: -110, y: 10 }), Body.with({ width: 90, height: 12, mass: 0 }), rect(90, 12, '#1428b8'))
    // One way: things fall onto it, and can be thrown through it from below.
    this.world.spawn(Transform.with({ x: 110, y: 10 }), Body.with({ width: 90, height: 6, mass: 0, oneWay: true }), rect(90, 6, '#7d90ff'))
    for (let i = 0; i < 16; i++) this.drop((i % 4) * 70 - 105 + this.world.random() * 24, -140 - i * 30)
  }

  step() { this.scale.get(Shape).fill = this.scale.get(Scale).load ? 0x990ad6ff : 0x22ffffff }

  private drop(x: number, y: number) {
    const { world } = this
    const size = 16 + world.random() * 16
    if (world.random() < 0.3) world.spawn(Transform.with({ x, y }), Body.with({ radius: size / 2, bounce: 0.5 }), circle(size / 2, '#ffd60a'), Thing)
    else world.spawn(Transform.with({ x, y }), Body.with({ width: size, height: size, friction: 0.5, bounce: 0.1 }), rect(size, size, '#ffffff', { radius: 2 }), Thing)
  }

  pointerDown(p: Pointer) { this.drop(p.x, p.y) }
}
