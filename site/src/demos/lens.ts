import { circle, lens, rect, Scene, Transform, type Entity } from 'glyde'

const colors = ['#ffd60a', '#ff6b6b', '#5ce1e6', '#ffffff'] as const

export class Fireflies extends Scene {
  background = '#0b1030' as const
  lens = lens({ blur: 8, focus: 0.18, bloom: 0.8, vignette: 0.6 })
  private flies: Entity[] = []
  private time = 0

  enter() {
    for (let i = 0; i < 14; i++) this.world.spawn(Transform.with({ x: i * 60 - 390, y: 150 }), rect(24, 300, '#1c2a5e'))
    for (let i = 0; i < 40; i++) this.flies.push(this.world.spawn(Transform, circle(4 + i % 4 * 2, colors[i % 4])))
  }
  step(dt: number) {
    this.time += dt
    this.flies.forEach((fly, i) => {
      const at = fly.get(Transform)
      at.x = Math.sin(this.time * 0.3 + i * 2.4) * (60 + i * 7)
      at.y = Math.cos(this.time * 0.4 + i * 1.7) * (40 + i * 5)
    })
  }
  // Everything about a lens can change while the game runs.
  pointerDown() { this.lens.focus = this.lens.focus > 0 ? 0 : 0.18 }
}
