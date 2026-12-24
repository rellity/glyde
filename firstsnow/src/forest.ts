// The deep forest. A seed gives an area that nobody has seen before: clearings, trails
// that join all of them, water, and who lives where.

import { clamp, hash, noise, smoothstep, type Bounds, type Land } from 'glyde'
import type { Animal } from './animals'

export const WIDE = 112
const TILE = 32
/** What a clearing is good for. */
export type Role = 'gate' | 'meadow' | 'pond' | 'camp' | 'den' | 'berries' | 'mud' | 'wolves'
export interface Clearing { column: number; row: number; radius: number; role: Role }
/** Every area has the first ones, and larger ones more. */
const ROLES: readonly Role[] = ['meadow', 'pond', 'camp', 'den', 'mud', 'berries', 'meadow', 'wolves', 'pond', 'meadow', 'berries', 'mud', 'meadow', 'den', 'camp', 'wolves']

const toLine = (c: number, r: number, a: Clearing, b: Clearing): number => {
  const dx = b.column - a.column, dy = b.row - a.row
  const k = clamp(((c - a.column) * dx + (r - a.row) * dy) / (dx * dx + dy * dy || 1), 0, 1)
  return Math.hypot(c - a.column - dx * k, r - a.row - dy * k)
}

export class Forest {
  readonly clearings: Clearing[] = []
  readonly trails: (readonly [Clearing, Clearing])[] = []
  /** Where the stream is, or null when there is none. */
  private stream: number | null

