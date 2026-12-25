import { circle, type ColorInput, type Entity, Keys, Label, type Player, Scene, Transform, type Pointer } from 'glyde'

const COLORS: ColorInput[] = ['#ffd60a', '#7d90ff', '#5ad17a', '#ff7a59', '#c78bff', '#ffffff']

/** Everyone gets a ball: two at the keyboard, and one for each gamepad. */
export class Players extends Scene {
  background = '#1428b8' as const
  actions = { left: ['KeyA', 'StickLeft'], right: ['KeyD', 'StickRight'], up: ['KeyW', 'StickUp'], down: ['KeyS', 'StickDown'] }
  arrows = this.input.with({ left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'] })
  balls = new Map<Keys, Entity>()

  override enter() {
    this.game.cursor = 'crosshair'
    this.join(this.input.keyboard, 'WASD')
    this.join(this.arrows, 'Arrows')
  }
  join(keys: Keys, name: string) {
    const i = this.balls.size, ball = this.world.spawn(Transform.with({ x: i * 70 - 60, y: i % 2 * 40 }), circle(18, COLORS[i % COLORS.length]))
    ball.spawn(Transform.with({ y: 32 }), Label.with({ text: name, size: 12 }))
    this.balls.set(keys, ball)
  }
  override step(dt: number) {
    for (const p of this.input.players) if (!this.balls.has(p)) { this.join(p, `Gamepad ${p.number + 1}`); p.rumble(0.4) }
    for (const [keys, ball] of this.balls) {
      const at = ball.get(Transform), gone = 'there' in keys && !(keys as Player).there
      at.scale += ((gone ? 0 : 1) - at.scale) * dt * 10
      at.x = Math.max(-170, Math.min(170, at.x + keys.axis('left', 'right') * 160 * dt))
      at.y = Math.max(-130, Math.min(130, at.y + keys.axis('up', 'down') * 160 * dt))
    }
  }
  override wheel(_: Pointer, dy: number) { this.camera.zoom = Math.max(0.5, Math.min(2, this.camera.zoom * Math.exp(-dy / 500))) }
}
