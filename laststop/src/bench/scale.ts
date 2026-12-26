import { clamp, type Pen } from 'glyde'
import { close, mean, type Handwork, type Tools } from './work'

const POWDERS = ['#f4eedd', '#8fae4a', '#d98443', '#6d9cc0'] as const
const RUBS = 5
/** Weighs powders on a balance. What is in the pan stays there. Then everything is ground. */
export class Scale implements Handwork {
  score: number | null = null
  readonly wants: number[]
  now = 0
  grams = 0
  private got: number[] = []
  private pouring = 0
  private tilt = 1
  private rubbed = 0
  private angle: number | null = null
  private grains: { x: number; y: number; v: number }[] = []
  private pestle = { x: 20, y: 60 }
  constructor(private t: Tools) { this.wants = Array.from({ length: t.hard > 0.55 ? 4 : 3 }, () => 8 + Math.round(t.dice() * 26)) }
  get grinding() { return this.now >= this.wants.length }
  hint() { return this.grinding ? 'Grind it: circle in the mortar.' : this.grams < 0.1 ? 'Hold the jar to pour, until the beam is level.' : 'Level? Then tap the mortar to tip it in.' }
  down(x: number, y: number) {
    if (this.grinding) { this.angle = Math.atan2(y - 90, x); this.pestle = { x, y }; return }
    if (y > 60 && Math.abs(x) < 80 && this.grams > 0.5) {
      this.got.push(this.grams); this.now++; this.grams = 0; this.tilt = 1; this.pouring = 0; this.t.sound('take')
      return
    }
    this.pouring = 0.001
  }
  move(x: number, y: number) {
    if (this.angle === null) return
    const now = Math.atan2(y - 90, x), before = Math.floor(this.rubbed * 3)
    let by = now - this.angle
    by -= Math.PI * 2 * Math.round(by / (Math.PI * 2))
    this.angle = now
    this.pestle = { x: clamp(x, -52, 52), y: clamp(y, 40, 120) }
    this.rubbed += Math.abs(by) / (Math.PI * 2)
    if (Math.floor(this.rubbed * 3) > before) this.t.sound('stitch', 0.7)
    if (this.rubbed >= RUBS && this.score === null) this.score = mean(this.got.map((g, i) => close(g / this.wants[i] - 1, 0.03, 0.42 - this.t.hard * 0.2)))
  }
  up() { this.pouring = 0; this.angle = null }
  step(dt: number) {
    if (this.pouring) {
      this.pouring += dt
      this.grams += dt * (3 + Math.min(13, this.pouring * 9)) * (0.8 + this.t.dice() * 0.4)
      if (this.grains.length < 60) this.grains.push({ x: 92 + this.t.dice() * 8, y: -108, v: 40 })
      if (Math.floor(this.pouring * 10) !== Math.floor((this.pouring - dt) * 10)) this.t.sound('pour')
    }
    for (const p of this.grains) { p.v += dt * 700; p.y += p.v * dt }
    this.grains = this.grains.filter((p) => p.y < -14 + this.tilt * -30)
    const want = this.grinding ? 0 : clamp((this.wants[this.now] - this.grams) / this.wants[this.now] * 2.2, -1, 1)
    this.tilt += (want - this.tilt) * Math.min(1, dt * 6)
  }
  draw(g: Pen) {
    // Mortar
    g.polygon([-86, 60, 86, 60, 60, 160, -60, 160], '#120d0a'); g.polygon([-80, 64, 80, 64, 56, 154, -56, 154], '#a9a294', { to: '#6b655a' })
    g.rect(0, 62, 176, 22, '#120d0a', { radius: 11 }); g.rect(0, 62, 166, 14, '#cbc3b2', { radius: 7 }); g.rect(0, 64, 146, 9, '#4a443b', { radius: 5 })
    const n = this.got.length
    if (this.grinding) {
      const f = clamp(this.rubbed / RUBS, 0, 1)
      for (let i = 0; i < 26; i++) g.circle(Math.sin(i * 5.3) * 58, 62 + Math.cos(i * 3.1) * 3, 7 - f * 4, POWDERS[i % n], )
      g.at({ x: this.pestle.x, y: this.pestle.y - 20, rotation: this.pestle.x * 0.008 }, (g) => { g.rect(0, -40, 26, 118, '#120d0a', { radius: 13 }); g.rect(0, -40, 19, 111, '#d9d2c0', { radius: 9, to: '#a69f8d' }) })
    } else for (let i = 0; i < n * 6; i++) g.circle(-44 + (i * 17) % 90, 62, 7, POWDERS[Math.floor(i / 6)])
    // Balance
    g.rect(0, -40, 9, 170, '#120d0a'); g.rect(0, 44, 70, 9, '#c9a24a', { radius: 4 }); g.rect(0, -40, 5, 166, '#c9a24a')
    const a = -this.tilt * 0.2, L = 96
    g.at({ y: -112, rotation: a }, (g) => { g.rect(0, 0, L * 2 + 12, 11, '#120d0a', { radius: 5 }); g.rect(0, 0, L * 2 + 8, 7, '#e0bb5a', { radius: 3 }) })
    g.line([0, -112, Math.sin(a) * 44, -112 + Math.cos(a) * 44], '#d6533a', { width: 4 }); g.circle(0, -112, 8, '#120d0a'); g.circle(0, -112, 5, '#e0bb5a')
    g.rect(0, -66, 3, 9, '#eadcbc')
    for (const s of [-1, 1]) {
      const x = s * Math.cos(a) * L, y = -112 + s * Math.sin(a) * L
      g.line([x - 32, y + 70, x, y, x + 32, y + 70], '#c9a24a', { width: 2.4 }); g.polygon([x - 40, y + 70, x + 40, y + 70, x + 24, y + 84, x - 24, y + 84], '#120d0a'); g.polygon([x - 36, y + 71, x + 36, y + 71, x + 22, y + 81, x - 22, y + 81], '#e0bb5a')
      if (s < 0 && !this.grinding) { g.rect(x, y + 57, 26, 26, '#8e959a', { radius: 4, to: '#5d6368' }); g.text(this.wants[this.now], x, y + 57, { size: 14, color: '#fff' }) }
      if (s > 0 && this.grams > 0) { const h = Math.min(34, this.grams * 0.9); g.polygon([x - 12 - h * 0.6, y + 70, x, y + 70 - h, x + 12 + h * 0.6, y + 70], POWDERS[this.now]) }
    }
    if (this.grinding) return
    // The jar
    const color = POWDERS[this.now]
    for (const p of this.grains) g.circle(p.x, p.y, 2.4, color)
    g.at({ x: 128, y: -146, rotation: this.pouring ? -1.95 : -0.5 }, (g) => { g.rect(0, 0, 52, 66, '#120d0a', { radius: 10 }); g.rect(0, 0, 44, 58, '#cfe0dc66', { radius: 7 }); g.rect(0, 8, 40, 38, color, { radius: 5 }); g.rect(0, -31, 40, 9, '#c4452e', { radius: 3 }) })
  }
}
