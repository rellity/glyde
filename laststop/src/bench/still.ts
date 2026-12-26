import { clamp, type Pen } from 'glyde'
import { close, meter, type Handwork, type Tools } from './work'

const LONG = 17
/** Keeps the still at the right heat, which does not stay the same, and lets off steam before it boils over. */
export class Still implements Handwork {
  score: number | null = null
  heat = 0.2
  pressure = 0.1
  private good = 0
  private time = 0
  private fire = false
  private spilt = 0
  private seed: number
  private bubbles = 0
  constructor(private t: Tools) { this.seed = t.dice() * 50 }
  get want() { return 0.56 + Math.sin(this.time * 0.55 + this.seed) * 0.17 + Math.sin(this.time * 1.27 + this.seed * 2) * 0.06 * (1 + this.t.hard) }
  get wide() { return 0.14 - this.t.hard * 0.055 }
  hint() { return this.pressure > 0.7 ? 'The pressure! Tap the red valve.' : 'Hold anywhere to burn, let go to cool. Keep the needle in the green.' }
  down(x: number, y: number) {
    if (Math.hypot(x - 104, y + 120) < 44) { if (this.pressure > 0.2) this.t.sound('hiss', 0.6); this.pressure = Math.max(0, this.pressure - 0.75); this.heat -= 0.06; return }
    this.fire = true
  }
  move() {}
  up() { this.fire = false }
  step(dt: number) {
    if (this.score !== null) return
    this.time += dt
    this.heat = clamp(this.heat + dt * (this.fire ? 0.42 : -0.27), 0, 1)
    const inside = Math.abs(this.heat - this.want) < this.wide
    if (this.time > 1.5 && inside) this.good += dt
    this.pressure += dt * (0.05 + this.heat * 0.13 + this.t.hard * 0.03)
    if (this.pressure > 1) { this.pressure = 0.15; this.spilt++; this.t.sound('spark'); this.t.sound('hiss') }
    if ((this.bubbles -= dt * (0.5 + this.heat * 4)) < 0) { this.bubbles = 1; this.t.sound('bubble', 0.5, 0.8 + this.heat * 0.5) }
    if (this.time >= LONG) this.score = clamp(close(1 - this.good / (LONG - 1.5), 0.12, 0.95) - this.spilt * 0.2, 0, 1)
  }
  draw(g: Pen, time: number) {
    // Fire
    const size = this.fire ? 1 : 0.35
    g.blend('add', (g) => { for (let i = -3; i <= 3; i++) { const h = (34 + Math.sin(time * 13 + i * 2) * 9) * size; g.polygon([-70 + i * 15 - 9, 150, -70 + i * 15, 150 - h, -70 + i * 15 + 9, 150], '#ff8a2a', { to: '#ff3a1a' }) } })
    g.rect(-70, 160, 150, 16, '#26201c', { radius: 4 })
    // Pot, neck and coil
    const copper = '#c98350'
    g.line([-70, -96, -60, -140, 20, -148, 70, -120, 104, -80], '#120d0a', { width: 27 }); g.line([-70, -96, -60, -140, 20, -148, 70, -120, 104, -80], copper, { width: 20 })
    g.polygon([-142, 60, -128, -30, -98, -86, -42, -86, -12, -30, 2, 60, -20, 112, -120, 112], '#120d0a')
    g.polygon([-136, 58, -122, -30, -94, -80, -46, -80, -18, -30, -4, 58, -24, 106, -116, 106], copper, { to: '#7a4526' })
    g.rect(-70, 26, 84, 78, '#120d0a', { radius: 14 }); g.rect(-70, 26, 74, 68, '#5a6a2a', { radius: 11 })
    g.mask((g) => g.rect(-70, 26, 74, 68, '#fff', { radius: 11 }), (g) => { for (let i = 0; i < 9; i++) { const f = (time * (0.25 + this.heat * 0.8) + i * 0.137) % 1; g.circle(-70 + Math.sin(i * 7.7) * 32, 62 - f * 74, 3 + (i % 3) * 2, '#c9d96a99') } })
    g.line([104, -80, 104, -40, 140, -30, 72, -10, 140, 10, 72, 30, 104, 44, 104, 62], '#120d0a', { width: 15 }); g.line([104, -80, 104, -40, 140, -30, 72, -10, 140, 10, 72, 30, 104, 44, 104, 62], copper, { width: 9 })
    // Bottle
    const full = clamp(this.good / (LONG - 1.5), 0, 1)
    g.rect(104, 124, 58, 92, '#120d0a', { radius: 12 }); g.rect(104, 124, 50, 84, '#9fc0ae55', { radius: 9 })
    g.rect(104, 164 - full * 38, 44, Math.max(1, full * 76), '#e9d27a', { radius: 6 })
    if (Math.abs(this.heat - this.want) < this.wide && this.time > 1.5) g.circle(104, 68 + (time * 2 % 1) * 40, 4.5, '#e9d27a')
    // The gauge, and the valve
    g.circle(8, -30, 47, '#120d0a'); g.circle(8, -30, 42, '#efe6d0')
    meter(g, 8, -30, 33, this.heat, this.want - this.wide, this.want + this.wide)
    const a = Math.PI * (0.75 + 1.5 * this.heat)
    g.line([8, -30, 8 + Math.cos(a) * 28, -30 + Math.sin(a) * 28], '#120d0a', { width: 4.5 }); g.circle(8, -30, 6, '#120d0a')
    const shake = this.pressure > 0.7 ? Math.sin(time * 60) * 3 : 0
    g.circle(104 + shake, -120, 35, '#120d0a'); g.circle(104 + shake, -120, 30, this.pressure > 0.7 ? '#ff5a3a' : '#a8432f')
    g.at({ x: 104 + shake, y: -120, rotation: this.pressure * 3 }, (g) => { for (const r of [0, 1.047, 2.094]) g.rect(0, 0, 48, 7, '#5a1f18', { rotation: r, radius: 3 }); g.circle(0, 0, 8, '#5a1f18') })
    g.rect(166, -120, 13, 78, '#120d0a', { radius: 5 }); g.rect(166, -84 - this.pressure * 34, 8, Math.max(1, this.pressure * 68), this.pressure > 0.7 ? '#ff5a3a' : '#f2a93b', { radius: 3 })
    // How long still
    g.rect(0, 192, 340, 7, '#120d0a', { radius: 3 }); g.rect(-170 + 170 * this.time / LONG, 192, Math.max(1, 340 * this.time / LONG), 4, '#eadcbc', { radius: 2 })
  }
}
