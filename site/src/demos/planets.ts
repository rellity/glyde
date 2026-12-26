import { Circle, Scene } from 'glyde'

export class Planets extends Scene {
  private sun = this.add(new Circle(30, '#ffd60a'))
  // It is in the sun, so when that turns, it is carried around.
  private earth = this.sun.add(new Circle(14, '#ffffff', { x: 95 }))

  enter() {
    this.earth.add(new Circle(5, '#8fa2ff', { x: 28 }))
    this.sun.add(new Circle(8, '#ff8a7a', { x: -55 }))
  }

  step(dt: number) {
    this.sun.rotation += 0.5 * dt
    this.earth.rotation += 1.6 * dt
  }
}
