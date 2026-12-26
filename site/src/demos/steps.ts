import { Circle, Line, Particles, random, Scene, synth, type Pointer } from 'glyde'

const step = synth(0.09, (t) => Math.sin(t * 700 * (1 - t * 5)) * Math.exp(-t * 45))
const hum = synth(2, (t) => Math.sin(t * Math.PI * 2 * 110) * 0.3 + Math.sin(t * Math.PI * 2 * 165) * 0.15)
const REACH = 260

export class Steps extends Scene {
  assets = [step, hum]
  private prints = this.add(new Particles({ life: 1.6, speed: 0, size: 7, sizeTo: 3, colors: ['#ffffff90', '#ffffff00'], z: -1 }))
  private walker = this.add(new Circle(12, '#ffd60a', { x: 130 }))
  private goal: { x: number; y: number } | null = null
  private walked = 0
  private dice = random()

  enter() {
    this.add(new Circle(9, '#ffffff'))
    const ring = Array.from({ length: 80 }, (_, i) => (i % 2 ? Math.sin : Math.cos)(Math.floor(i / 2) / 40 * Math.PI * 2) * REACH)
    this.add(new Line(ring, '#ffffff30', { width: 2, closed: true }))
    this.audio.music(hum, { volume: 0.12 })
  }
  exit() { this.audio.music(null) }

  step(dt: number) {
    const { walker } = this
    // Around the listener, or to where somebody clicked.
    const angle = Math.atan2(walker.y, walker.x) + 0.3
    const to = this.goal ?? { x: Math.cos(angle) * 130, y: Math.sin(angle) * 130 }
    const x = to.x - walker.x, y = to.y - walker.y, far = Math.hypot(x, y)
    if (far < 2) { this.goal = null; return }
    walker.x += x / far * 80 * dt
    walker.y += y / far * 80 * dt
    this.walked += 80 * dt
    if (this.walked < 28) return
    this.walked = 0
    this.prints.burst(walker.x, walker.y, 1)
    this.audio.play(step, { at: walker, reach: REACH, rate: 0.9 + this.dice() * 0.2 })
  }

  pointerDown(p: Pointer) { this.goal = { x: p.x, y: p.y } }
}
