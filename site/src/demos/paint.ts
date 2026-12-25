import { Canvas, circle, grid, hsl, Mesh, Scene, Sprite, Transform, type Pen, type Pointer } from 'glyde'

/** What is painted stays on a canvas, which is the picture of a sprite and of the flag. */
export class Paint extends Scene {
  background = '#e9e4d8' as const
  floor = new Canvas(400, 400)
  flag = this.world.spawn(Transform.with({ x: -80, y: -150, scale: 0.4 }), Mesh.with({ sheet: this.floor }))
  ball = this.world.spawn(Transform, circle(9, '#1d2737', { z: 2 }))
  time = 0
  target = { x: 0, y: 0 }
  hue = 0

  override enter() {
    this.floor.clear('#ffffff')
    this.world.spawn(Transform.with({ y: 60, scale: 0.6 }), Sprite.with({ sheet: this.floor, z: -1 }))
  }
  override pointerMove(p: Pointer) { this.target = p }
  override pointerDown(p: Pointer) { this.target = p; this.hue += 70 }

  override step(dt: number) {
    const at = this.ball.get(Transform), { x, y } = at
    this.time += dt
    at.x += (this.target.x - x) * dt * 5
    at.y += (this.target.y - y) * dt * 5
    // From the world to the canvas, whose 0, 0 is its corner.
    const on = (x: number, y: number) => [x / 0.6 + 200, (y - 60) / 0.6 + 200] as const
    if (Math.hypot(at.x - x, at.y - y) > 0.02) {
      this.floor.draw((g) => g.blend('multiply', () =>
        g.line([...on(x, y), ...on(at.x, at.y)], hsl(this.hue + this.time * 20, 0.8, 0.8), { width: 26 })))
    }
  }
  override frame() {
    Object.assign(this.flag.get(Mesh), grid(16, 8, (u, v) => [u * 400, v * 260 + Math.sin(u * 7 - this.time * 5) * 30 * u]))
  }

  override draw(g: Pen) {
    const { x, y } = g.place(this.ball)
    // Dark everywhere but around the ball.
    g.mask((m) => m.circle(x, y, 90, '#ffffff'), () => g.rect(0, 0, 4000, 4000, '#1d273730'), { outside: true })
    g.line([-82, -156, -82, -52], '#1d2737', { width: 5 })
  }
}
