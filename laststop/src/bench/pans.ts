import { mix, type Pen } from 'glyde'
import { icon } from '../icons'
import type { ItemId } from '../items'
import { close, mean, type Handwork, type Tools } from './work'

interface Bit { id: ItemId; x: number; y: number; sides: [number, number]; turned: boolean; speed: number; hop: number; out: boolean }
/** Several things in one pan, each with a speed of its own. */
export class Pans implements Handwork {
  score: number | null = null
  bits: Bit[]
  private rest = 0
  constructor(private t: Tools, ids: readonly ItemId[]) {
    const count = 4 + Math.round(t.hard * 3)
    this.bits = Array.from({ length: count }, (_, i) => {
      const a = i / (count - (count > 5 ? 1 : 0)) * Math.PI * 2 + 0.4, middle = count > 5 && i === count - 1
      return { id: ids[i % ids.length], x: middle ? 0 : Math.cos(a) * 78, y: middle ? 0 : Math.sin(a) * 74, sides: [0, 0], turned: false, speed: (0.17 + t.dice() * 0.13) * (1 + t.hard * 0.5), hop: 0, out: false }
    })
  }
  hint() { return this.bits.some((b) => !b.out && this.now(b) > 1) ? 'Something burns!' : 'Tap each piece when it is golden: once to turn it, once more to take it out.' }
  now(b: Bit) { return b.sides[+b.turned] }
  down(x: number, y: number) {
    const b = this.bits.filter((b) => !b.out).map((b) => ({ b, d: Math.hypot(b.x - x, b.y - y) })).sort((p, q) => p.d - q.d)[0]
    if (!b || b.d > 42 || this.now(b.b) < 0.15) return
    if (b.b.turned) { b.b.out = true; this.t.sound('take') } else { b.b.turned = true; b.b.hop = 1; this.t.sound('sizzle', 0.7) }
  }
  move() {}
  up() {}
  step(dt: number) {
    for (const b of this.bits) {
      b.hop = Math.max(0, b.hop - dt * 3)
      if (!b.out && !b.hop) b.sides[+b.turned] += b.speed * dt
      if (this.now(b) > 1.5) b.out = true
    }
    if (this.bits.every((b) => b.out) && (this.rest += dt) > 0.5 && this.score === null) this.score = mean(this.bits.flatMap((b) => b.sides.map((s) => close(s - 0.82, 0.14, 0.5 - this.t.hard * 0.15))))
  }
  draw(g: Pen, time: number) {
    g.line([110, 70, 196, 136], '#120d0a', { width: 34 }); g.line([112, 72, 194, 134], '#6b4a2f', { width: 25 })
    g.circle(0, 0, 146, '#120d0a'); g.circle(0, 0, 139, '#4b5257'); g.circle(0, 0, 124, '#23282b'); g.circle(-14, -12, 100, '#2c3235')
    for (let i = 0; i < 14; i++) { const f = (time * 1.4 + i * 0.31) % 1; g.circle(Math.sin(i * 9.1) * 104, Math.cos(i * 5.7) * 104, 5 * f, `#f2d98a${Math.round((1 - f) * 90).toString(16).padStart(2, '0')}` as '#fff') }
    for (const b of this.bits) {
      if (b.out) continue
      const s = this.now(b), jump = Math.sin(b.hop * Math.PI), ready = s > 0.68 && s < 0.98
      // Seen from below it is golden, so a rim shows it.
      const rim = s < 0.8 ? mix('#e9d9c2', '#e0932f', s / 0.8) : mix('#e0932f', '#1a120d', Math.min(1, (s - 0.8) / 0.4))
      g.circle(b.x + 3, b.y + 6 + jump * 20, 34, '#00000055')
      g.at({ x: b.x, y: b.y - jump * 34, scale: 1 + jump * 0.25, rotation: b.hop * 3 }, (g) => { g.circle(0, 0, 35, '#120d0a'); g.circle(0, 0, 32, rim); g.circle(0, 0, 25, mix(rim, '#fff3d0', b.turned ? 0.15 : 0.35)); icon(g, b.id, 0, 0, 38) })
      if (ready) { const p: number[] = []; for (let i = 0; i <= 24; i++) p.push(b.x + Math.cos(i * 0.2618) * 39, b.y + Math.sin(i * 0.2618) * 39); g.line(p, '#fff3c4', { width: 3.5 }) }
      if (s > 0.9) for (let i = 0; i < 3; i++) { const f = (time + i / 3) % 1; g.circle(b.x + Math.sin(i * 4 + time) * 9, b.y - 20 - f * 44, 6 + f * 9, s > 1 ? `#1a1a1a${Math.round((1 - f) * 130).toString(16).padStart(2, '0')}` as '#fff' : `#ffffff${Math.round((1 - f) * 60).toString(16).padStart(2, '0')}` as '#fff') }
    }
  }
}
