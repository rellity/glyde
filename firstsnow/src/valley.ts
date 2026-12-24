// The valley. Everything here follows from the place alone, so each piece is the same whenever it is made.

import { clamp, hash, noise, smoothstep, type Bounds, type Land } from 'glyde'
import { hide, house } from './build'
import type { Animal } from './animals'

export const SIZE = 192, TILE = 32
/** The back corner of the cabin. It is 6 by 6 tiles. */
export const HOME = { column: 93, row: 80 }
/** In front of the door, at the smokehouse, at the bed. */
export const DOORSTEP = { x: 96.5 * TILE, y: 87.6 * TILE }
export const SMOKEHOUSE = { column: 101, row: 84 }
export const BED = { column: 94, row: 80 }
export const STOVE = { column: 98, row: 80 }

export interface Hut { column: number; row: number; holds: string }
export const huts: readonly Hut[] = [
  { column: 58, row: 62, holds: 'string' }, { column: 138, row: 60, holds: 'soap' },
  { column: 132, row: 128, holds: 'boots' }, { column: 60, row: 132, holds: 'bag' },
]
export const hides: readonly (readonly [column: number, row: number])[] = [[76, 97], [116, 70], [112, 122], [74, 118], [150, 98], [40, 84]]
const meadows: readonly (readonly [column: number, row: number, radius: number])[] = [
  [78, 92, 8], [118, 76, 9], [108, 126, 9], [70, 122, 8], [148, 104, 10], [36, 88, 10], [80, 56, 10], [120, 40, 10], [40, 40, 9], [156, 40, 9], [150, 150, 10], [90, 156, 11], [36, 150, 10],
]
/** Deer stay together, each herd around a place of its own. */
export const herds: readonly (readonly [column: number, row: number])[] = [[77, 93], [119, 77], [107, 127], [69, 121], [149, 103], [37, 87], [81, 57], [121, 41], [91, 155]]
const boars: readonly (readonly [column: number, row: number])[] = [[84, 70], [128, 90], [122, 112], [58, 108], [50, 76], [142, 74], [104, 58], [96, 138]]

const foxes: readonly (readonly [column: number, row: number])[] = [[88, 60], [130, 82], [66, 104], [100, 134], [44, 60]]
/** They live near houses, because there is always something to eat. */
const raccoons: readonly (readonly [column: number, row: number])[] = [[108, 86], [62, 70], [140, 66], [134, 134]]
/** Columns in which ducks swim on the river. */
const ducks: readonly number[] = [70, 88, 108, 130, 54]
/** The middle of the river. It comes from the west, and winds. */
export const river = (column: number): number => 108 + Math.sin(column * 0.07) * 5 + Math.sin(column * 0.19 + 2) * 1.6
/** Where the deep forest begins. */
export const GATE = { column: 92, row: 44 }
const BRIDGES = [96, 46, 142]

/** From the cabin to the bridge, and on to the huts. */
const trails: readonly (readonly [number, number])[][] = [
  [[96, 86], [96, 104], [96, 118], [110, 127], [133, 132]],
  [[96, 118], [80, 124], [62, 136]],
  [[96, 90], [80, 84], [68, 72], [60, 66]],
  [[96, 90], [112, 84], [126, 70], [140, 64]],
  [[80, 84], [84, 72], [92, 60], [92, 45]],
]
function toTrail(c: number, r: number): number {
  let least = 99
  for (const t of trails) for (let i = 1; i < t.length; i++) {
    const [ax, ay] = t[i - 1], [bx, by] = t[i], dx = bx - ax, dy = by - ay
    const k = clamp(((c - ax) * dx + (r - ay) * dy) / (dx * dx + dy * dy), 0, 1)
    least = Math.min(least, Math.hypot(c - ax - dx * k, r - ay - dy * k))
  }
  return least
}

