// Small models made of round and straight shapes, looked at from the angle of the
// game and turned into pixels. x goes down to the right in the picture, y down to
// the left, z up. One tile is 32 wide.

export type Vec = readonly [number, number, number]
/** 0xrrggbb, or one for each place. */
export type Paint = number | ((x: number, y: number, z: number) => number)
interface Shape { far(x: number, y: number, z: number): number; paint: Paint; /** Runs into the one before it. */ soft: number }

const hypot = Math.hypot, { min, max, abs } = Math
/** A model. Each function adds one shape and returns the model. */
export class Model {
  shapes: Shape[] = []
  /** Reach of the whole thing, to look only there. */
  constructor(readonly size = 80) {}
  add(far: Shape['far'], paint: Paint, soft = 0): this { this.shapes.push({ far, paint, soft }); return this }
  ball([a, b, c]: Vec, r: number | Vec, paint: Paint, soft = 0): this {
    if (typeof r === 'number') return this.add((x, y, z) => hypot(x - a, y - b, z - c) - r, paint, soft)
    const [p, q, s] = r, least = min(p, q, s)
    return this.add((x, y, z) => (hypot((x - a) / p, (y - b) / q, (z - c) / s) - 1) * least, paint, soft)
  }
  /** Thick line, with its own radius at each end. */
  limb([ax, ay, az]: Vec, [bx, by, bz]: Vec, r: number, paint: Paint, soft = 0, r2 = r): this {
    const dx = bx - ax, dy = by - ay, dz = bz - az, long = dx * dx + dy * dy + dz * dz || 1
    return this.add((x, y, z) => {
      const t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / long))
      return hypot(x - ax - dx * t, y - ay - dy * t, z - az - dz * t) - (r + (r2 - r) * t)
    }, paint, soft)
  }
  box([ax, ay, az]: Vec, [bx, by, bz]: Vec, paint: Paint, round = 0): this {
    const cx = (ax + bx) / 2, cy = (ay + by) / 2, cz = (az + bz) / 2, hx = abs(bx - ax) / 2 - round, hy = abs(by - ay) / 2 - round, hz = abs(bz - az) / 2 - round
    return this.add((x, y, z) => {
      const p = abs(x - cx) - hx, q = abs(y - cy) - hy, s = abs(z - cz) - hz
      return hypot(max(p, 0), max(q, 0), max(s, 0)) + min(max(p, q, s), 0) - round
    }, paint)
  }
  /** Upright, from z `low` to `high`, with a radius at both ends. */
  cone(cx: number, cy: number, low: number, high: number, r0: number, r1: number, paint: Paint, ragged = 0): this {
    return this.add((x, y, z) => {
      const t = max(0, min(1, (z - low) / (high - low)))
      const a = ragged ? Math.sin(Math.atan2(y - cy, x - cx) * 7 + high) * ragged * (1 - t) : 0
      return max((hypot(x - cx, y - cy) - (r0 + (r1 - r0) * t) - a) * 0.75, low - z, z - high)
    }, paint)
  }
  /** Everything of another model, turned around its middle and moved. */
  put(other: Model, turn = 0, [a, b, c]: Vec = [0, 0, 0]): this {
    const s = Math.sin(-turn), k = Math.cos(-turn)
    for (const o of other.shapes) {
      const { far, paint } = o
      this.shapes.push({
        far: (x, y, z) => far((x - a) * k - (y - b) * s, (x - a) * s + (y - b) * k, z - c), soft: o.soft,
        paint: typeof paint === 'number' ? paint : (x, y, z) => paint((x - a) * k - (y - b) * s, (x - a) * s + (y - b) * k, z - c),
      })
    }
    return this
  }
}

/** Height of a step up, in the picture. */
export const UP = Math.sqrt(1.5)
/** Towards the viewer. */
const EYE: Vec = [1, 1, 1 / UP]
const EYE_LONG = hypot(...EYE)
const LIGHT: Vec = [0.24, 0.62, 0.75]

export class Picture {
  readonly px: Uint32Array
  readonly depth: Float32Array
  constructor(readonly w: number, readonly h: number) { this.px = new Uint32Array(w * h); this.depth = new Float32Array(w * h).fill(-1e9) }
  get(x: number, y: number): number { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.px[y * this.w + x] : 0 }
  set(x: number, y: number, c: number, alpha = 255): void { if (c < 0) alpha = 0; if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = (c | alpha << 24) >>> 0 }
  paste(p: Picture, x: number, y: number): this { for (let v = 0; v < p.h; v++) for (let u = 0; u < p.w; u++) { const c = p.px[v * p.w + u]; if (c) this.px[(y + v) * this.w + x + u] = c } return this }
  bytes(): Uint8Array { const out = new Uint8Array(this.px.length * 4); this.px.forEach((c, i) => out.set([c >> 16 & 255, c >> 8 & 255, c & 255, c >>> 24], i * 4)); return out }
}

/** Brighter or darker. Shadows get a little blue, and light a little yellow. */
export function tone(c: number, by: number): number {
  const cool = max(0, 1 - by), warm = max(0, by - 1)
  const part = (v: number, k: number) => max(0, min(255, Math.round(v * by * k)))
  return part(c >> 16 & 255, 1 - cool * 0.22 + warm * 0.1) << 16 | part(c >> 8 & 255, 1 - cool * 0.08) << 8 | part(c & 255, 1 + cool * 0.28 - warm * 0.2)
}
const STEPS = [0.5, 0.68, 0.86, 1, 1.14]

