import { type BodyOptions, Circle, type Group, Physics, Polygon, Rect, Scene, type Pointer, type Spring } from 'glyde'

const stone = [-15, 9, -10, -8, 2, -13, 14, -4, 13, 10]

export class Tumble extends Scene {
  private physics = new Physics({ gravity: { x: 0, y: 900 }, bounds: { left: -170, top: -700, right: 170, bottom: 125 } })
  private loose: Group[] = []
  private spring: Spring | null = null
  /** Shows where it is held. */
  private dot = new Circle(3, '#ff453a', { z: 1 })

  enter() {
    // A tilted plank that never moves.
    const plank = this.add(new Rect(150, 10, '#1428b8', { x: -60, y: 40, rotation: 0.35, radius: 2 }))
    this.physics.add(plank, { width: 150, height: 10, mass: 0, turns: true, friction: 0.6 })
    for (let i = 0; i < 18; i++) {
      const at = { x: (i % 4) * 60 - 90, y: -100 - i * 34, rotation: i }
      if (i % 3 === 0) this.drop(new Polygon(stone, '#7d90ff', at), { points: stone })
      else if (i % 3 === 1) this.drop(new Rect(44, 12, '#ffd60a', { ...at, radius: 2 }), { width: 44, height: 12 })
      else this.drop(new Rect(24, 24, '#ffffff', { ...at, radius: 2 }), { width: 24, height: 24 })
    }
  }

  private drop(thing: Group, form: BodyOptions) {
    this.loose.push(this.add(thing))
    this.physics.add(thing, { ...form, turns: true, friction: 0.6, bounce: 0.1 })
  }

  step(dt: number) { this.physics.step(dt) }

  // Take the nearest one, and drag it with a spring.
  pointerDown({ x, y }: Pointer) {
    this.pointerUp()
    const far = (o: Group) => Math.hypot(o.x - x, o.y - y)
    const held = this.loose.reduce((a, b) => (far(b) < far(a) ? b : a))
    // Where it is held, seen from its own middle.
    const near = far(held) < 24, dx = near ? x - held.x : 0, dy = near ? y - held.y : 0
    const c = Math.cos(held.rotation), s = Math.sin(held.rotation), on = { x: dx * c + dy * s, y: dy * c - dx * s }
    this.spring = this.physics.spring(held, null, { ...on, toX: x, toY: y, length: 0, bounce: 5, damping: 0.8 })
    held.add(Object.assign(this.dot, on))
  }
  pointerMove({ x, y }: Pointer) { if (this.spring) Object.assign(this.spring, { toX: x, toY: y }) }
  pointerUp() {
    this.spring?.remove()
    this.spring = null
    this.dot.remove()
  }
}