  constructor(readonly seed: number) {
    let n = 0
    const chance = () => hash(seed * 1009 + ++n, n * 31)
    const gate: Clearing = { column: 56, row: 100, radius: 5, role: 'gate' }
    // One in most cells of a grid, moved a little: spread out, but in no pattern.
    const spots: { column: number; row: number }[] = []
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) if (chance() > 0.28) spots.push({ column: Math.round(18 + c * 25 + (chance() - 0.5) * 13), row: Math.round(16 + r * 21 + (chance() - 0.5) * 11) })
    for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(chance() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]] }
    const places = spots.filter((s) => Math.hypot(s.column - gate.column, s.row - gate.row) > 16).map((s, i): Clearing => ({ ...s, role: ROLES[i], radius: ROLES[i] === 'pond' ? 9 : ROLES[i] === 'meadow' ? 7 + chance() * 3 : 5 + chance() * 1.5 }))
    this.clearings.push(gate, ...places)
    // Each joins the nearest that is already joined, so all of them can be reached.
    const rest = [...places], joined = [gate]
    const far = (a: Clearing, b: Clearing) => Math.hypot(a.column - b.column, a.row - b.row)
    while (rest.length) {
      let best = [0, joined[0]] as [number, Clearing], least = Infinity
      rest.forEach((p, i) => { for (const j of joined) if (far(p, j) < least) { least = far(p, j); best = [i, j] } })
      const [next] = rest.splice(best[0], 1)
      this.trails.push([best[1], next])
      joined.push(next)
    }
    // A few more, or every way would be the way back.
    for (const a of places) for (const b of places) if (a.column < b.column && far(a, b) < 34 && chance() < 0.3 && !this.trails.some((t) => t.includes(a) && t.includes(b))) this.trails.push([a, b])
    this.stream = chance() < 0.65 ? 30 + chance() * 40 : null
  }

  river(column: number): number { return this.stream === null ? -99 : this.stream + Math.sin(column * 0.09 + this.seed) * 6 + Math.sin(column * 0.23) * 2 }

  tileAt(c: number, r: number): { ground: string; object: string | null } {
    const { seed } = this
    const at = noise(c / 3 + seed, r / 3) - 0.5
    let trail = 99, open = 0, wet = -9, near: Clearing | null = null
    for (const [a, b] of this.trails) trail = Math.min(trail, toLine(c + at * 2, r + at * 2, a, b))
    for (const p of this.clearings) {
      const far = Math.hypot(c - p.column, r - p.row) + at * 3, k = 1 - smoothstep(p.radius * 0.75, p.radius * 1.15, far)
      if (k > open) { open = k; near = p }
      if (p.role === 'pond') wet = Math.max(wet, 1 - far / 4.6)
    }
    const water = Math.abs(r - this.river(c)), chance = hash(c + seed * 1009, r), kind = hash(r + 7000, c + seed * 1009)
    if (wet > 0) return { ground: 'water', object: null }
    if (water < 1.7) return trail < 1.4 ? { ground: 'bridge', object: null } : { ground: 'water', object: null }
    if (trail < 0.7 && open < 0.5) return { ground: 'path', object: null }
    const deep = noise(c / 8 + seed * 3, r / 8), edge = Math.min(c, r, WIDE - 1 - c, WIDE - 1 - r)
    const ground = open > 0.6 ? (noise(c / 4, r / 4 + seed) > 0.55 ? 'dry' : 'grass') : deep > 0.5 ? 'field' : 'grass'
    if (edge < 6) return { ground, object: edge < 4 || chance < 0.65 ? 'pine' : null }
    if (wet > -0.35 || water < 3) return { ground: 'grass', object: trail > 1.6 && chance < 0.34 ? (kind < 0.7 ? 'reeds' : 'rock') : null }
    if (trail < 1.6) return { ground, object: null }
    const trees = (0.14 + 0.24 * deep) * (1 - open), role = near && open > 0.4 ? near.role : null
    if (chance < trees) return { ground, object: kind < 0.86 ? 'pine' : 'birch' }
    const some = chance - trees
    if (role === 'den' && some < 0.2) return { ground, object: 'rock' }
    if (role === 'berries' && some < 0.2) return { ground, object: kind < 0.75 ? 'berries' : 'bush' }
    if (role === 'mud' && some < 0.14) return { ground: 'path', object: kind < 0.5 ? 'stump' : 'bush' }
    if (role === 'mud' && open > 0.8) return { ground: 'path', object: null }
    if (some < 0.05) return { ground, object: kind < 0.3 ? 'bush' : kind < 0.4 ? 'berries' : kind < 0.55 ? 'rock' : kind < 0.75 ? 'stump' : 'fallen' }
    if (some < 0.05 + open * 0.16) return { ground, object: kind < 0.75 ? 'tall' : 'flowers' }
    return { ground, object: chance > 0.95 ? 'tall' : null }
  }

  fill = (land: Land, part: Bounds): void => {
    for (let r = part.top; r < part.bottom; r++) for (let c = part.left; c < part.right; c++) {
      const { ground, object } = this.tileAt(c, r)
      land.ground(c, r, ground)
      if (object) land.put(c, r, object)
    }
    const add = (kind: Animal, c: number, r: number, herd = -1) => {
      for (let i = 0; i < 9; i++) {
        const x = Math.round(c) + i % 3 - (i ? 1 : 0), y = Math.round(r) + Math.floor(i / 3), { ground, object } = this.tileAt(x, y)
        if ((ground === 'water') === (kind === 'duck') && (!object || object === 'tall' || object === 'flowers')) { land.add('animal', { x: (x + 0.5) * TILE, y: (y + 0.5) * TILE, kind, herd }); return }
      }
    }
    this.clearings.forEach(({ column: c, row: r, role }, i) => {
      const around = (kind: Animal, n: number, far: number, herd = -1) => { for (let k = 0; k < n; k++) add(kind, c + Math.cos(k * 2.4 + i) * far, r + Math.sin(k * 2.4 + i) * far, herd) }
      const more = hash(i, this.seed + 400)
      if (role === 'gate') land.put(c - 2, r + 1, 'lampLit').put(c + 2, r + 2, 'stump')
      else if (role === 'camp') {
        for (let y = -1; y < 3; y++) for (let x = -2; x < 3; x++) land.put(c + x, r + y, null)
        land.put(c, r - 1, 'chest', { way: 'south' }).put(c + 1, r - 1, 'crate').put(c - 2, r, 'woodpile').put(c + 2, r + 1, 'stump').put(c - 1, r + 2, 'lamp')
        around('raccoon', 1, 4)
      } else if (role === 'meadow') { add('stag', c, r, i); around('deer', 2 + Math.floor(more * 3), 2.4, i) } else if (role === 'pond') { around('duck', 3 + Math.floor(more * 2), 2.4); add('raccoon', c + 6, r) } else if (role === 'den') add('bear', c, r)
      else if (role === 'berries') { if (more < 0.4) add('bear', c, r); else add('fox', c, r) } else if (role === 'mud') around('boar', 1 + Math.round(more), 2)
      else around('wolf', 2 + Math.round(more), 2, i)
    })
    for (let r = Math.floor(part.top / 8) * 8; r < part.bottom; r += 8) for (let c = Math.floor(part.left / 8) * 8; c < part.right; c += 8) {
      const dice = hash(c + 9000, r + this.seed * 1009)
      if (Math.min(c, r, WIDE - c, WIDE - r) < 10 || Math.hypot(c - 56, r - 100) < 10) continue
      if (dice < 0.24) add('rabbit', c + 3, r + 3); else if (dice < 0.28) add('fox', c + 3, r + 4); else if (dice < 0.32) add('raccoon', c + 4, r + 3)
    }
  }
}
