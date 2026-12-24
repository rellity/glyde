import {
  Body, box, button, circle, column, Component, heading, hsl, live, Physics, row, Scene, stack, System, text, Transform, when, type Pointer,
} from 'glyde'
import { aurora } from './aurora'
import { Reader } from './reader'
import { control, muted, panel, primary, title } from './theme'

/** Seconds left before an entity disappears. */
const Lifetime = new Component({ left: 1 })

const expire = new System([Lifetime], (life, { dt, entity }) => {
  life.left -= dt
  if (life.left <= 0) entity.destroy()
})

export class Sandbox extends Scene {
  background = '#0a0d16' as const
  systems = [new Physics({ gravity: { x: 0, y: 900 }, bounds: () => this.camera.bounds }), expire]
  private balls = this.world.query([Body])

  enter() {
    for (const [x, y, r] of [[-170, 120, 46], [190, 60, 60], [10, 220, 38]]) {
      this.world.spawn(Transform.with({ x, y }), Body.with({ radius: r, mass: 0 }), circle(r, '#1c2540', { border: '#5870c9', borderWidth: 2 }))
    }
    this.drop(150)
  }

  drop(count: number) {
    const { left, right, top } = this.camera.bounds
    const { world } = this
    for (let i = 0; i < count; i++) this.ball(left + world.random() * (right - left), top + world.random() * 160)
  }

  ball(x: number, y: number) {
    const r = 6 + this.world.random() * 9
    this.world.spawn(
      Transform.with({ x, y }),
      Body.with({ radius: r, mass: r * r, bounce: 0.45 }),
      circle(r, hsl(200 + this.world.random() * 140, 0.8, 0.65)),
      Lifetime.with({ left: 60 }),
    )
  }

  pointerDown(p: Pointer) { for (let i = 0; i < 12; i++) this.ball(p.x + i % 4 * 8 - 12, p.y + Math.floor(i / 4) * 8 - 8) }

  step() { if (this.input.pressed('Space')) this.drop(50) }

  ui() { return Hud(this) }
}

const Hud = (game: Sandbox) =>
  stack({ width: 'grow', height: 'grow', padding: 16 }, [
    column([panel, { width: 250 }], [
      stack({ width: 'grow', height: 56, radius: 10, fill: aurora }, heading(1, 'Sandbox', [title, { color: '#fff', place: 'center' }])),
      text(live(() => `${game.world.query([Body]).count} bodies`)).label('Body count'),
      text('Click the background, or press Space.', muted),
      row({ gap: 8, width: 'grow' }, [
        button([primary, { width: 'grow' }], () => game.drop(100), 'Drop 100'),
        button([control, { width: 'grow' }], () => { game.paused.value = !game.paused.value }, () => (game.paused.value ? 'Resume' : 'Pause')),
      ]),
      button([control, { width: 'grow' }], () => game.game!.go(Reader), 'Open the reader'),
    ]),
    when(() => game.paused.value, () => box([panel, { place: 'center' }], text('Paused', title))),
  ])
