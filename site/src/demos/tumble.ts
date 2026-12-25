import { Body, circle, type Entity, Physics, polygon, rect, Scene, Spring, Transform, type Pointer } from 'glyde'

const stone = [-15, 9, -10, -8, 2, -13, 14, -4, 13, 10]

export class Tumble extends Scene {
  systems = [new Physics({ gravity: { x: 0, y: 900 }, bounds: { left: -170, top: -700, right: 170, bottom: 125 } })]
  private held: Entity | null = null

  enter() {
    // A tilted plank that never moves.
    this.world.spawn(Transform.with({ x: -60, y: 40, rotation: 0.35 }), Body.with({ width: 150, height: 10, mass: 0, turns: true, friction: 0.6 }), rect(150, 10, '#1428b8', { radius: 2 }))
    for (let i = 0; i < 18; i++) this.drop((i % 4) * 60 - 90, -100 - i * 34, i)
  }

  private drop(x: number, y: number, i: number) {
    const at = Transform.with({ x, y, rotation: i }), more = { turns: true, friction: 0.6, bounce: 0.1 }
    if (i % 3 === 0) this.world.spawn(at, Body.with({ points: stone, ...more }), polygon(stone, '#7d90ff'))
    else if (i % 3 === 1) this.world.spawn(at, Body.with({ width: 44, height: 12, ...more }), rect(44, 12, '#ffd60a', { radius: 2 }))
    else this.world.spawn(at, Body.with({ width: 24, height: 24, ...more }), rect(24, 24, '#ffffff', { radius: 2 }))
  }

  // Take the nearest one, and drag it with a spring.
  pointerDown({ x, y }: Pointer) {
    const far = (e: Entity) => Math.hypot(e.get(Transform).x - x, e.get(Transform).y - y)
    const { entities, count } = this.world.query([Transform, Body])
    const all = Array.from({ length: count }, (_, i) => this.world.entity(entities[i])).filter((e) => e.get(Body).mass > 0)
    this.held = all.sort((a, b) => far(a) - far(b))[0]
    const at = this.held.get(Transform), c = Math.cos(at.rotation), s = Math.sin(at.rotation)
    const near = far(this.held) < 24, dx = near ? x - at.x : 0, dy = near ? y - at.y : 0
    this.held.add(Spring.with({ x: dx * c + dy * s, y: dy * c - dx * s, toX: x, toY: y, length: 0, bounce: 5, damping: 0.8 }), circle(3, '#ff453a', { z: 1 }))
  }
  pointerMove({ x, y }: Pointer) { if (this.held) Object.assign(this.held.get(Spring), { toX: x, toY: y }) }
  pointerUp() { this.held?.remove(Spring); this.held = null }
}
