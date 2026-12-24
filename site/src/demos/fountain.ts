import { circle, Component, Scene, System, Transform } from 'glyde'

const Drop = new Component({ vx: 0, vy: 0, left: 2 })

const fall = new System([Transform, Drop], (at, drop, { dt, entity }) => {
  drop.vy += 260 * dt
  at.x += drop.vx * dt
  at.y += drop.vy * dt
  drop.left -= dt
  at.scale = Math.min(1, drop.left * 2)
  if (drop.left <= 0) entity.destroy()
})

export class Fountain extends Scene {
  systems = [fall]
  step() {
    const { world } = this
    for (let i = 0; i < 3; i++) {
      world.spawn(
        Transform.with({ y: 110 }),
        Drop.with({ vx: (world.random() - 0.5) * 130, vy: -250 - world.random() * 80, left: 2 }),
        circle(2 + world.random() * 4, i ? '#ffffff' : '#ffd60a'),
      )
    }
  }
}
