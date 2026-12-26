import { random, Rect, Scene, type Pointer } from 'glyde'

class Fly extends Rect {
  vx = 0
  vy = 0
}

export class Swarm extends Scene {
  private flies: Fly[] = []
  private goal = { x: 0, y: 0 }
  private touched = -10

  enter() {
    const dice = random()
    for (let i = 0; i < 700; i++) {
      const angle = dice() * 6.28, far = 60 + dice() * 90
      const fly = new Fly(4 + dice() * 9, 2.5, i % 9 ? '#ffffff' : '#ffd60a', { x: Math.cos(angle) * far, y: Math.sin(angle) * far, radius: 1.2 })
      fly.vx = Math.sin(angle) * 160
      fly.vy = -Math.cos(angle) * 160
      this.flies.push(this.add(fly))
    }
  }

  step(dt: number) {
    // Everyone hurries to the goal, and overshoots.
    for (const fly of this.flies) {
      const dx = this.goal.x - fly.x, dy = this.goal.y - fly.y
      const pull = 900 / (60 + Math.hypot(dx, dy))
      fly.vx += (dx * pull - fly.vx * 0.6) * dt
      fly.vy += (dy * pull - fly.vy * 0.6) * dt
      fly.x += fly.vx * dt
      fly.y += fly.vy * dt
      fly.rotation = Math.atan2(fly.vy, fly.vx)
    }
    const time = this.steps / this.stepRate
    if (time - this.touched > 2) this.goal = { x: Math.cos(time * 0.7) * 70, y: Math.sin(time * 1.1) * 60 }
  }
  pointerMove(p: Pointer) { this.goal = p; this.touched = this.steps / this.stepRate }
  pointerDown(p: Pointer) { this.pointerMove(p) }
}
