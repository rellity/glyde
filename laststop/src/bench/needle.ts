import type { Pen } from 'glyde'
import { close, mean, type Handwork, type Tools } from './work'

const STEPS = 90
/** Follows the chalk line with a needle: slowly, and exactly. */
export class Needle implements Handwork {
  score: number | null = null
  readonly line: { x: number; y: number }[]
  /** How far along it is. */
  at = 0
  tension = 0
  private sewn: { x: number; y: number }[] = []
  private off: number[] = []
  private held = false
  private last = { x: 0, y: 0 }
  private needle: { x: number; y: number }
  private torn = 0
  constructor(private t: Tools) {
    const a = t.dice() * 6, high = 46 + t.hard * 40, waves = 1.1 + t.hard * 1.1
    this.line = Array.from({ length: STEPS + 1 }, (_, i) => { const f = i / STEPS; return { x: -165 + f * 330, y: Math.sin(a + f * Math.PI * 2 * waves) * high + Math.sin(a * 2 + f * 17) * 13 * t.hard } })
    this.needle = { ...this.line[0] }
  }
  hint() { return this.tension > 0.65 ? 'Not so fast, the thread will tear.' : this.held ? 'Stay on the chalk.' : 'Take the needle, and follow the chalk line to its end.' }
  down(x: number, y: number) { const p = this.line[this.at]; if (Math.hypot(p.x - x, p.y - y) < 48) { this.held = true; this.last = { x, y }; this.t.sound('take') } }
  move(x: number, y: number) {
    if (!this.held || this.score !== null) return
    this.tension += Math.hypot(x - this.last.x, y - this.last.y) / (210 - this.t.hard * 60)
    this.last = { x, y }
    this.needle = { x, y }
    if (this.tension > 1) { this.held = false; this.tension = 0; this.torn++; this.off.push(30, 30, 30); this.t.sound('snap'); return }
    // Forward to the nearest place on the line that is not too far ahead.
    let best = this.at, near = Infinity
    for (let i = this.at; i <= Math.min(STEPS, this.at + 7); i++) { const d = Math.hypot(this.line[i].x - x, this.line[i].y - y); if (d < near) { near = d; best = i } }
    if (near > 60) return
    while (this.at < best) { this.at++; this.off.push(near); if (this.at % 4 === 0) { this.sewn.push({ x, y }); this.t.sound('stitch', 0.5, 0.9 + this.t.dice() * 0.2) } }
    if (this.at >= STEPS) this.score = mean(this.off.map((d) => close(d, 5, 30 - this.t.hard * 12)))
  }
  up() { this.held = false }
  step(dt: number) { this.tension = Math.max(0, this.tension - dt * 1.5) }
  draw(g: Pen) {
    g.polygon([-192, -140, 188, -150, 194, 146, -186, 152], '#120d0a'); g.polygon([-186, -134, 182, -143, 187, 140, -180, 146], '#7d6a55', { to: '#5a4a3b' })
    const up = this.line.flatMap((p) => [p.x, p.y]), L = this.line
    g.polygon([-186, -134, 182, -143, ...[...L].reverse().flatMap((p) => [p.x, p.y])], '#8f9a72', { to: '#6b7552' })
    for (let i = 0; i < 9; i++) g.line([-176 + i * 43, -132, -170 + i * 43, 142], '#00000018', { width: 3 })
    g.line(up, '#00000044', { width: 9 })
    for (let i = this.at; i < STEPS; i += 3) g.line([L[i].x, L[i].y, L[Math.min(STEPS, i + 2)].x, L[Math.min(STEPS, i + 2)].y], '#f7efd8', { width: 4 })
    for (let i = 1; i < this.sewn.length; i++) { const a = this.sewn[i - 1], b = this.sewn[i], x = b.x - a.x, y = b.y - a.y; g.line([a.x + x * 0.12, a.y + y * 0.12, b.x - x * 0.12, b.y - y * 0.12], '#d6533a', { width: 5.5 }) }
    const end = this.sewn.at(-1), n = this.needle
    if (end) g.line([end.x, end.y, (end.x + n.x) / 2, (end.y + n.y) / 2 + (1 - this.tension) * 26, n.x, n.y], this.tension > 0.65 ? '#ffb03a' : '#d6533a', { width: 3 })
    if (!this.held && this.score === null) g.circle(L[this.at].x, L[this.at].y, 22, '#f2a93b44')
    g.at({ ...(this.held ? n : L[this.at]), rotation: 0.6 }, (g) => { g.polygon([-4, -64, 4, -64, 2.5, -10, 0, 0, -2.5, -10], '#120d0a'); g.polygon([-2.8, -62, 2.8, -62, 1.5, -10, 0, -3, -1.5, -10], '#e6eaec'); g.rect(0, -56, 1.6, 8, '#120d0a') })
    if (this.tension > 0.05) { g.rect(0, 170, 190, 12, '#120d0a', { radius: 6 }); g.rect(-92 + this.tension * 92, 170, Math.max(1, this.tension * 184), 7, this.tension > 0.65 ? '#d6533a' : '#f2a93b', { radius: 3 }) }
  }
}
