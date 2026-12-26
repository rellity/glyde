import { box, button, Circle, column, heading, hsl, live, Physics, random, row, Scene, stack, text, when, type Pointer } from 'glyde'
import { aurora } from './aurora'
import { Reader } from './reader'
import { control, muted, panel, primary, title } from './theme'

class Ball extends Circle {
  /** Seconds before it disappears. */
  left = 60
}

export class Sandbox extends Scene {
  background = '#0a0d16' as const
  physics = new Physics({ gravity: { x: 0, y: 900 }, bounds: () => this.camera.bounds })
  private balls: Ball[] = []
  private dice = random()

  enter() {
    for (const [x, y, r] of [[-170, 120, 46], [190, 60, 60], [10, 220, 38]]) {
      this.physics.add(this.add(new Circle(r, '#1c2540', { x, y, border: '#5870c9', borderWidth: 2 })), { radius: r, mass: 0 })
    }
    this.drop(150)
  }

  drop(count: number) {
    const { left, right, top } = this.camera.bounds
    for (let i = 0; i < count; i++) this.ball(left + this.dice() * (right - left), top + this.dice() * 160)
  }

  ball(x: number, y: number) {
    const r = 6 + this.dice() * 9
    const ball = this.add(new Ball(r, hsl(200 + this.dice() * 140, 0.8, 0.65), { x, y }))
    this.physics.add(ball, { radius: r, mass: r * r, bounce: 0.45 })
    this.balls.push(ball)
  }

  pointerDown(p: Pointer) { for (let i = 0; i < 12; i++) this.ball(p.x + i % 4 * 8 - 12, p.y + Math.floor(i / 4) * 8 - 8) }

  step(dt: number) {
    this.physics.step(dt)
    for (const ball of this.balls) if ((ball.left -= dt) <= 0) ball.remove()
    this.balls = this.balls.filter((ball) => ball.alive)
    if (this.input.pressed('Space')) this.drop(50)
  }

  ui() { return Hud(this) }
}

const Hud = (game: Sandbox) =>
  stack({ width: 'grow', height: 'grow', padding: 16 }, [
    column([panel, { width: 250 }], [
      stack({ width: 'grow', height: 56, radius: 10, fill: aurora }, heading(1, 'Sandbox', [title, { color: '#fff', place: 'center' }])),
      text(live(() => `${game.physics.bodies.length} bodies`)).label('Body count'),
      text('Click the background, or press Space.', muted),
      row({ gap: 8, width: 'grow' }, [
        button([primary, { width: 'grow' }], () => game.drop(100), 'Drop 100'),
        button([control, { width: 'grow' }], () => { game.paused.value = !game.paused.value }, () => (game.paused.value ? 'Resume' : 'Pause')),
      ]),
      button([control, { width: 'grow' }], () => game.game!.go(Reader), 'Open the reader'),
    ]),
    when(() => game.paused.value, () => box([panel, { place: 'center' }], text('Paused', title))),
  ])
