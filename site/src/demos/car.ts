import { Body, circle, type Entity, Ground, Hinge, Physics, polygon, rect, Scene, Transform, Wheel } from 'glyde'

// Hills to the left and right of a gap, in which a bridge hangs.
const hill = (from: number, to: number) => {
  const out: number[] = []
  for (let x = from; x <= to; x += 10) out.push(x, 40 + (Math.cos(x / 60) - 1) * 14 * Math.min(1, Math.abs(x) / 200))
  return out
}
const shape = [-34, 6, -34, -6, -14, -8, -8, -20, 12, -20, 20, -6, 34, -2, 34, 6]
const tough = { turns: true, friction: 1, bounce: 0 }

export class Car extends Scene {
  systems = [new Physics({ gravity: { x: 0, y: 900 }, substeps: 6 })]
  actions = { back: ['ArrowLeft', 'KeyA'], gas: ['ArrowRight', 'KeyD'] }
  private way = 0

  car = this.world.spawn(Transform.with({ x: -200, y: -10 }), Body.with({ points: shape, mass: 5, centerY: 6, ...tough }), polygon(shape, '#ffd60a', { z: 1 }))
  wheels = [-20, 21].map((x) => {
    const wheel = this.world.spawn(Transform.with({ x: x - 200 }), Body.with({ radius: 10, ...tough }), circle(10, '#ffffff', { z: 2 }), Wheel.with({ to: this.car, bounce: 4, travel: 7 }))
    wheel.spawn(Transform.with({ x: 5 }), circle(2.5, '#0a1a8c', { z: 3 }))
    return wheel
  })

  enter() {
    for (const points of [hill(-700, -70), hill(70, 700)]) {
      this.world.spawn(Transform, Ground.with({ points }), polygon(points, '#1428b8', { to: '#0a1466', deep: 200 }))
    }
    let last: Entity | null = null
    for (let i = 0; i < 9; i++) {
      const plank = this.world.spawn(Transform.with({ x: i * 16 - 64, y: 42 }), Body.with({ width: 16, height: 4, ...tough }), rect(17, 4, '#7d90ff', { radius: 2 }))
      plank.add(Hinge.with({ to: last, x: -8 }))
      last = plank
    }
    // The end of the last one hangs on the world, too.
    this.world.spawn(Hinge.with({ from: last, x: 8 }))
    this.camera.limits = { left: -600, top: -400, right: 600, bottom: 400 }
    this.camera.follow(this.car, { ahead: 0.3 })
  }

  step() {
    const way = this.input.axis('back', 'gas') || this.way
    for (const wheel of this.wheels) Object.assign(wheel.get(Wheel), { speed: way * 26, force: way ? 1500 : 100 })
  }
  pointerDown(p: { x: number }) { this.way = p.x > this.car.get(Transform).x ? 1 : -1 }
  pointerUp() { this.way = 0 }
}
