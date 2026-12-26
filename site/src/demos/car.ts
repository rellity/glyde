import { Circle, Physics, Polygon, Rect, Scene, type Wheel } from 'glyde'

// Hills to the left and right of a gap, in which a bridge hangs.
const hill = (from: number, to: number) => {
  const out: number[] = []
  for (let x = from; x <= to; x += 10) out.push(x, 40 + (Math.cos(x / 60) - 1) * 14 * Math.min(1, Math.abs(x) / 200))
  return out
}
const shape = [-34, 6, -34, -6, -14, -8, -8, -20, 12, -20, 20, -6, 34, -2, 34, 6]
const tough = { turns: true, friction: 1, bounce: 0 }

export class Car extends Scene {
  actions = { back: ['ArrowLeft', 'KeyA'], gas: ['ArrowRight', 'KeyD'] }
  private physics = new Physics({ gravity: { x: 0, y: 900 }, substeps: 6 })
  private car = this.add(new Polygon(shape, '#ffd60a', { x: -200, y: -10, z: 1 }))
  private wheels: Wheel[] = []
  private way = 0

  enter() {
    const { physics, car } = this
    physics.add(car, { points: shape, mass: 5, centerY: 6, ...tough })
    for (const x of [-20, 21]) {
      const wheel = this.add(new Circle(10, '#ffffff', { x: x - 200, z: 1 }))
      wheel.add(new Circle(2.5, '#0a1a8c', { x: 5 }))
      physics.add(wheel, { radius: 10, ...tough })
      this.wheels.push(physics.wheel(wheel, car, { bounce: 4, travel: 7 }))
    }
    for (const points of [hill(-700, -70), hill(70, 700)]) {
      physics.ground(points)
      this.add(new Polygon(points, '#1428b8', { to: '#0a1466', deep: 200 }))
    }
    // Each plank hangs on the one before it, and both ends of the bridge on the world.
    let last: Rect | null = null
    for (let i = 0; i < 9; i++) {
      const plank: Rect = this.add(new Rect(17, 4, '#7d90ff', { x: i * 16 - 64, y: 42, radius: 2 }))
      physics.add(plank, { width: 16, height: 4, ...tough })
      physics.hinge(plank, last, { x: -8 })
      last = plank
    }
    physics.hinge(last!, null, { x: 8 })
    this.camera.limits = { left: -600, top: -400, right: 600, bottom: 400 }
    this.camera.follow(car, { ahead: 0.3 })
  }

  step(dt: number) {
    this.physics.step(dt)
    const way = this.input.axis('back', 'gas') || this.way
    for (const wheel of this.wheels) {
      wheel.speed = way * 26
      wheel.force = way ? 1500 : 100
    }
  }
  pointerDown(p: { x: number }) { this.way = p.x > this.car.x ? 1 : -1 }
  pointerUp() { this.way = 0 }
}
