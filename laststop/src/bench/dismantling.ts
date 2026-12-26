import type { Pen } from 'glyde'
import { icon } from '../icons'
import type { ItemId } from '../items'
import { mean, type Handwork, type Tools } from './work'

interface Screw { x: number; y: number; turned: number; stress: number; rusty: boolean; state: 'in' | 'out' | 'broken' }
interface Part { id: ItemId; x: number; y: number; homeX: number; homeY: number; cables: { x: number; y: number }[]; state: 'in' | 'out' | 'broken' }
const TURNS = 2.4

/** Takes something apart: screws, then the cables, then the parts. */
export class Dismantling implements Handwork {
  score: number | null = null
  whole: boolean[]
  screws: Screw[]
  parts: Part[]
  lid = 0
  private grip: Screw | null = null
  private angle = 0
  private held: { part: Part; dx: number; dy: number } | null = null
  private rest = 0
  constructor(private t: Tools, private thing: ItemId, parts: readonly ItemId[]) {
    const count = 4 + Math.round(t.hard * 2), spots = [[-128, -92], [128, -92], [128, 92], [-128, 92], [0, -96], [0, 96]]
    this.screws = spots.slice(0, count).map(([x, y], i) => ({ x, y, turned: 0, stress: 0, rusty: i % 2 === 0 || t.dice() < t.hard, state: 'in' }))
    this.whole = parts.map(() => false)
    this.parts = parts.map((id, i) => {
      const x = ((i % 3) - (Math.min(parts.length - Math.floor(i / 3) * 3, 3) - 1) / 2) * 92, y = parts.length > 3 ? (i < 3 ? -44 : 44) : 0
      const sides = [[-40, -6], [40, 8]].slice(0, t.dice() < 0.35 + t.hard * 0.5 ? 2 : 1)
      return { id, x, y, homeX: x, homeY: y, cables: sides.map(([a, b]) => ({ x: x + a, y: y + b })), state: 'in' }
    })
  }
  hint() {
    if (!this.lid) return this.screws.some((s) => s.state === 'in' && s.stress > 0.6) ? 'Slower. It is about to break.' : 'Circle around each screw to turn it out. Rusty ones break if you hurry.'
    return this.parts.some((p) => p.state === 'in' && p.cables.length) ? 'Cut the cables with a tap on each clip. Then drag the parts out.' : 'Drag the parts out of the case.'
  }
  down(x: number, y: number) {
    if (!this.lid) {
      this.grip = this.screws.find((s) => s.state === 'in' && Math.hypot(s.x - x, s.y - y) < 46) ?? null
      if (this.grip) this.angle = Math.atan2(y - this.grip.y, x - this.grip.x)
      return
    }
    for (const p of this.parts) if (p.state === 'in') {
      const i = p.cables.findIndex((c) => Math.hypot(c.x - x, c.y - y) < 17)
      if (i >= 0) { p.cables.splice(i, 1); this.t.sound('snap', 0.5); return }
    }
    const part = this.parts.find((p) => p.state === 'in' && Math.hypot(p.x - x, p.y - y) < 38)
    if (part) { this.held = { part, dx: part.x - x, dy: part.y - y }; this.t.sound('take') }
  }
  move(x: number, y: number) {
    const s = this.grip
    if (s) {
      const now = Math.atan2(y - s.y, x - s.x)
      let by = now - this.angle
      by -= Math.PI * 2 * Math.round(by / (Math.PI * 2))
      this.angle = now
      // Too near to its middle, the direction jumps.
      if (Math.hypot(x - s.x, y - s.y) < 7) return
      const before = Math.floor(s.turned * 6)
      s.turned += Math.abs(by) / (Math.PI * 2)
      s.stress += Math.abs(by) * (s.rusty ? 0.075 + this.t.hard * 0.045 : 0.02)
      if (Math.floor(s.turned * 6) > before) this.t.sound('screw', 0.7, 0.9 + s.stress * 0.5)
      if (s.stress >= 1) { s.state = 'broken'; this.grip = null; this.t.sound('snap'); const inside = this.parts.filter((p) => p.state !== 'broken'); if (inside.length > 1) inside[Math.floor(this.t.dice() * inside.length)].state = 'broken' }
      else if (s.turned >= TURNS) { s.state = 'out'; this.grip = null; this.t.sound('tap') }
      return
    }
    if (!this.held) return
    const { part, dx, dy } = this.held
    part.x = x + dx; part.y = y + dy
    if (part.cables.length && Math.hypot(part.x - part.homeX, part.y - part.homeY) > 34) { part.state = 'broken'; part.x = part.homeX; part.y = part.homeY; this.held = null; this.t.sound('spark') }
  }
  up() {
    this.grip = null
    if (!this.held) return
    const { part } = this.held
    this.held = null
    if (Math.abs(part.x) > 150 || Math.abs(part.y) > 112) { part.state = 'out'; this.t.sound('deal', 0.5) }
    else { part.x = part.homeX; part.y = part.homeY }
  }
  step(dt: number) {
    for (const s of this.screws) if (s.state === 'in') s.stress = Math.max(0, s.stress - dt * 0.55)
    if (!this.lid && this.screws.every((s) => s.state !== 'in')) { this.lid = 0.01; this.t.sound('rummage') }
    if (this.lid) this.lid = Math.min(1, this.lid + dt * 1.6)
    if (this.lid === 1 && this.parts.every((p) => p.state !== 'in') && (this.rest += dt) > 0.7) {
      this.whole = this.parts.map((p) => p.state === 'out')
      this.score = mean(this.whole.map(Number))
    }
  }
  draw(g: Pen) {
    g.rect(0, 6, 316, 236, '#120d0a', { radius: 20 })
    g.rect(0, 0, 306, 226, '#5a4a3e', { radius: 16, to: '#3a2f28' })
    g.rect(0, 0, 280, 200, '#1d1815', { radius: 10 })
    if (this.lid) for (const p of this.parts) {
      for (const c of p.cables) { g.line([p.homeX, p.homeY, c.x, c.y - 9, c.x + (c.x > p.homeX ? 16 : -16), c.y + 14], '#d6533a', { width: 5 }); g.rect(c.x, c.y - 2, 15, 15, '#f2c33b', { radius: 3, border: '#120d0a', borderWidth: 2.5 }) }
      if (p.state === 'out') continue
      g.circle(p.x, p.y, 34, '#00000055')
      icon(g, p.id, p.x, p.y, 62)
      if (p.state === 'broken') { g.line([p.x - 17, p.y - 17, p.x + 17, p.y + 17], '#d6533a', { width: 6 }); g.line([p.x + 17, p.y - 17, p.x - 17, p.y + 17], '#d6533a', { width: 6 }) }
    }
    if (this.lid < 1) g.at({ x: this.lid * 60, y: -this.lid * this.lid * 420, rotation: this.lid * 0.35 }, (g) => {
      g.rect(0, 0, 300, 220, '#8a7a66', { radius: 14, to: '#5e5043' })
      g.rect(0, 0, 268, 188, '#7b6b58', { radius: 10, to: '#66584a' })
      icon(g, this.thing, 0, 0, 120)
      for (const s of this.screws) {
        if (s.state === 'out') { g.circle(s.x, s.y, 8, '#1d1815'); continue }
        const lift = Math.min(1, s.turned / TURNS)
        g.circle(s.x + lift * 3, s.y + 4 + lift * 5, 17, '#00000066')
        g.circle(s.x, s.y, 16 + lift * 4, s.rusty ? '#a8623c' : '#b9b6ab'); g.circle(s.x, s.y, 12 + lift * 3, s.rusty ? '#8a4a2c' : '#8e959a')
        if (s.state === 'broken') { g.circle(s.x, s.y, 7, '#1d1815'); continue }
        g.at({ x: s.x, y: s.y, rotation: -s.turned * Math.PI * 2 }, (g) => { g.rect(0, 0, 21, 4.5, '#1d1815'); g.rect(0, 0, 4.5, 21, '#1d1815') })
        if (s.stress > 0.03) { const p: number[] = []; for (let i = 0; i <= 20; i++) { const a = -Math.PI / 2 + Math.PI * 2 * s.stress * i / 20; p.push(s.x + Math.cos(a) * 28, s.y + Math.sin(a) * 28) } g.line(p, s.stress > 0.6 ? '#d6533a' : '#f2a93b', { width: 5 }) }
      }
    })
  }
}