export interface Shot {
  /** Where the 0, 0, 0 of the model is in the picture. */
  x: number; y: number
  /** Turn the model first. */
  turn?: number
  outline?: number | null
  /** Light in steps, or smooth. */
  steps?: boolean
}
/** One picture of a model. */
export function render(model: Model, w: number, h: number, { x: ox, y: oy, turn = 0, outline = 0x15131f }: Shot): Picture {
  const out = new Picture(w, h)
  const s = Math.sin(-turn), k = Math.cos(-turn), { shapes, size } = model
  // Behind the eye of everything that fits into the picture, or high things would lose their tops.
  const from = max(size, oy * 1.7 + 40)
  let hit = 0
  const field = (X: number, Y: number, z: number): number => {
    const x = X * k - Y * s, y = X * s + Y * k
    let d = 1e9
    for (let i = 0; i < shapes.length; i++) {
      const o = shapes[i], n = o.far(x, y, z)
      if (o.soft && i) {
        const m = max(o.soft - abs(d - n), 0) / o.soft
        if (n < d) hit = i
        d = min(d, n) - m * m * o.soft / 4
      } else if (n < d) { d = n; hit = i }
    }
    return d
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const px = i + 0.5 - ox, py = j + 0.5 - oy
    // A point of the ray, and then from the front to the back.
    const bx = py + px / 2, by = py - px / 2
    let t = from, found = false
    for (let n = 0; n < 200 && t > -size; n++) {
      const d = field(bx + EYE[0] * t / EYE_LONG, by + EYE[1] * t / EYE_LONG, EYE[2] * t / EYE_LONG)
      if (d < 0.06) { found = true; break }
      t -= max(d * 0.8, 0.08)
    }
    if (!found) continue
    const X = bx + EYE[0] * t / EYE_LONG, Y = by + EYE[1] * t / EYE_LONG, Z = EYE[2] * t / EYE_LONG
    if (Z < -0.6) continue
    field(X, Y, Z)
    const { paint } = shapes[hit]
    const base = typeof paint === 'number' ? paint : paint(X * k - Y * s, X * s + Y * k, Z)
    const e = 0.35
    const nx = field(X + e, Y, Z) - field(X - e, Y, Z), ny = field(X, Y + e, Z) - field(X, Y - e, Z), nz = field(X, Y, Z + e) - field(X, Y, Z - e)
    const long = hypot(nx, ny, nz) || 1
    // The upper parts are in the open, the lower ones less.
    const lit = (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / long
    out.set(i, j, tone(base, STEPS[max(0, min(4, Math.floor(lit * 3.2 + 1.35)))]))
    out.depth[j * w + i] = t
  }
  if (outline === null) return out
  const old = out.px.slice(), { depth } = out
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const at = j * w + i
    const near = [i > 0 ? at - 1 : -1, i < w - 1 ? at + 1 : -1, j > 0 ? at - w : -1, j < h - 1 ? at + w : -1].filter((n) => n >= 0)
    if (!old[at]) { if (near.some((n) => old[n])) out.set(i, j, outline) }
    // A part that is well behind another one gets a darker edge there.
    else if (near.some((n) => old[n] && depth[n] - depth[at] > 5)) out.set(i, j, tone(old[at] & 0xffffff, 0.62))
  }
  return out
}

/** Random, but the same each time. */
export function chance(x: number, y = 0, z = 0): number {
  let h = Math.imul(Math.floor(x), 0x27d4eb2d) ^ Math.imul(Math.floor(y), 0x165667b1) ^ Math.imul(Math.floor(z), 0x1b873593)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 8) / 0x1000000
}
export const pick = <T>(list: readonly T[], at: number): T => list[max(0, min(list.length - 1, Math.floor(at * list.length)))]
export function blend(a: number, b: number, t: number): number {
  const part = (s: number) => Math.round((a >> s & 255) + ((b >> s & 255) - (a >> s & 255)) * t) << s
  return part(16) | part(8) | part(0)
}

/** The top of one tile: a diamond, drawn by the place in the tile from 0 to 32. Its front edges go down a little further, so that nothing shines through between two of them. */
export function flat(paint: (x: number, y: number, i: number, j: number) => number, skirt = 2): Picture {
  const out = new Picture(64, 32 + skirt)
  for (let j = 0; j < 32 + skirt; j++) for (let i = 0; i < 64; i++) {
    const row = min(j, 31)
    // Exactly the pixels that no neighbor has.
    const half = row < 16 ? row * 2 + 1 : (31 - row) * 2 + 1
    const inside = abs(i + 0.5 - 32) < half
    if (!inside) {
      // Below the lower edges.
      let up = 0
      for (let n = 1; n <= skirt && !up; n++) { const r = j - n; if (r >= 16 && r < 32 && abs(i + 0.5 - 32) < (31 - r) * 2 + 1) up = out.get(i, r) }
      if (up) out.set(i, j, tone(up & 0xffffff, 0.8))
      continue
    }
    if (j > 31) { const up = out.get(i, 31); if (up) out.set(i, j, tone(up & 0xffffff, 0.8)); continue }
    const x = (row + 0.5) + (i + 0.5 - 32) / 2, y = (row + 0.5) - (i + 0.5 - 32) / 2
    out.set(i, j, paint(x, y, i, j))
  }
  return out
}
/** Pictures of the same size, side by side, eight in a row. */
export function sheet(list: readonly Picture[], columns = 8): Picture {
  const w = max(...list.map((p) => p.w)), h = max(...list.map((p) => p.h))
  const out = new Picture(w * min(columns, list.length), h * Math.ceil(list.length / columns))
  // At the bottom, in the middle.
  list.forEach((p, i) => out.paste(p, (i % columns) * w + Math.floor((w - p.w) / 2), Math.floor(i / columns) * h + h - p.h))
  return out
}
