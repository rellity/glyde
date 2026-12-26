import { Circle, random, Scene } from 'glyde'

class Drop extends Circle {
  vx = 0
  vy = 0
  /** Seconds. */
  left = 2
}

export class Fountain extends Scene {
  private drops = new Set<Drop>()
  private dice = random()

  step(dt: number) {
    for (const drop of this.drops) {
      drop.vy += 260 * dt
      drop.x += drop.vx * dt
      drop.y += drop.vy * dt
      drop.left -= dt
      drop.scale = Math.min(1, drop.left * 2)
      if (drop.left <= 0) { drop.remove(); this.drops.delete(drop) }
    }
    for (let i = 0; i < 3; i++) {
      const vx = (this.dice() - 0.5) * 130, vy = -250 - this.dice() * 80
      const drop = this.add(new Drop(2 + this.dice() * 4, i ? '#ffffff' : '#ffd60a', { y: 110 }))
      this.drops.add(Object.assign(drop, { vx, vy }))
    }
  }
}
