import { Component, rect, Scene, System, Transform, type Pointer } from 'glyde'

const Speed = new Component({ x: 0, y: 0 })

export class Swarm extends Scene {
  private goal = { x: 0, y: 0 }
  private touched = -10

  // Everyone hurries to the goal, and overshoots.
  private chase = new System([Transform, Speed], (at, speed, { dt }) => {
    const dx = this.goal.x - at.x, dy = this.goal.y - at.y
    const pull = 900 / (60 + Math.hypot(dx, dy))
    speed.x += (dx * pull - speed.x * 0.6) * dt
    speed.y += (dy * pull - speed.y * 0.6) * dt
    at.x += speed.x * dt
    at.y += speed.y * dt
    at.rotation = Math.atan2(speed.y, speed.x)
  })
  systems = [this.chase]

  enter() {
    const { world } = this
    for (let i = 0; i < 700; i++) {
      const angle = world.random() * 6.28, far = 60 + world.random() * 90
      world.spawn(
        Transform.with({ x: Math.cos(angle) * far, y: Math.sin(angle) * far }),
        Speed.with({ x: Math.sin(angle) * 160, y: -Math.cos(angle) * 160 }),
        rect(4 + world.random() * 9, 2.5, i % 9 ? '#ffffff' : '#ffd60a', { radius: 1.2 }),
      )
    }
  }

  step() {
    const time = this.steps / this.stepRate
    if (time - this.touched > 2) this.goal = { x: Math.cos(time * 0.7) * 70, y: Math.sin(time * 1.1) * 60 }
  }
  pointerMove(p: Pointer) { this.goal = p; this.touched = this.steps / this.stepRate }
  pointerDown(p: Pointer) { this.pointerMove(p) }
}
