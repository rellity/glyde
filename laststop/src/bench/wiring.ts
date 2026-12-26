import type { Pen } from 'glyde'
import { mean, meter, type Handwork, type Tools } from './work'

const COLORS = ['#e0533a', '#f2c33b', '#5fb4dc', '#86c362', '#d98ad6', '#f4eedd'] as const
const COLS = 7, ROWS = 6, CELL = 52
type Cell = { x: number; y: number }
const same = (a: Cell, b: Cell) => a.x === b.x && a.y === b.y
const px = (c: Cell): [number, number] => [(c.x - (COLS - 1) / 2) * CELL, (c.y - (ROWS - 1) / 2) * CELL]

/** Lays wires between the pins of a board, where none may cross another, and then solders each end. */
export class Wiring implements Handwork {
  score: number | null = null
  pairs: [Cell, Cell][] = []
  /** The way that each wire surely can go. For tests. */
  readonly ways: Cell[][] = []
  private blocks: (Cell & { kind: number })[] = []
  wires: Cell[][] = []
  private drawing = -1
  private joints: { at: Cell; heat: number; done: boolean }[] = []
  private iron: number | null = null
  private power = 0
  constructor(private t: Tools) {
    const count = 3 + Math.round(t.hard * 3), taken = new Set<string>(), key = (c: Cell) => `${c.x},${c.y}`
    const free = (c: Cell) => c.x >= 0 && c.y >= 0 && c.x < COLS && c.y < ROWS && !taken.has(key(c))
    for (let tries = 0; this.ways.length < count && tries < 400; tries++) {
      const way: Cell[] = [{ x: Math.floor(t.dice() * COLS), y: Math.floor(t.dice() * ROWS) }]
      if (!free(way[0])) continue
      for (let long = 4 + Math.floor(t.dice() * 4); long > 0; long--) {
        const at = way.at(-1)!
        // It never comes back beside itself, so that its ends are far apart.
        const next = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => ({ x: at.x + x, y: at.y + y })).filter((c) => free(c) && way.slice(0, -1).every((w) => Math.abs(w.x - c.x) + Math.abs(w.y - c.y) > 1))
        if (!next.length) break
        way.push(next[Math.floor(t.dice() * next.length)])
      }
      if (way.length < 4) continue
      for (const c of way) taken.add(key(c))
      this.ways.push(way)
      this.pairs.push([way[0], way.at(-1)!])
    }
    for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) if (free({ x, y }) && t.dice() < 0.4) { this.blocks.push({ x, y, kind: Math.floor(t.dice() * 3) }); taken.add(key({ x, y })) }
    this.wires = this.pairs.map(() => [])
  }
  private get laid() { return this.pairs.every((p, i) => this.joined(i) && p) }
  joined(i: number): boolean { const w = this.wires[i]; return w.length > 1 && this.pairs[i].some((p) => same(p, w[0])) && this.pairs[i].some((p) => same(p, w.at(-1)!)) }
  hint() {
    if (this.power) return 'Current.'
    return this.joints.length ? 'Hold the iron on each joint, and let go while it is green.' : 'Drag a wire between pins of the same color. Wires must not cross.'
  }
  private cell(x: number, y: number): Cell { return { x: Math.round(x / CELL + (COLS - 1) / 2), y: Math.round(y / CELL + (ROWS - 1) / 2) } }
  down(x: number, y: number) {
    if (this.power) return
    if (this.joints.length) { const i = this.joints.findIndex((j) => !j.done && Math.hypot(px(j.at)[0] - x, px(j.at)[1] - y) < 28); if (i >= 0) this.iron = i; return }
    const c = this.cell(x, y), pin = this.pairs.findIndex((p) => p.some((q) => same(q, c)))
    if (pin >= 0) { this.drawing = pin; this.wires[pin] = [c]; this.t.sound('take'); return }
    // An unfinished wire goes on from its end.
    const loose = this.wires.findIndex((w) => w.some((q) => same(q, c)))
    if (loose >= 0) { this.drawing = loose; const w = this.wires[loose]; w.length = w.findIndex((q) => same(q, c)) + 1 }
  }
  move(x: number, y: number) {
    if (this.drawing < 0) return
    const to = this.cell(x, y), wire = this.wires[this.drawing]
    for (let i = 0; i < 16; i++) {
      const at = wire.at(-1)!, dx = to.x - at.x, dy = to.y - at.y
      if (!dx && !dy) return
      const steps = Math.abs(dx) >= Math.abs(dy) ? [{ x: at.x + Math.sign(dx), y: at.y }, { x: at.x, y: at.y + Math.sign(dy) }] : [{ x: at.x, y: at.y + Math.sign(dy) }, { x: at.x + Math.sign(dx), y: at.y }]
      const next = steps.find((c) => !same(c, at) && this.open(c))
      if (!next) return
      const back = wire.findIndex((q) => same(q, next))
      if (back >= 0) { wire.length = back + 1; continue }
      // Another wire that was here is cut.
      this.wires.forEach((w, k) => { if (k !== this.drawing && w.some((q) => same(q, next))) { this.wires[k] = []; this.t.sound('snap', 0.4) } })
      wire.push(next)
      if (this.pairs[this.drawing].some((q) => same(q, next))) { this.drawing = -1; this.t.sound('tap'); this.finished(); return }
    }
  }
  private open(c: Cell) {
    if (c.x < 0 || c.y < 0 || c.x >= COLS || c.y >= ROWS || this.blocks.some((b) => same(b, c))) return false
    const pin = this.pairs.findIndex((p) => p.some((q) => same(q, c)))
    return pin < 0 || pin === this.drawing
  }
  private finished() { if (this.laid) this.joints = this.pairs.flat().map((at) => ({ at, heat: 0, done: false })) }
  up() {
    this.drawing = -1
    if (this.iron === null) return
    const j = this.joints[this.iron]
    this.iron = null
    // A short touch does nothing.
    if (j.heat > 0.25) { j.done = true; this.t.sound(j.heat > 1 ? 'spark' : 'tap', 0.6) }
    if (this.joints.every((j) => j.done)) { this.power = 0.01; this.t.sound('good', 0.6) }
  }
  private get width() { return 0.3 - this.t.hard * 0.16 }
  step(dt: number) {
    if (this.iron !== null) {
      const j = this.joints[this.iron], before = j.heat
      j.heat += dt * (0.6 + this.t.hard * 0.35)
      if (Math.floor(before * 9) < Math.floor(j.heat * 9)) this.t.sound('solder', 0.4)
      if (j.heat > 1.15) this.up()
    }
    if (this.power && this.score === null && (this.power += dt) > 1.5) this.score = mean(this.joints.map((j) => { const from = 0.86 - this.width, off = j.heat < from ? from - j.heat : Math.max(0, j.heat - 0.86); return Math.max(0, 1 - off * 4.5) }))
  }
  draw(g: Pen, time: number) {
    g.rect(0, 0, COLS * CELL + 26, ROWS * CELL + 26, '#173325', { radius: 12 })
    g.rect(0, -2, COLS * CELL + 20, ROWS * CELL + 20, '#2f6e49', { radius: 10, to: '#22533a' })
    for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) { const [a, b] = px({ x, y }); g.circle(a, b, 4, '#1b4530'); g.circle(a, b, 2, '#d9b65a88') }
    for (const b of this.blocks) {
      const [x, y] = px(b)
      if (b.kind === 0) { g.rect(x, y, 36, 30, '#15191a', { radius: 3 }); for (const k of [-9, 0, 9]) { g.rect(x + k, y - 18, 4, 7, '#cfd2c4'); g.rect(x + k, y + 18, 4, 7, '#cfd2c4') } g.circle(x - 11, y - 8, 2.4, '#4a5254') }
      else if (b.kind === 1) { g.circle(x, y, 17, '#0f1418'); g.circle(x, y, 14, '#3f6f9a'); g.rect(x, y, 16, 3, '#c9dcea'); g.rect(x, y, 3, 16, '#c9dcea') }
      else { g.line([x - 22, y, x + 22, y], '#cfd2c4', { width: 3 }); g.rect(x, y, 28, 13, '#d9c39a', { radius: 6 }); g.rect(x - 6, y, 4, 13, '#a8432f'); g.rect(x, y, 4, 13, '#5a3c20'); g.rect(x + 7, y, 4, 13, '#e0a13a') }
    }
    this.wires.forEach((w, i) => {
      if (w.length < 2) return
      const p = w.flatMap(px)
      g.line(p, '#0c1a12', { width: 15 }); g.line(p, COLORS[i], { width: 9 }); g.line(p.map((v, k) => (k % 2 ? v - 2 : v)), '#ffffff44', { width: 2.4 })
      if (this.power) { const k = (time * 7 + i) % (w.length - 1), a = px(w[Math.floor(k)]), b = px(w[Math.floor(k) + 1]), f = k % 1; g.blend('add', (g) => { g.circle(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, 11, '#fff3c499') }) }
    })
    this.pairs.forEach((p, i) => p.forEach((c) => { const [x, y] = px(c); g.circle(x, y, 17, '#0c1a12'); g.circle(x, y, 14, COLORS[i]); g.circle(x, y, 6.5, '#0c1a12') }))
    for (const j of this.joints) {
      const [x, y] = px(j.at)
      if (j.heat > 0.02) { g.circle(x, y, 9, j.heat > 1 ? '#3a2b22' : '#dfe4e6'); g.circle(x - 2.5, y - 2.5, 3, '#ffffff') }
      if (!j.done) meter(g, x, y, 24, j.heat / 1.15, (0.86 - this.width) / 1.15, 0.86 / 1.15)
    }
    if (this.iron !== null) {
      const [x, y] = px(this.joints[this.iron].at)
      g.line([x + 5, y - 7, x + 38, y - 52], '#cfd2c4', { width: 6 }); g.line([x + 38, y - 52, x + 86, y - 116], '#c4452e', { width: 17 })
      for (let i = 0; i < 4; i++) { const f = (time * 0.7 + i / 4) % 1; g.circle(x + Math.sin(i * 9 + time * 2) * 8 * f - 4, y - 12 - f * 56, 5 + f * 9, `#ffffff${Math.round((1 - f) * 40).toString(16).padStart(2, '0')}` as '#fff') }
    }
  }
}