export interface Ground { ground: string; object: string | null }
/** What is on a tile, without the houses. */
export function tileAt(c: number, r: number, winter = false): Ground {
  const water = Math.abs(r - river(c)), wind = noise(c / 3, r / 3) - 0.5
  const trail = toTrail(c + wind, r + wind)
  if (water < 2.2) return { ground: BRIDGES.some((b) => c === b || c === b + 1) ? 'bridge' : 'water', object: null }
  if (trail < 0.75) return { ground: winter ? 'snow' : 'path', object: null }
  let open = 0
  for (const [x, y, radius] of meadows) open = Math.max(open, 1 - smoothstep(radius * 0.75, radius * 1.15, Math.hypot(c - x, r - y) + wind * 3))
  open = Math.max(open, 1 - smoothstep(7, 11, Math.hypot(c - 97, r - 85) + wind * 3))
  for (const h of huts) open = Math.max(open, 1 - smoothstep(4, 6, Math.hypot(c - h.column - 1.5, r - h.row - 2)))
  for (const [x, y] of hides) open = Math.max(open, 1 - smoothstep(2.4, 3.4, Math.hypot(c - x - 0.5, r - y - 1)))
  open = Math.max(open, 1 - smoothstep(3, 5, Math.hypot(c - GATE.column, r - GATE.row) + wind * 3))
  // The mountains all around are forest that nobody gets through.
  const edge = Math.min(c, r, SIZE - 1 - c, SIZE - 1 - r)
  const deep = noise(c / 7 + 20, r / 7)
  const chance = hash(c + 1000, r), kind = hash(r + 7000, c)
  const ground = winter ? 'snow' : open > 0.6 ? (noise(c / 4, r / 4 + 9) > 0.55 ? 'dry' : 'grass') : deep > 0.62 ? 'field' : 'grass'
  if (edge < 7) return { ground, object: edge < 5 || chance < 0.6 ? 'pine' : null }
  if (water < 4) return { ground: winter ? 'snow' : 'grass', object: chance < 0.3 && BRIDGES.every((b) => Math.abs(c - b - 0.5) > 2) ? (water < 3.2 && !winter ? 'reeds' : kind < 0.3 ? 'rock' : 'flowers') : null }
  if (trail < 1.6) return { ground, object: null }
  const trees = (0.06 + 0.2 * deep) * (1 - open)
  let object: string | null = null
  if (chance < trees) object = kind < 0.72 + deep * 0.2 ? 'pine' : 'birch'
  else if (chance < trees + 0.035) object = kind < 0.35 ? 'bush' : kind < 0.5 ? 'berries' : kind < 0.65 ? 'rock' : kind < 0.8 ? 'stump' : 'fallen'
  else if (chance < trees + 0.035 + open * 0.16) object = kind < 0.65 ? 'tall' : 'flowers'
  else if (chance > 0.97) object = kind < 0.6 ? 'flowers' : 'tall'
  // Nothing in the way right in front of the house.
  if (object && Math.hypot(c - 97, r - 85) < 6.5) object = null
  if (winter && (object === 'flowers' || object === 'berries' || object === 'reeds')) object = null
  return { ground, object }
}

export function home(land: Land): void {
  const { column, row } = HOME
  house(land, {
    column, row, width: 6, depth: 6, floors: 2, doors: [[3, 5, 'south']],
    windows: [[1, 5, 'south'], [5, 2, 'east'], [5, 4, 'east'], [4, 5, 'south', 1], [1, 5, 'south', 1], [5, 3, 'east', 1]],
  })
  for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) if (c === 6 || r === 6) land.put(column + c, row + r, null)
  land.stairs(column, row + 4, 'north', 'stairs')
  land.put(STOVE.column, STOVE.row, 'stove').put(column + 3, row, 'cupboard', { way: 'south' }).put(column + 5, row + 3, 'table').put(column + 4, row + 3, 'chair', { way: 'east' })
  land.put(BED.column, BED.row, 'bed', { level: 1 }).put(column + 5, row, 'chest', { way: 'south', level: 1 }).put(column + 5, row + 5, 'barrel', { level: 1 })
  land.put(SMOKEHOUSE.column, SMOKEHOUSE.row, 'smokehouse').put(column - 2, row + 3, 'woodpile').put(column - 2, row + 4, 'woodpile').put(column - 3, row + 1, 'well').put(column + 5, row + 7, 'lampLit')
  for (let c = 0; c < 4; c++) land.wall(SMOKEHOUSE.column + c - 1, SMOKEHOUSE.row - 3, 'north', 'fence')
}

