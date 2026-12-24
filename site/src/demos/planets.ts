import { circle, Component, Scene, System, Transform, type Entity } from 'glyde'

const Turn = new Component({ speed: 1 })
const turn = new System([Transform, Turn], (at, { speed }, { dt }) => { at.rotation += speed * dt })

export class Planets extends Scene {
  systems = [turn]

  enter() {
    const sun = this.world.spawn(Transform, Turn.with({ speed: 0.5 }), circle(30, '#ffd60a'))
    const earth = this.orbit(sun, 95, 14, '#ffffff', 1.6)
    this.orbit(earth, 28, 5, '#8fa2ff', 0)
    this.orbit(sun, -55, 8, '#ff8a7a', 0)
  }

  /** A child, so turning the parent carries it around. */
  private orbit(parent: Entity, x: number, radius: number, color: `#${string}`, speed: number): Entity {
    return parent.spawn(Transform.with({ x }), Turn.with({ speed }), circle(radius, color))
  }
}
