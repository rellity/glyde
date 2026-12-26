import { clamp, mix, type Pen } from 'glyde'
import { close, mean, type Handwork, type Tools } from './work'

const COUNT = 7, WIDE = 40, START = 56
/** Brings a bar of iron into a shape, as long as it is hot. */
export class Anvil implements Handwork {
  score: number | null = null
  readonly wants: number[]
  bar: number[]
  heat = 1
  private held = -1
  private charge = 0
  private swing = 0
  private at = 0
  private forge = 0
  private cracks = 0
  private sparks: { x: number; y: number; vx: number; vy: number; age: number }[] = []
  constructor(private t: Tools) {
    const from = t.dice() * 6, bend = 1 + t.dice() * (0.6 + t.hard)
    this.wants = Array.from({ length: COUNT }, (_, i) => Math.round(32 + Math.sin(from + i * bend) * 15))
    this.bar = Array.from({ length: COUNT }, () => START)
  }
  hint() { return this.forge ? 'Into the fire.' : this.heat < 0.32 ? 'Too cold, it would crack. Tap the forge.' : 'Hit what stands over the line. Hold for a harder blow. Then tap the water.' }
  down(x: number, y: number) {
    if (this.forge || this.score !== null) return
    if (y > 100 && x < -30) { this.forge = 0.01; this.t.sound('hiss', 0.4); return }
    if (y > 100 && x > 30) {
      this.t.sound('hiss')
      this.score = clamp(mean(this.bar.map((h, i) => close(h - this.wants[i], 2.5, 16 - this.t.hard * 5))) - this.cracks * 0.08, 0, 1)
      return
    }
    const i = Math.floor((x + COUNT * WIDE / 2) / WIDE)
    if (i >= 0 && i < COUNT && y < 100) { this.held = i; this.at = i; this.charge = 0 }
  }
  move() {}
  up() {
    if (this.held < 0) return
    const i = this.held
    this.held = -1
    this.swing = 1
    if (this.heat < 0.32) { this.cracks++; this.t.sound('snap'); return }
    const by = (4 + this.charge * 15) * (0.55 + this.heat * 0.5)
    this.bar[i] = Math.max(8, this.bar[i] - by)
    // It has to go somewhere.
    for (const k of [i - 1, i + 1]) if (k >= 0 && k < COUNT) this.bar[k] = Math.min(START + 6, this.bar[k] + by * 0.12)
    this.t.sound('hammer', 0.5 + this.charge * 0.5, 0.92 + this.t.dice() * 0.16)
    for (let n = 0; n < 7 + this.charge * 12; n++) this.sparks.push({ x: this.mid(i), y: -20 - this.bar[i] / 2, vx: (this.t.dice() - 0.5) * 420, vy: -80 - this.t.dice() * 260, age: 0 })
  }
  private mid(i: number) { return (i - (COUNT - 1) / 2) * WIDE }
  step(dt: number) {
    if (this.held >= 0) this.charge = Math.min(1, this.charge + dt * 1.5)
    this.swing = Math.max(0, this.swing - dt * 5)
    if (this.forge) { this.forge += dt; this.heat = Math.min(1, this.heat + dt * 0.75); if (this.forge > 1.3) this.forge = 0 } else this.heat = Math.max(0, this.heat - dt * (0.055 + this.t.hard * 0.05))
    for (const s of this.sparks) { s.age += dt; s.vy += dt * 900; s.x += s.vx * dt; s.y += s.vy * dt }
    this.sparks = this.sparks.filter((s) => s.age < 0.5)
  }
  draw(g: Pen, time: number) {
    // Anvil, on its block
    g.polygon([-60, 40, 60, 40, 74, 104, -74, 104], '#5a3c28', { to: '#3a2518' })
    g.polygon([-176, -2, 152, -2, 152, 18, 70, 28, 50, 50, -50, 50, -66, 26, -132, 14], '#120d0a'); g.polygon([-168, 1, 148, 1, 148, 14, 64, 24, 44, 46, -44, 46, -60, 22, -128, 10], '#6d757c', { to: '#3f464c' })
    // Forge and water
    const glow = 0.8 + Math.sin(time * 7) * 0.1
    g.rect(-116, 152, 128, 74, '#120d0a', { radius: 8 }); g.rect(-116, 152, 118, 64, '#4a3a32', { radius: 5 }); g.rect(-116, 156, 92, 38, '#1a0f0a', { radius: 12 })
    g.blend('add', (g) => { for (let i = 0; i < 8; i++) g.circle(-152 + i * 10.4, 164 + Math.sin(time * 5 + i * 2) * 3, 12, mix('#ff6a1a', '#ffc04a', Math.abs(Math.sin(i * 3 + time * 3)) * glow)) })
    g.polygon([58, 122, 174, 122, 162, 188, 70, 188], '#120d0a'); g.polygon([63, 126, 169, 126, 158, 184, 74, 184], '#6b4a2f', { to: '#4a321f' }); g.rect(116, 128, 104, 12, '#5fa8c4', { radius: 6 }); g.rect(116 + Math.sin(time * 2) * 12, 127, 34, 3, '#c6ecf4', { radius: 1.5 })
    // The bar
    const lift = this.forge ? Math.sin(Math.min(1, this.forge / 1.3) * Math.PI) : 0
    g.at({ x: -lift * 116, y: lift * 158, scale: 1 - lift * 0.5 }, (g) => {
      const color = this.heat > 0.6 ? mix('#ff7a2a', '#ffe9a0', (this.heat - 0.6) / 0.4) : this.heat > 0.3 ? mix('#8a2a1a', '#ff7a2a', (this.heat - 0.3) / 0.3) : mix('#4b5257', '#8a2a1a', this.heat / 0.3)
      const top = this.bar.flatMap((h, i) => [this.mid(i), -h]), L = COUNT * WIDE / 2
      const shape = [-L, -this.bar[0], ...top, L, -this.bar[COUNT - 1], L, 0, -L, 0]
      g.line([...shape, shape[0], shape[1]], '#120d0a', { width: 7 })
      g.polygon(shape, color, { to: mix(color, '#5a1a10', 0.35) })
      if (this.heat > 0.3) g.blend('add', (g) => g.polygon(shape, '#ff6a1a22'))
      const want = [-L, -this.wants[0], ...this.wants.flatMap((h, i) => [this.mid(i), -h]), L, -this.wants[COUNT - 1]]
      g.line(want, '#120d0a', { width: 5 }); g.line(want, '#7dffdc', { width: 2.6 })
      for (let i = 0; i < this.cracks; i++) { const x = Math.sin(i * 7 + 2) * L * 0.8; g.line([x, -2, x + 6, -12, x - 2, -20, x + 5, -30], '#120d0a', { width: 3 }) }
    })
    for (const s of this.sparks) g.circle(s.x, s.y, 3 * (1 - s.age * 2), '#ffe2a0')
    // Hammer
    const up = this.held >= 0 ? 0.4 + this.charge * 0.8 : 0.5 - this.swing * 0.5
    if (!this.forge) g.at({ x: this.mid(this.at) + 118, y: -this.bar[this.at] - 10, rotation: up }, (g) => { g.rect(-52, 0, 116, 12, '#120d0a', { radius: 4 }); g.rect(-52, 0, 112, 8, '#8a5a35', { radius: 3 }); g.rect(-118, 0, 34, 56, '#120d0a', { radius: 5 }); g.rect(-118, 0, 27, 49, '#9aa2a8', { radius: 4, to: '#5d6368' }) })
    if (this.held >= 0) { g.rect(this.mid(this.at), -132, 66, 11, '#120d0a', { radius: 5 }); g.rect(this.mid(this.at) - 30 + this.charge * 30, -132, Math.max(1, this.charge * 60), 6, this.charge > 0.8 ? '#d6533a' : '#f2a93b', { radius: 3 }) }
  }
}