/** Makes a part of it. */
export function valley(land: Land, part: Bounds, winter = false): void {
  for (let r = part.top; r < part.bottom; r++) for (let c = part.left; c < part.right; c++) {
    const { ground, object } = tileAt(c, r, winter)
    land.ground(c, r, ground)
    if (object) land.put(c, r, object)
  }
  home(land)
  huts.forEach(({ column, row }, i) => {
    for (let r = 0; r < 6; r++) for (let c = -1; c < 5; c++) land.put(column + c, row + r, null)
    house(land, { column, row, width: 4, depth: 4, doors: [[2, 3, 'south']], windows: [[3, 1, 'east'], [0, 3, 'south']] })
    land.put(column, row, i % 2 ? 'cupboard' : 'chest', { way: 'south' }).put(column + 2, row, i % 2 ? 'chest' : 'cupboard', { way: 'south' }).put(column, row + 2, i % 2 ? 'barrel' : 'crate')
    land.put(column + 5, row + 1, 'woodpile')
  })
  for (const [c, r] of hides) hide(land, c, r)
  land.put(GATE.column - 2, GATE.row, 'rock').put(GATE.column + 2, GATE.row - 1, 'rock').put(GATE.column + 2, GATE.row + 1, 'lampLit')
  if (winter) return

  const add = (kind: Animal, c: number, r: number, herd = -1) => {
    // Next to it, if something is there.
    for (let i = 0; i < 9; i++) {
      const x = Math.round(c) + i % 3 - (i ? 1 : 0), y = Math.round(r) + Math.floor(i / 3)
      const { ground, object } = tileAt(x, y)
      if (ground !== 'water' && (!object || object === 'tall' || object === 'flowers')) { land.add('animal', { x: (x + 0.5) * TILE, y: (y + 0.5) * TILE, kind, herd }); return }
    }
  }
  herds.forEach(([c, r], herd) => {
    const n = 3 + Math.floor(hash(herd, 5) * 2)
    for (let i = 0; i < n; i++) add(i ? 'deer' : 'stag', c + Math.cos(i * 2.4 + herd) * (1 + i), r + Math.sin(i * 2.4 + herd) * (1 + i), herd)
  })
  boars.forEach(([c, r]) => add('boar', c, r))
  foxes.forEach(([c, r]) => add('fox', c, r))
  raccoons.forEach(([c, r]) => add('raccoon', c, r))
  ducks.forEach((c) => { for (let i = 0; i < 4; i++) land.add('animal', { x: (c + i * 0.9) * TILE, y: (river(c + i * 0.9) + Math.sin(i * 2.4)) * TILE, kind: 'duck', herd: -1 }) })
  for (let r = Math.floor(part.top / 8) * 8; r < part.bottom; r += 8) for (let c = Math.floor(part.left / 8) * 8; c < part.right; c += 8) {
    const far = Math.min(c, r, SIZE - c, SIZE - r)
    if (hash(c + 9000, r) < 0.3 && far > 12 && Math.hypot(c - 97, r - 85) > 13) add('rabbit', c + 1 + hash(c, r) * 5, r + 1 + hash(r, c) * 5)
  }
}

/** How bright the sky is, by the hour. */
const SKY: readonly (readonly [hour: number, r: number, g: number, b: number])[] = [
  [6, 214, 196, 198], [7.5, 232, 206, 190], [9.5, 250, 246, 238], [15, 255, 250, 240], [17.5, 250, 212, 160], [19, 206, 132, 124], [20.3, 104, 104, 164], [21.5, 72, 86, 146], [24, 62, 76, 134],
]
export const hourOf = (time: number): number => 6 + time * 18
export function skyAt(time: number, grey = 0): readonly [number, number, number] {
  const hour = hourOf(time)
  let i = 1
  while (i < SKY.length - 1 && SKY[i][0] < hour) i++
  const a = SKY[i - 1], b = SKY[i], k = clamp((hour - a[0]) / (b[0] - a[0]), 0, 1)
  const mix = (j: 1 | 2 | 3) => a[j] + (b[j] - a[j]) * k
  const r = mix(1), g = mix(2), bl = mix(3), all = (r + g + bl) / 3
  return [r + (all * 0.86 - r) * grey, g + (all * 0.9 - g) * grey, bl + (all - bl) * grey]
}
export const nameOf = (time: number): string => {
  const h = hourOf(time)
  return h < 9 ? 'early morning' : h < 12 ? 'morning' : h < 15 ? 'midday' : h < 18 ? 'afternoon' : h < 20.3 ? 'evening' : 'night'
}
