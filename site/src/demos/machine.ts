import { Body, Gear, Ground, Hinge, line, type Pen, Physics, polygon, Pulley, rect, Scene, Slider, Transform, type Pointer } from 'glyde'

/** The outline of a wheel with teeth. */
const teeth = (radius: number, count: number) => Array.from({ length: count * 4 }, (_, i) => {
  const a = (i + 0.5) / count / 4 * Math.PI * 2, r = radius + (i % 4 < 2 ? 3 : -3)
  return [Math.cos(a) * r, Math.sin(a) * r]
}).flat()

export class Machine extends Scene {
  systems = [new Physics()]
  private disc = (x: number, y: number, radius: number, count: number, color: `#${string}`) => this.world.spawn(
    Transform.with({ x, y }), Body.with({ radius, turns: true, hits: 0 }), Hinge, polygon(teeth(radius, count), color),
  )
  // The big one has a motor, and turns the small one.
  private big = this.disc(-150, 60, 36, 18, '#7d90ff')
  private small = this.disc(-96, 60, 18, 9, '#ffd60a')
  private lift = this.world.spawn(Transform.with({ x: 0, y: 105 }), Body.with({ width: 70, height: 8, turns: true, friction: 1 }), rect(70, 8, '#ffffff', { radius: 2 }))
  private bucket = this.world.spawn(Transform.with({ x: 95, y: 60 }), Body.with({ width: 30, height: 24, mass: 2 }), rect(30, 24, '#ffd60a', { radius: 3 }))
  private stone = this.world.spawn(Transform.with({ x: 160, y: -20 }), Body.with({ width: 26, height: 26, mass: 1 }), rect(26, 26, '#7d90ff', { radius: 3 }))

  enter() {
    this.big.get(Hinge).torque = 1e6
    this.small.add(Gear.with({ to: this.big, ratio: 2, toX: 0, toY: 0 }))
    this.lift.add(Slider.with({ angle: -Math.PI / 2, min: 0, max: 150, force: 20000 }))
    this.bucket.add(Pulley.with({ to: this.stone, y: -12, toY: -13, rollX: 95, rollY: -110, toRollX: 160, toRollY: -110 }))
    for (let i = 0; i < 3; i++) this.world.spawn(Transform.with({ x: i * 18 - 18, y: 90 }), Body.with({ width: 14, height: 14, turns: true, friction: 1 }), rect(14, 14, '#ff8a3c', { radius: 2 }))
    this.world.spawn(Transform, Ground.with({ points: [-190, 125, 190, 125] }), line([-190, 125, 190, 125], '#7d90ff', { width: 2 }))
  }

  private up = false
  step() {
    this.lift.get(Slider).speed = this.up ? 70 : -70
    this.big.get(Hinge).speed = this.up ? 2 : -2
    // More weight, and the bucket goes down.
    this.bucket.get(Body).mass = this.up ? 2 : 0.5
  }
  pointerDown(p: Pointer) { void p; this.up = true }
  pointerUp() { this.up = false }

  draw(g: Pen) {
    for (const e of [this.big, this.small]) g.circle(e.get(Transform).x, e.get(Transform).y, 4, '#0b1470')
    const a = this.bucket.get(Transform), b = this.stone.get(Transform)
    g.line([a.x, a.y - 12, 95, -110, 160, -110, b.x, b.y - 13], '#ffffff', { width: 1.5 })
    g.circle(95, -110, 4, '#ffffff')
    g.circle(160, -110, 4, '#ffffff')
  }
}
