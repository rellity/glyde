import { type BodyOptions, Line, type Pen, Physics, Polygon, Rect, Scene } from 'glyde'

type Hex = `#${string}`
/** The outline of a wheel with teeth. */
const teeth = (radius: number, count: number) => Array.from({ length: count * 4 }, (_, i) => {
  const a = (i + 0.5) / count / 4 * Math.PI * 2, r = radius + (i % 4 < 2 ? 3 : -3)
  return [Math.cos(a) * r, Math.sin(a) * r]
}).flat()

export class Machine extends Scene {
  private physics = new Physics()
  private big = this.disc(-150, 60, 36, 18, '#7d90ff')
  private small = this.disc(-96, 60, 18, 9, '#ffd60a')
  private lift = this.block(0, 105, 70, 8, 2, '#ffffff', { turns: true, friction: 1 })
  private bucket = this.block(95, 60, 30, 24, 3, '#ffd60a', { mass: 2 })
  private stone = this.block(160, -20, 26, 26, 3, '#7d90ff')

  // The big wheel has a motor, and turns the small one.
  private motor = this.physics.hinge(this.big, null, { torque: 1e6 })
  private slider = this.physics.slider(this.lift, null, { angle: -Math.PI / 2, min: 0, max: 150, force: 20000 })
  private up = false

  enter() {
    const { physics } = this
    physics.hinge(this.small)
    physics.gear(this.small, this.big, { ratio: 2 })
    physics.pulley(this.bucket, this.stone, { y: -12, toY: -13, rollX: 95, rollY: -110, toRollX: 160, toRollY: -110 })
    for (let i = 0; i < 3; i++) this.block(i * 18 - 18, 90, 14, 14, 2, '#ff8a3c', { turns: true, friction: 1 })
    physics.ground([-190, 125, 190, 125])
    this.add(new Line([-190, 125, 190, 125], '#7d90ff', { width: 2 }))
  }

  private disc(x: number, y: number, radius: number, count: number, color: Hex) {
    const disc = this.add(new Polygon(teeth(radius, count), color, { x, y }))
    this.physics.add(disc, { radius, turns: true, hits: 0 })
    return disc
  }
  private block(x: number, y: number, width: number, height: number, radius: number, color: Hex, more?: BodyOptions) {
    const block = this.add(new Rect(width, height, color, { x, y, radius }))
    this.physics.add(block, { width, height, ...more })
    return block
  }

  step(dt: number) {
    this.physics.step(dt)
    this.slider.speed = this.up ? 70 : -70
    this.motor.speed = this.up ? 2 : -2
    // More weight, and the bucket goes down.
    this.physics.bodyOf(this.bucket)!.mass = this.up ? 2 : 0.5
  }
  pointerDown() { this.up = true }
  pointerUp() { this.up = false }

  draw(g: Pen) {
    const { big, small, bucket, stone } = this
    for (const { x, y } of [big, small]) g.circle(x, y, 4, '#0b1470')
    g.line([bucket.x, bucket.y - 12, 95, -110, 160, -110, stone.x, stone.y - 13], '#ffffff', { width: 1.5 })
    g.circle(95, -110, 4, '#ffffff')
    g.circle(160, -110, 4, '#ffffff')
  }
}
