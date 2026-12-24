// Draws the placeholder art: bun firstsnow/tools/make.ts
// The animals and the hunter are files of Aseprite. Once you change them there, do not run this again, or they are overwritten.
import { writeAseprite } from '../../tests/aseprite'
import { writePng } from '../../packages/glyde/src/tool/aseprite'
import { chance, flat, Model, pick, Picture, render, sheet, tone, UP, type Paint, type Vec } from './render'

const to = (file: string) => new URL('../art/' + file, import.meta.url)
/** With names of files, only those are drawn: `bun firstsnow/tools/make.ts deer boar` */
const wanted = (file: string) => process.argv.length < 3 || process.argv.slice(2).some((n) => file.startsWith(n))
const png = async (file: string, make: () => Picture) => { if (wanted(file)) { const p = make(); await Bun.write(to(file), writePng(p.w, p.h, p.bytes())) } }
const { sin, cos, PI, floor, abs, max, min } = Math

// ---------------------------------------------------------------- ground

const GRASS = [0x5f7a3c, 0x688442, 0x587238, 0x71904a], DRY = [0x8f8a4e, 0x9d9657, 0x807c46], EARTH = [0x7d6248, 0x876a4e, 0x715841], STONE = [0x8a8d92, 0x9a9da2, 0x74777f]
/** Little blades on an even color. */
function meadow(seed: number, base: readonly number[], blades: number): Picture {
  const p = flat((x, y) => (chance(x, y, seed) < 0.1 ? base[2] : chance(x + 40, y, seed) < 0.1 ? base[1] : base[0]))
  for (let n = 0; n < blades; n++) {
    const a = 3 + chance(n, seed, 1) * 26, b = 3 + chance(n, seed, 2) * 26, i = Math.round(32 + a - b), j = Math.round((a + b) / 2)
    p.set(i, j, pick([base[1], base[2], base[3] ?? base[1]], chance(n, seed, 3)))
    if (j > 1 && p.get(i, j - 1)) p.set(i, j - 1, base[3] ?? base[1])
  }
  return p
}
const path = (seed: number) => flat((x, y) => { const c = chance(x / 1.5, y / 1.5, seed); return c < 0.07 ? STONE[0] : c < 0.2 ? EARTH[2] : c > 0.86 ? EARTH[1] : EARTH[0] })
const water = (seed: number) => flat((x, y, i, j) => { const c = chance((i + j * 7) / 9, j, seed); return c > 0.94 ? 0x8fc3d6 : c > 0.82 ? 0x4f8ca8 : 0x3f7796 })
const PLANK = [0x9a7248, 0xa87e52, 0x8a643e]
const planks = (seed: number, across: boolean) => flat((x, y) => { const u = across ? x : y, v = across ? y : x, n = floor(u / 5.4); return u % 5.4 < 0.8 ? 0x5f4329 : chance(n, floor((v + n * 13) / 17), seed) < 0.1 && v % 17 < 0.9 ? 0x5f4329 : PLANK[floor(chance(n, seed) * 3)] })
const snow = (seed: number) => flat((x, y) => (chance(x, y, seed) > 0.93 ? 0xffffff : chance(x / 3, y / 2, seed) > 0.8 ? 0xd9e4ef : 0xe8eff6))
const field = (seed: number) => flat((x, y) => (chance(x, y, seed) < 0.12 ? 0x6a5a3f : chance(x + 9, y, seed) < 0.3 ? 0x6f7a42 : 0x5a6637))
/** Only a strip along one side, with an uneven edge. */
function ragged(from: Picture, way: number, seed: number): Picture {
  const cut = flat((x, y, i, j) => {
    const [far, along] = [[y, x], [32 - x, y], [32 - y, x], [x, y]][way]
    const reach = 3.2 + chance(along / 2.2, way, seed) * 5 + sin(along * 0.4) * 1.2
    return far < reach && from.get(i, j) ? from.get(i, j) & 0xffffff : -1
  }, 0)
  const out = new Picture(64, 34)
  cut.px.forEach((c, i) => { if (c !== 0xffffffff) out.px[i] = c })
  return out
}
const grounds = [
  ...[1, 2, 3, 4, 5, 6].map((s) => meadow(s, GRASS, 4 + s % 3)), ...[7, 8].map((s) => meadow(s, DRY, 10)),
  ...[1, 2, 3, 4].map(path), ...[1, 2, 3, 4].map(water),
  planks(1, false), planks(2, false), planks(3, true), planks(4, true), ...[1, 2].map(snow), ...[1, 2].map(field),
  ...[meadow(1, GRASS, 4), meadow(7, DRY, 10), field(1), snow(1)].flatMap((p, n) => [0, 1, 2, 3].map((way) => ragged(p, way, n))),
]
await png('ground.png', () => sheet(grounds))

// ----------------------------------------------------------------- walls

/** Things that stand on a tile: its back corner is 0, 0, and its front corner is at the bottom of the picture. */
const onTile = (m: Model, w: number, h: number, columns = 1, rows = 1, outline: number | null = 0x15131f) => {
  const front = render(m, w, h, { x: w / 2 - (columns - rows) * 32, y: h - (columns + rows) * 16, outline })
  return front
}
const LOG: Paint = (x, y, z) => { const n = floor(z / 7.85); return pick([0x8b6138, 0x7f5832, 0x966b40], chance(n, floor((x + y + n * 23) / 40))) }
const HIGH = 48 / UP, LOW = 7.85
/** A row of logs along x, on the back edge of a tile. The west wall is the same one turned. */
function logs(from: number, till: number, height: number, side: 0 | 1, m = new Model()): Model {
  const n = Math.round(height / LOW)
  for (let i = 0; i < n; i++) {
    const z = (i + 0.5) * LOW, end = (x: number, y: number) => (side ? [y, x, z] : [x, y, z]) as Vec
    m.limb(end(from, 4), end(till, 4), LOW / 2 + 0.25, LOG)
  }
  return m
}
const walled = (side: 0 | 1, height: number, extra?: (m: Model, at: (x: number, y: number, z: number) => Vec) => void, parts: [number, number][] = [[-6, 38]]) => {
  const m = new Model()
  // Cut flat at both ends, so that it goes on in the next tile.
  const inner = new Model()
  for (const [a, b] of parts) logs(a, b, height, side, inner)
  m.add((x, y, z) => { let d = 1e9; for (const s of inner.shapes) d = min(d, s.far(x, y, z)); const u = side ? y : x; return max(d, -u, u - 32) }, LOG)
  extra?.(m, (x, y, z) => (side ? [y, x, z] : [x, y, z]))
  return onTile(m, 64, 96, 1, 1, null)
}
const FRAME = 0xb08a58, GLASS = 0x9fc4d4, DOOR = 0x6d4a2c
const windowIn = (m: Model, at: (x: number, y: number, z: number) => Vec) => {
  m.box(at(8, 1.5, 13), at(24, 7.6, 30), FRAME).box(at(10, 1, 15), at(22, 8.1, 28), GLASS).box(at(15.3, 0.8, 14), at(16.7, 8.5, 29), FRAME).box(at(9, 0.8, 21), at(23, 8.5, 22.2), FRAME)
}
const doorIn = (open: boolean) => (m: Model, at: (x: number, y: number, z: number) => Vec) => {
  m.box(at(0, 0, 0), at(4, 8.6, 33), FRAME).box(at(28, 0, 0), at(32, 8.6, 33), FRAME).box(at(0, 0, 32), at(32, 8.6, 35), FRAME)
  const boards: Paint = (x, y, z) => (floor((x + y) / 4.2) % 2 ? DOOR : 0x775334) + (abs(z - 7) < 1.5 || abs(z - 26) < 1.5 ? 0x101010 : 0)
  if (open) m.box(at(4, 6, 0.5), at(6.2, 29, 32), boards).ball(at(6.8, 26, 16), 1.2, 0xd8b45a)
  else m.box(at(4, 3, 0.5), at(28, 6, 32), boards).ball(at(25, 7, 16), 1.2, 0xd8b45a)
}
const top: [number, number][] = [[-6, 38]]
const overDoor = (side: 0 | 1, open: boolean) => {
  const p = walled(side, HIGH, (m, at) => {
    m.shapes.length = 0
    const above = logs(-6, 38, HIGH, side)
    m.add((x, y, z) => { let d = 1e9; for (const s of above.shapes) d = min(d, s.far(x, y, z)); const u = side ? y : x; return max(d, 34 - z, -u, u - 32) }, LOG)
    doorIn(open)(m, at)
  }, top)
  return p
}
const lowDoor = (side: 0 | 1, open: boolean) => {
  const m = new Model(), at = (x: number, y: number, z: number): Vec => (side ? [y, x, z] : [x, y, z])
  m.box(at(0, 0, 0), at(4, 8.6, CUT), FRAME).box(at(28, 0, 0), at(32, 8.6, CUT), FRAME)
  if (open) m.box(at(4, 6, 0.5), at(6.2, 29, CUT), DOOR)
  else m.box(at(4, 3, 0.5), at(28, 6, CUT), DOOR)
  return onTile(m, 64, 96, 1, 1, null)
}
const CUT = 16
const post = (height: number) => onTile(new Model().box([0, 0, 0], [8.6, 8.6, height], (x, y, z) => tone(0x7a5430, 0.9 + chance(floor(z / 3), floor(x + y)) * 0.2)), 64, 96, 1, 1, null)
const fence = (side: 0 | 1) => { const m = new Model(), at = (x: number, y: number, z: number): Vec => (side ? [y, x, z] : [x, y, z]); for (const x of [3, 29]) m.box(at(x - 1.6, 2.4, 0), at(x + 1.6, 5.6, 17), 0x8a6a44); for (const z of [6, 13]) m.box(at(0, 3.3, z - 1.4), at(32, 5, z + 1.4), 0x9d7b50); return onTile(m, 64, 96, 1, 1, null) }
await png('walls.png', () => sheet([
  walled(0, HIGH), walled(1, HIGH), walled(0, CUT), walled(1, CUT),
  walled(0, HIGH, windowIn), walled(1, HIGH, windowIn), overDoor(0, false), overDoor(1, false),
  overDoor(0, true), overDoor(1, true), post(HIGH), post(CUT), fence(0), fence(1),
  lowDoor(0, false), lowDoor(1, false), lowDoor(0, true), lowDoor(1, true),
]))

// ----------------------------------------------------------------- roofs

const SHINGLE: Paint = (x, y, z) => { const row = floor((z + 40) / 3.4); return pick([0x5d6b70, 0x55626a, 0x667579, 0x4d5a62], chance(row, floor((x + row * 3.5) / 7))) }
const RISE = 15
/** A strip of roof that goes up from z `a` at its back edge to `b` at the front one. Below it is the gable. */
function roof(a: number, b: number, first: boolean, last: boolean, end: boolean): Picture {
  const m = new Model(120), x1 = end ? 41 : 32, y0 = first ? -7 : 0, y1 = last ? 41 : 32
  const slope = (b - a) / 32, long = Math.hypot(1, slope)
  const top = (y: number) => a + slope * y
  // The roof itself, and what it lies on.
  m.add((x, y, z) => max((z - top(y)) / long, (top(y) - 3.4 - z) / long, -x, x - x1, y0 - y, y - y1), (x, y, z) => ((z - top(y)) / long > -1.2 ? (SHINGLE as (x: number, y: number, z: number) => number)(x, y, top(y) + (slope ? 0 : y / 2)) : 0x6d4b2d))
  m.add((x, y, z) => max((z - top(y) + 3.2) / long, -z, -x, x - 32, first ? 6 - y : -y, y - (last ? 32 : 32)), LOG)
  return onTile(m, 96, 128, 1, 1, null)
}
const strips = [
  ...[0, 1, 2].map((k) => [k * RISE, (k + 1) * RISE, k === 0, false] as const),
  ...[0, 1, 2].map((k) => [(k + 1) * RISE, k * RISE, false, k === 0] as const),
]
await png('roofs.png', () => sheet([...strips.map(([a, b, f, l]) => roof(a, b, f, l, false)), ...strips.map(([a, b, f, l]) => roof(a, b, f, l, true))], 6))

// ---------------------------------------------------------------- plants

const BARK = 0x6b4c33, PINE = [0x2f5540, 0x3a6549, 0x274836], LEAF = [0xb98a3a, 0xc79a45, 0xa87530], BIRCH = 0xd9d3c4
const needles = (seed: number): Paint => (x, y, z) => pick(PINE, chance(x / 2, y / 2, z / 2 + seed * 31))
function pine(seed: number, high: number): Picture {
  const m = new Model(150).limb([16, 16, 0], [16, 16, high * 0.5], 2.6, BARK)
  const n = 5
  for (let i = 0; i < n; i++) {
    const t = i / n, z = high * (0.14 + t * 0.7), r = (high * 0.21) * (1 - t * 0.74)
    m.cone(16 + (chance(i, seed) - 0.5) * 1.5, 16 + (chance(i, seed, 2) - 0.5) * 1.5, z, z + high * 0.3 * (1 - t * 0.25), r, 0.4, needles(seed), 2)
  }
  return onTile(m, 96, 160)
}
function birch(seed: number): Picture {
  const m = new Model(150), lean = (chance(seed) - 0.5) * 8
  m.limb([16, 16, 0], [16 + lean, 16, 58], 2.3, (x, y, z) => (chance(floor(z / 2.5), floor((x + y) / 3), seed) < 0.2 ? 0x4a443e : BIRCH), 0, 1.4)
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + seed, r = 5 + chance(i, seed) * 8
    m.ball([16 + lean + cos(a) * r, 16 + sin(a) * r, 46 + chance(i, seed, 5) * 34], 7 + chance(i, seed, 3) * 4, (x, y, z) => pick(LEAF, chance(x / 2.2, y / 2.2, z / 2.2)), 3)
  }
  return onTile(m, 96, 160)
}
await png('trees.png', () => sheet([pine(1, 104), pine(2, 92), pine(3, 112), pine(4, 78), birch(1), birch(2), birch(3), birch(4)], 8))

const bush = (seed: number, colors: readonly number[], berries = false) => {
  const m = new Model()
  for (let i = 0; i < 6; i++) { const a = i * 1.1 + seed; m.ball([16 + cos(a) * 7, 16 + sin(a) * 7, 6 + chance(i, seed) * 6], 5.5 + chance(i, seed, 2) * 2.5, (x, y, z) => (berries && chance(x / 1.8, y / 1.8, z / 1.8) > 0.93 ? 0xb8323a : pick(colors, chance(x / 2, y / 2, z / 2))), 2) }
  return onTile(m, 64, 64)
}
const rock = (seed: number, r: number) => onTile(new Model().ball([16, 16, r * 0.4], [r, r * 0.85, r * 0.8], STONE[0]).ball([16 + r * 0.5, 16 - r * 0.2, r * 0.3], [r * 0.7, r * 0.6, r * 0.6], STONE[2]).ball([15 - r * 0.4, 16 + r * 0.4, 1], r * 0.45, (x, y, z) => (chance(x, y, z + seed) > 0.6 ? 0x6e7d52 : STONE[1])), 64, 64)
/** Stalks that stand up from the ground. Drawn by hand, because thin things get lost in a model. */
function stalks(seed: number, n: number, high: number, colors: readonly number[], tip?: number): Picture {
  const p = new Picture(64, 64)
  const all = Array.from({ length: n }, (_, i) => ({ a: 3 + chance(i, seed, 1) * 26, b: 3 + chance(i, seed, 2) * 26, i })).sort((u, v) => u.a + u.b - v.a - v.b)
  for (const { a, b, i } of all) {
    const x = 32 + a - b, y = 32 + (a + b) / 2, h = high * (0.6 + chance(i, seed, 3) * 0.5), lean = (chance(i, seed, 4) - 0.5) * 7
    const c = pick(colors, chance(i, seed, 5))
    for (let k = 0; k <= h; k++) { const t = k / h; p.set(Math.round(x + lean * t * t), Math.round(y - k), tone(c, 0.7 + t * 0.4)) }
    if (tip !== undefined) for (let k = 0; k < 4; k++) p.set(Math.round(x + lean), Math.round(y - h - k), tip)
  }
  return p
}
const stump = onTile(new Model().cone(16, 16, 0, 9, 6.5, 5.6, (x, y, z) => (z > 8.5 ? (floor(Math.hypot(x - 16, y - 16) / 1.4) % 2 ? 0xc09a68 : 0xa98354) : BARK)), 64, 64)
const fallen = onTile(new Model().limb([4, 14, 4.5], [30, 18, 4.5], 4.5, (x) => (x > 28 ? 0xb8925f : chance(floor(x / 3), 1) < 0.3 ? 0x5d7a45 : BARK)), 64, 64)
await png('plants.png', () => sheet([
  bush(1, [0x5a7a3e, 0x4c6a35, 0x688a47]), bush(2, [0x6f6a34, 0x7f7a3c, 0x5f5a2c], true), bush(3, [0x5a7a3e, 0x4c6a35, 0x688a47], true),
  rock(1, 11), rock(2, 8), rock(3, 13), stump, fallen,
  ...[1, 2, 3].map((s) => stalks(s, 34, 17, [0xb3a45c, 0xc4b46a, 0x9a8c4c])), ...[4, 5].map((s) => stalks(s, 18, 24, [0x7a8a4a, 0x8c9a55], 0x5a3f28)),
  ...[6, 7, 8].map((s) => stalks(s, 7, 7, [0x71904a, 0x82a356], s === 6 ? 0xe9e2c8 : s === 7 ? 0xc58ac0 : 0xe0b84a)),
]))

// --------------------------------------------------------------- objects

const WOOD = 0x94693f, WOOD2 = 0x7b5633, IRON = 0x4b5058, CLOTH = 0xa33f38, LINEN = 0xe8dcc4
const box4 = (make: (m: Model) => void, w = 64, h = 96) => [0, 1, 2, 3].map((k) => { const inner = new Model(); make(inner); const m = new Model(100).put(inner, k * PI / 2, [16, 16, 0]); return onTile(m, w, h) })
/** Its front looks to the south, in the first picture. */
const cupboard = (open: boolean) => box4((m) => {
  m.box([-14, -14, 0], [14, -3, 34], WOOD2).box([-14.8, -14.8, 33], [14.8, -2, 35], WOOD)
  if (open) m.box([-12, -5, 3], [12, -2.4, 31], 0x2a1f1a).box([-12, -8, 16], [12, -2.6, 17.4], WOOD).box([-14, -3, 2], [-12.6, 8, 32], WOOD).box([12.6, -3, 2], [14, 8, 32], WOOD)
  else m.box([-12.5, -4, 2.5], [-0.6, -2, 31], WOOD).box([0.6, -4, 2.5], [12.5, -2, 31], WOOD).ball([-2.4, -1.6, 17], 1.1, 0xd8b45a).ball([2.4, -1.6, 17], 1.1, 0xd8b45a)
})
const chest = (open: boolean) => box4((m) => {
  m.box([-11, -13, 0], [11, -1, 9], WOOD2).box([-9, -13.4, 0], [-7, -0.5, 9.5], IRON).box([7, -13.4, 0], [9, -0.5, 9.5], IRON)
  if (open) m.box([-10, -12, 7], [10, -2, 9.6], 0x2a1f1a).box([-11, -15, 9], [11, -12.6, 20], WOOD)
  else m.box([-11, -13, 9], [11, -1, 13], WOOD, 1.5).box([-1.6, -1.4, 6], [1.6, 0.2, 10], 0xd8b45a)
})
const table = onTile(new Model().box([3, 5, 14], [29, 27, 16.4], WOOD).box([5, 7, 0], [7.5, 9.5, 14], WOOD2).box([24.5, 7, 0], [27, 9.5, 14], WOOD2).box([5, 22.5, 0], [7.5, 25, 14], WOOD2).box([24.5, 22.5, 0], [27, 25, 14], WOOD2).cone(12, 14, 16.4, 20, 2.4, 2.8, 0xc9c2b0).box([18, 17, 16.4], [23, 22, 18], 0xb98d4f, 0.6), 64, 96)
const chair = box4((m) => { m.box([-5, -5, 8], [5, 5, 9.6], WOOD).box([-5, -5.4, 9], [5, -4, 21], WOOD2); for (const x of [-4.4, 3]) for (const y of [-4.4, 3]) m.box([x, y, 0], [x + 1.6, y + 1.6, 8], WOOD2) })
/** Two tiles long, to the south. */
const bed = onTile(new Model(120).box([4, 3, 3], [28, 60, 8], WOOD2).box([4, 2, 0], [28, 5, 20], WOOD).box([5, 6, 8], [27, 58, 12], LINEN, 1.5).box([4.4, 24, 8], [27.6, 59, 13.4], (x, y) => (floor(x / 6) + floor(y / 6)) % 2 ? CLOTH : 0x8a332e, 1.5).box([8, 8, 12], [24, 18, 16], 0xf4ecdc, 2), 128, 112, 1, 2)
const stove = onTile(new Model().box([5, 5, 0], [27, 25, 20], (x, y, z) => pick(STONE, chance(floor((x + y) / 6), floor(z / 5)))).box([9, 24, 3], [23, 26, 13], 0x2a1712).box([10, 25, 3], [22, 26.6, 9], (x, _y, z) => (z < 5 + sin(x) * 2 ? 0xffb23e : 0x2a1712)).limb([16, 12, 20], [16, 12, 60], 3.2, IRON), 64, 128)
const barrels = () => { const m = new Model(); m.add((x, y, z) => max((Math.hypot((x - 16) / 9, (y - 16) / 9, (z - 9) / 16) - 1) * 9, z - 18, -z), (x, y, z) => (z > 17.4 ? (floor(x / 3) % 2 ? WOOD2 : 0x6a4a2c) : abs(z - 4) < 1.2 || abs(z - 14) < 1.2 ? IRON : floor((x - y) / 3) % 2 ? WOOD : WOOD2)); return onTile(m, 64, 96) }
const crate = onTile(new Model().box([6, 6, 0], [26, 26, 18], (x, y, z) => (z < 3 || z > 15 || x > 25 && (y < 9 || y > 23) || y > 25 && (x < 9 || x > 23) ? WOOD2 : WOOD)), 64, 96)
const well = () => onTile(new Model().add((x, y, z) => max(abs(Math.hypot(x - 16, y - 16) - 10) - 2.4, z - 12, -z), (x, y, z) => pick(STONE, chance(floor(Math.atan2(y - 16, x - 16) * 3), floor(z / 4)))).box([5, 15, 0], [7, 17, 34], WOOD2).box([25, 15, 0], [27, 17, 34], WOOD2).limb([5, 16, 32], [27, 16, 32], 1.4, WOOD).box([15.4, 15.4, 14], [16.6, 16.6, 32], 0xcbb890), 64, 96)
const woodpile = onTile((() => { const m = new Model(); for (let r = 0; r < 4; r++) for (let i = 0; i < 5 - r; i++) m.limb([6, 5 + i * 5.4 + r * 2.7, 3 + r * 4.6], [27, 5 + i * 5.4 + r * 2.7, 3 + r * 4.6], 2.6, (x) => (x > 28.5 ? 0xd0a771 : x > 27 ? 0xc09a68 : BARK)); return m })(), 64, 96)
const lamp = (lit: boolean) => onTile(new Model().limb([16, 16, 0], [16, 16, 30], 1.5, WOOD2).limb([16, 16, 30], [16, 23, 30], 1.1, WOOD2).box([14, 21, 20], [18, 25, 27], lit ? 0xffdf8a : 0x6b6a5a).box([13.4, 20.4, 26.6], [18.6, 25.6, 28.4], IRON).box([13.4, 20.4, 19], [18.6, 25.6, 20.4], IRON), 64, 96)
/** Where the meat goes: a small house of its own, two by two tiles. */
const smokehouse = onTile((() => {
  const m = new Model(140)
  const slats: Paint = (x, y, z) => (floor((x > 55 ? y : x) / 5) % 2 ? 0x6e5136 : 0x7d5d3f) + (z < 2 ? -0x101010 : 0)
  m.box([10, 10, 0], [54, 54, 34], slats).box([22, 53, 0], [42, 55.4, 27], 0x563c26).box([24, 54, 2], [40, 56, 25], (x) => (floor(x / 4) % 2 ? 0x8a6540 : 0x7a5836)).ball([38, 57, 13], 1.2, 0xd8b45a)
  m.add((x, y, z) => { const top = 58 - abs(y - 32) * 0.8; return max((z - top) * 0.75, (top - 4 - z) * 0.75, 4 - x, x - 60, 4 - y, y - 60) }, (x, y, z) => (SHINGLE as (x: number, y: number, z: number) => number)(x, y, z))
  m.add((x, y, z) => { const top = 55 - abs(y - 32) * 0.8; return max((z - top) * 0.75, 33 - z, 10 - x, x - 54, 10 - y, y - 54) }, slats)
  m.box([28, 28, 50], [36, 36, 66], IRON)
  return m
})(), 160, 160, 2, 2)
/** Going up to the north and to the west. The other two are the same from behind. */
const stairs = [0, 1, 2, 3].map((way) => {
  const m = new Model(120), n = 8
  for (let i = 0; i < n; i++) {
    const a = i * 64 / n, b = a + 64 / n, z = (i + 1) * HIGH / n
    const [x0, y0, x1, y1] = way === 0 ? [3, 64 - b, 29, 64 - a] : way === 1 ? [a, 3, b, 29] : way === 2 ? [3, a, 29, b] : [64 - b, 3, 64 - a, 29]
    m.box([x0, y0, 0], [x1, y1, z], (_x, _y, h) => (z - h < 1.6 ? 0xb08a58 : i % 2 ? WOOD2 : 0x6f4d2d))
  }
  return onTile(m, 128, 128, way % 2 ? 2 : 1, way % 2 ? 1 : 2, null)
})
const ladder = [0, 1, 2, 3].map((way) => {
  const inner = new Model(), m = new Model(100)
  for (const x of [-6, 6]) inner.limb([x, 12, 0], [x, -13, HIGH + 7], 1.4, WOOD)
  for (let i = 1; i < 8; i++) { const t = i / 8; inner.limb([-6, 12 - 25 * t, (HIGH + 7) * t], [6, 12 - 25 * t, (HIGH + 7) * t], 1.1, 0xb08a58) }
  m.put(inner, way * PI / 2, [16, 16, 0])
  return onTile(m, 128, 128, 1, 1)
})
/** One leg under a corner of a raised hide. */
const leg = onTile(new Model(100).limb([16, 16, 0], [16, 16, HIGH], 2.2, BARK).limb([16, 16, 14], [30, 16, HIGH], 1.2, BARK).limb([16, 16, 14], [16, 30, HIGH], 1.2, BARK), 64, 96)
const rail = (side: 0 | 1) => { const m = new Model(), at = (x: number, y: number, z: number): Vec => (side ? [y, x, z] : [x, y, z]); m.limb(at(1, 4, 0), at(1, 4, 17), 1.3, BARK).limb(at(16, 4, 0), at(16, 4, 16), 1.2, BARK).limb(at(0, 4, 16), at(32, 4, 16), 1.4, 0x7d5d3f).limb(at(0, 4, 8), at(32, 4, 8), 1.1, 0x7d5d3f); return onTile(m, 64, 96) }
await png('things.png', () => sheet([
  ...cupboard(false), ...cupboard(true), ...chest(false), ...chest(true),
  ...chair, table, crate, barrels(), well(), woodpile, lamp(false), lamp(true), leg, rail(0), rail(1),
]))
await png('large.png', () => sheet([...stairs, ...ladder, stove, bed], 5))
await png('smokehouse.png', () => smokehouse)

// --------------------------------------------------------------- animals

/** Pictures in all eight directions, for a file of Aseprite: each tag has a direction at its end. */
interface Clip { name: string; ms: number; count: number; model: (t: number, i: number) => Model }
async function creature(file: string, w: number, h: number, foot: number, clips: Clip[]) {
  if (!wanted(file)) return
  const frames: { ms: number; cels: { layer: number; w: number; h: number; pixels: Uint8Array }[] }[] = [], tags: { name: string; from: number; to: number }[] = []
  for (const c of clips) for (let way = 0; way < 8; way++) {
    tags.push({ name: `${c.name}-${way}`, from: frames.length, to: frames.length + c.count - 1 })
    for (let i = 0; i < c.count; i++) frames.push({ ms: c.ms, cels: [{ layer: 0, w, h, pixels: render(c.model(i / c.count, i), w, h, { x: w / 2, y: h - foot, turn: way * PI / 4 }).bytes() }] })
  }
  await Bun.write(to(file), writeAseprite({ width: w, height: h, layers: [{ name: 'body' }], frames, tags }))
}

const SKIN = 0xe0ac84, COAT = 0x4d6a48, COAT2 = 0x3d553c, FUR = 0xc9b48e, HAIR = 0x5b3a26, TROUSER = 0x5a4a3a, BOOT = 0x352a24, STRAP = 0x7a5232
/** Looks along x. `draw` goes from 0 to 1, `low` is sneaking. */
function hunter({ step = 0, stride = 0, draw = -1, low = 0, carry = false, breathe = 0, gun = -1, kick = 0, load = -1, work = -1 }: { step?: number; stride?: number; draw?: number; low?: number; carry?: boolean; breathe?: number; /** 0 is at the side, 1 at the shoulder. */ gun?: number; kick?: number; load?: number; work?: number }): Model {
  if (work >= 0) return kneeling(work)
  const m = new Model(90)
  const swing = sin(step * PI * 2) * stride, bob = abs(cos(step * PI * 2)) * stride * 0.09
  const hip = 13 - low * 3.5 + bob, chest = hip + 9.5 - low * 1.6 + breathe, lean = low * 4.5 + stride * 0.18
  for (const side of [-1, 1]) {
    const s = swing * side, knee: Vec = [lean * 0.2 + s * 0.55 + 1 + low * 3, side * 2.7, 7 - low * 1.2]
    const foot: Vec = [s - low, side * 2.9, 1.8 + max(0, cos(step * PI * 2) * side) * stride * 0.45]
    m.limb([0, side * 2.3, hip], knee, 2.5, TROUSER, 0, 2.1).limb(knee, foot, 2, BOOT, 0, 1.8).limb(foot, [foot[0] + 2.8, foot[1], foot[2] - 0.2], 1.7, BOOT)
  }
  m.limb([0, 0, hip], [lean, 0, chest], 4.3, COAT, 0, 4.6).ball([lean * 0.2, 0, hip + 0.5], [4.7, 5, 3.4], COAT2)
  m.limb([lean, 0, chest + 2.6], [lean + 0.5, 0, chest + 3.4], 3.7, FUR)
  const head: Vec = [lean + 1.2, 0, chest + 8]
  m.ball(head, 4, SKIN).ball([head[0] - 1, 0, head[2] + 1.4], [4.3, 4.4, 3.8], CLOTH).ball([head[0] - 0.4, 0, head[2] + 0.4], [4.35, 4.5, 1.7], FUR)
  m.ball([head[0] + 3.7, 0, head[2] - 0.9], 0.8, tone(SKIN, 0.9)).ball([head[0] + 3.5, 1.6, head[2] + 0.1], 0.65, 0x1b1511).ball([head[0] + 3.5, -1.6, head[2] + 0.1], 0.65, 0x1b1511)
  m.ball([head[0] - 2.4, 0, head[2] - 1.6], [2.6, 3.4, 2.6], HAIR)
  // Arrows on the back.
  if (!carry) m.limb([lean - 4.6, -1.5, chest - 4], [lean - 5.4, 2.4, chest + 5], 1.9, STRAP).limb([lean - 5.4, 2.4, chest + 5], [lean - 5.9, 3.5, chest + 8.4], 1.3, 0xd9d3c4)
  const shoulder = (side: number): Vec => [lean, side * 4.7, chest + 0.6]
  const arm = (side: number, elbow: Vec, hand: Vec) => m.limb(shoulder(side), elbow, 2, COAT, 0, 1.8).limb(elbow, hand, 1.7, COAT2, 0, 1.5).ball(hand, 1.7, SKIN)
  const bow = (at: Vec, bend: number, pull: Vec | null) => {
    const high = 11
    let last: Vec = [at[0] - bend, at[1], at[2] - high]
    for (let i = 1; i <= 6; i++) { const t = i / 3 - 1, p: Vec = [at[0] - bend * t * t, at[1], at[2] + high * t]; m.limb(last, p, 0.9, 0x9a6a38); last = p }
    const string = pull ?? ([at[0] - bend, at[1], at[2]] as Vec)
    for (const t of [-1, 1]) m.limb([at[0] - bend, at[1], at[2] + high * t], string, 0.4, 0xe8e0cc)
    if (pull) m.limb(pull, [at[0] + 5, at[1], at[2]], 0.55, 0xd9c08a).ball([at[0] + 5.4, at[1], at[2]], 1, 0xb8bec8)
  }
  const rifle = (at: Vec, to: Vec) => {
    const on = (t: number, z = 0): Vec => [at[0] + (to[0] - at[0]) * t, at[1] + (to[1] - at[1]) * t, at[2] + (to[2] - at[2]) * t + z]
    m.limb(on(0, -0.9), on(0.26), 1.35, 0x7a4a28, 0, 1.05).limb(on(0.24), on(0.6), 0.95, 0x8a5a32).limb(on(0.3, 0.7), on(1, 0.5), 0.6, 0x3a3e46)
  }
  if (gun >= 1) {
    const back = kick * 2.6, open = load < 0 ? 0 : sin(load * PI), high = chest + 3.6 - open * 2.5
    const from: Vec = [lean + 1.5 - back, 2.6, high - 0.6], tip: Vec = [lean + 21 - back, -0.6, high + kick * 3.4 - open * 4]
    arm(-1, [lean + 5 - back, -3.6, chest - 0.6], [lean + 11 - back, 0.2, high - 0.8 - open * 1.4])
    arm(1, [lean + 1 - back - open * 3, 7, chest - 1.6 - open], [lean + 5.6 - back - open * 4.4, 2.6, high - 0.7])
    rifle(from, tip)
  } else if (gun >= 0) {
    // Across the body, with both hands.
    const sway = swing * 0.12
    arm(1, [lean + 0.8, 6.6, chest - 4.6], [lean + 4.6, 3.8, chest - 5.8 + sway])
    arm(-1, [lean + 2, -6.4, chest - 3.6], [lean + 6.4, -3.6, chest - 1.4 - sway])
    rifle([lean + 3.6, 8.4, chest - 8.6 + sway], [lean + 7.4, -10.5, chest + 4.4 - sway])
  } else if (carry) {
    for (const s of [-1, 1]) arm(s, [lean + 2, s * 6.6, chest - 4], [lean + 5.5, s * 4.5, chest - 5])
    m.ball([lean + 6.5, 0, chest - 3], [4, 7, 3.6], 0x9a7450).limb([lean + 6.5, -3, chest], [lean + 6.5, -3, chest - 6], 0.9, 0xd9c9a0).limb([lean + 6.5, 3, chest], [lean + 6.5, 3, chest - 6], 0.9, 0xd9c9a0)
  } else if (draw >= 0) {
    const grip: Vec = [lean + 11.5, -0.5, chest + 1.6], pull: Vec = [lean + 8.6 - draw * 8.5, 0.6 + draw * 0.8, chest + 2]
    arm(-1, [lean + 6, -3.4, chest + 0.8], grip)
    arm(1, [lean - draw * 5 + 3, 6.4, chest + 1.4], pull)
    bow(grip, 2.5 + draw * 3, pull)
  } else {
    arm(1, [lean - swing * 0.3 + 0.6, 6.4, chest - 5], [lean - swing * 0.6 + 2.6, 5.9, hip - 0.6 + low * 1.5])
    const hand: Vec = [lean + swing * 0.5 + 3.4, -6, hip + 1.2 + low]
    arm(-1, [lean + swing * 0.3 + 0.6, -6.6, chest - 5], hand)
    bow([hand[0] + 1, hand[1] - 0.6, hand[2] + 1], 2.5, null)
  }
  return m
}
/** On one knee, with the hands at work on something on the ground. */
function kneeling(t: number): Model {
  const m = new Model(90), a = sin(t * PI * 2), b = cos(t * PI * 2), chest: Vec = [6.4 + a * 0.4, 0, 14.4 + b * 0.3], head: Vec = [10.4 + a * 0.5, 0, 21 + b * 0.3]
  m.limb([0, 2.4, 8], [5.6, 3.4, 8.4], 2.5, TROUSER, 0, 2.1).limb([5.6, 3.4, 8.4], [5.2, 3.6, 1.8], 2, BOOT).limb([5.2, 3.6, 1.6], [8, 3.6, 1.5], 1.7, BOOT)
  m.limb([0, -2.4, 8], [2.6, -3.2, 2.2], 2.5, TROUSER, 0, 2.1).limb([2.6, -3.2, 2], [-4.6, -3.2, 1.8], 1.9, BOOT)
  m.limb([0, 0, 8.4], chest, 4.3, COAT, 0, 4.6).ball([0.4, 0, 8.4], [4.7, 5, 3.4], COAT2).limb([chest[0] + 1.4, 0, chest[2] + 2.4], [chest[0] + 2, 0, chest[2] + 3], 3.7, FUR)
  m.ball(head, 4, SKIN).ball([head[0] - 1, 0, head[2] + 1.4], [4.3, 4.4, 3.8], CLOTH).ball([head[0] - 0.4, 0, head[2] + 0.4], [4.35, 4.5, 1.7], FUR).ball([head[0] - 2.4, 0, head[2] - 1.6], [2.6, 3.4, 2.6], HAIR)
  m.ball([head[0] + 3.6, 0, head[2] - 1.4], 0.8, tone(SKIN, 0.9)).ball([head[0] + 3.4, 1.6, head[2] - 0.4], 0.65, 0x1b1511).ball([head[0] + 3.4, -1.6, head[2] - 0.4], 0.65, 0x1b1511)
  for (const s of [1, -1]) {
    // One hand holds, and the other goes to and fro.
    const hand: Vec = s > 0 ? [13.5 + a * 3.4, 2.4 + b * 1.4, 5.4 + max(0, b) * 1.6] : [12.6, -3.6, 5]
    const elbow: Vec = [(chest[0] + hand[0]) / 2 - 0.6, s * 6, 9.6]
    m.limb([chest[0], s * 4.7, chest[2] + 0.4], elbow, 2, COAT, 0, 1.8).limb(elbow, hand, 1.7, COAT2, 0, 1.5).ball(hand, 1.7, SKIN)
    if (s > 0) m.limb(hand, [hand[0] + 3.4, hand[1] - 0.8, hand[2] - 2], 0.7, 0xc8d0d8)
  }
  return m.limb([-4, -1.5, 11], [-3, 2.4, 19], 1.9, STRAP)
}
await creature('hunter.aseprite', 56, 72, 14, [
  { name: 'idle', ms: 550, count: 2, model: (_t, i) => hunter({ breathe: i * 0.5 }) },
  { name: 'walk', ms: 95, count: 6, model: (t) => hunter({ step: t, stride: 5 }) },
  { name: 'run', ms: 70, count: 6, model: (t) => hunter({ step: t, stride: 8 }) },
  { name: 'sneak', ms: 140, count: 6, model: (t) => hunter({ step: t, stride: 4, low: 1 }) },
  { name: 'crouch', ms: 700, count: 1, model: () => hunter({ low: 1 }) },
  { name: 'draw', ms: 100, count: 3, model: (_t, i) => hunter({ draw: i / 2 }) },
  { name: 'carry', ms: 110, count: 6, model: (t) => hunter({ step: t, stride: 4, carry: true }) },
  { name: 'gunidle', ms: 550, count: 2, model: (_t, i) => hunter({ gun: 0, breathe: i * 0.5 }) },
  { name: 'gunwalk', ms: 95, count: 6, model: (t) => hunter({ gun: 0, step: t, stride: 5 }) },
  { name: 'gunrun', ms: 70, count: 6, model: (t) => hunter({ gun: 0, step: t, stride: 8 }) },
  { name: 'gunsneak', ms: 140, count: 6, model: (t) => hunter({ gun: 0, step: t, stride: 4, low: 1 }) },
  { name: 'guncrouch', ms: 700, count: 1, model: () => hunter({ gun: 0, low: 1 }) },
  { name: 'aim', ms: 60, count: 2, model: (_t, i) => hunter({ gun: 1, kick: i }) },
  { name: 'load', ms: 120, count: 4, model: (t) => hunter({ gun: 1, load: t }) },
  { name: 'work', ms: 130, count: 6, model: (t) => hunter({ work: t }) },
])

interface Beast { long: number; high: number; thick: number; leg: number; fur: number; belly: number; dark: number; neck: number; head: number; antlers?: boolean; tusks?: boolean; hump?: number; tail: number
  /** How large its ears are. Those of a deer are 1. */
  ear?: number
  /** A long tail instead of a white dot: how long, how thick, and the color of its end. */
  brush?: [long: number, thick: number, end: number, rings?: boolean]
  /** A dark band over the eyes. */
  mask?: boolean
  chest?: number; thickLegs?: number }
/** Something with four legs, looking along x. `down` lowers its head to the ground, `lie` lets it lie. */
function beast(b: Beast, { step = 0, stride = 0, down = 0, lie = 0, jump = 0, look = 0, ears = 0 }: { step?: number; stride?: number; down?: number; lie?: number; jump?: number; look?: number; ears?: number }): Model {
  const m = new Model(130), L = b.long / 2, legs = b.thickLegs ?? 1, ear = b.ear ?? 1
  const lift = jump * b.leg * 0.5, back = b.leg * (1 - lie * 0.72) + b.thick * 0.7 + lift
  const coat: Paint = (x, y, z) => (z < back - b.thick * 0.55 ? b.belly : chance(x, y, z) < 0.12 ? tone(b.fur, 0.9) : b.fur)
  for (const front of [1, -1]) for (const side of [-1, 1]) {
    const phase = step + (front * side > 0 ? 0 : 0.5), s = sin(phase * PI * 2) * stride + (jump ? front * b.leg * 0.5 * jump : 0)
    const x = front * L * 0.72, y = side * b.thick * 0.45
    const foot: Vec = lie ? [x + b.leg * 0.35, y * 1.6, 1.2] : [x + s, y, 1.1 + lift + max(0, cos(phase * PI * 2)) * stride * 0.35]
    const knee: Vec = lie ? [x + b.leg * 0.1, y * 1.8, 2.4] : [x + s * 0.4 + (front > 0 ? 0.7 : -1), y, (back - b.thick * 0.4 + foot[2]) / 2]
    m.limb([x, y, back - b.thick * 0.2], knee, b.thick * 0.3 * legs, coat, 0, b.thick * 0.2 * legs).limb(knee, foot, b.thick * 0.17 * legs, b.dark, 0, b.thick * 0.15 * legs)
  }
  m.ball([L * 0.5, 0, back + (b.hump ?? 0)], [L * 0.62, b.thick * 0.72, b.thick * 0.86 + (b.hump ?? 0)], coat).ball([-L * 0.5, 0, back], [L * 0.62, b.thick * 0.74, b.thick * 0.82], coat, 4)
  if (b.brush) {
    const [long, thick, end, rings] = b.brush, from: Vec = [-L * 1, 0, back + b.thick * 0.25]
    const wag = sin(step * PI * 2) * 1.5, to: Vec = [-L - long * (lie ? 0.5 : 0.9), wag + (lie ? long * 0.6 : 0), lie ? thick : max(thick, back - long * (stride > 5 ? 0.05 : 0.45))]
    m.limb(from, to, thick * 0.6, (x, y) => { const t = Math.hypot(x - from[0], y - from[1]) / Math.hypot(to[0] - from[0], to[1] - from[1]); return rings ? (floor(t * 5.5) % 2 ? end : b.fur) : t > 0.74 ? end : b.fur }, 0, thick)
  } else m.ball([-L * 1.05, 0, back + b.thick * 0.3], b.tail, b.tail > 1.5 ? 0xeee6d4 : b.fur)
  if (b.chest) m.ball([L * 0.95, 0, back - b.thick * 0.1], [b.thick * 0.4, b.thick * 0.5, b.thick * 0.6], b.chest, 2)
  const neck: Vec = [L * 0.86, 0, back + b.thick * 0.3]
  const up = 1 - down
  const headAt: Vec = [L + b.neck * (0.55 + down * 0.35), sin(look) * b.neck * 0.5, max(b.head + 0.6, neck[2] + b.neck * (up * 0.95 - down * 0.95) * (1 - lie * 0.3))]
  m.limb(neck, headAt, b.thick * 0.42, coat, 3, b.head * 0.62)
  const c = cos(look), s = sin(look), nose = (f: number, y: number, z: number): Vec => [headAt[0] + f * c - y * s, headAt[1] + f * s + y * c, headAt[2] + z]
  const h = b.head, dip = -0.25 - down * 0.5
  m.ball(headAt, h, b.fur).limb(headAt, nose(h * 1.5, 0, h * dip), h * 0.72, b.mask || b.chest ? tone(b.belly, 1) : b.fur, 1.5, h * 0.55).ball(nose(h * 2, 0, h * (dip + 0.05)), h * 0.34, 0x201814)
  for (const e of [-1, 1]) {
    m.ball(nose(h * 0.55, e * h * 0.72, h * 0.3), h * 0.2 + 0.35, 0x17100c)
    m.limb(nose(-h * 0.25, e * h * 0.6, h * 0.6), nose(-h * (0.25 + 0.25 * ear + ears * ear), e * h * (0.6 + (1.35 - ears * 0.7) * ear * 0.8), h * (0.6 + (1.1 + ears * 0.5) * ear)), h * 0.42, tone(b.fur, 0.86), 0, h * 0.24)
    if (b.mask) m.ball(nose(h * 0.6, e * h * 0.55, h * 0.2), [h * 0.5, h * 0.5, h * 0.3], 0x2a2524).ball(nose(h * 0.95, e * h * 0.55, h * 0.3), h * 0.16 + 0.3, 0xe8e4dc)
    if (b.tusks) m.limb(nose(h * 1.4, e * h * 0.5, h * dip), nose(h * 1.6, e * h * 0.85, h * 0.35), 0.6, 0xf2ead2)
    if (b.antlers) {
      const a = nose(-h * 0.1, e * h * 0.4, h * 0.8), p = nose(-h * 0.7, e * h * 1.6, h * 2.4), q = nose(-h * 0.2, e * h * 2.1, h * 3.7)
      m.limb(a, p, 0.75, 0xcdb58a).limb(p, q, 0.65, 0xcdb58a).limb(p, nose(h * 0.6, e * h * 1.7, h * 3), 0.6, 0xcdb58a).limb(q, nose(h * 0.5, e * h * 1.6, h * 4.3), 0.5, 0xe2d0a8)
    }
  }
  return m
}
const animal = (file: string, w: number, h: number, foot: number, b: Beast, walk: number, run: number) => creature(file, w, h, foot, [
  { name: 'idle', ms: 900, count: 2, model: (_t, i) => beast(b, { ears: i * 0.4, look: i * 0.35 }) },
  { name: 'walk', ms: 110, count: 6, model: (t) => beast(b, { step: t, stride: walk, down: 0.12 }) },
  { name: 'run', ms: 65, count: 6, model: (t) => beast(b, { step: t, stride: run, jump: max(0, sin(t * PI * 2)) * 0.9, ears: 0.8 }) },
  { name: 'graze', ms: 420, count: 2, model: (_t, i) => beast(b, { down: 0.92 + i * 0.08 }) },
  { name: 'alert', ms: 500, count: 1, model: () => beast(b, { ears: 1 }) },
  { name: 'sleep', ms: 900, count: 1, model: () => beast(b, { lie: 1, down: 0.55 }) },
])
const DEER: Beast = { long: 22, high: 0, thick: 7, leg: 15, fur: 0xa9764a, belly: 0xd9c09a, dark: 0x6b4a30, neck: 9.5, head: 3.3, tail: 1.9 }
await Promise.all([
  animal('deer.aseprite', 72, 76, 18, DEER, 4.5, 8),
  animal('stag.aseprite', 80, 96, 20, { ...DEER, long: 25, thick: 8, leg: 16, fur: 0x8f6340, neck: 10.5, head: 3.6, antlers: true }, 4.5, 8.5),
  animal('boar.aseprite', 64, 56, 16, { long: 21, high: 0, thick: 9, leg: 7.5, fur: 0x5b4a40, belly: 0x4a3c34, dark: 0x2f2621, neck: 7, head: 4.2, tusks: true, hump: 1.6, tail: 1, ear: 0.6 }, 3.4, 6),
  animal('bear.aseprite', 108, 104, 24, { long: 32, high: 0, thick: 14.5, leg: 11.5, fur: 0x5e4230, belly: 0x4a3224, dark: 0x3a281d, neck: 8.5, head: 6, hump: 1.4, tail: 1.4, ear: 0.45, thickLegs: 1.15, chest: 0x86654a }, 4.4, 8),
  animal('wolf.aseprite', 72, 60, 17, { long: 21, high: 0, thick: 7, leg: 11, fur: 0x7b7d80, belly: 0xb4b2ab, dark: 0x5a5a5c, neck: 7.5, head: 3.5, tail: 1, ear: 0.5, brush: [11, 2.1, 0x4a4b4e], chest: 0xb9b6ae }, 4.4, 8.5),
  animal('fox.aseprite', 52, 44, 13, { long: 13.5, high: 0, thick: 4.6, leg: 6.4, fur: 0xc8682c, belly: 0xe9dcc8, dark: 0x33241c, neck: 5, head: 2.7, tail: 1, ear: 0.72, brush: [10, 2, 0xf3ead8], chest: 0xefe4d2 }, 3, 6),
  animal('raccoon.aseprite', 48, 42, 13, { long: 12, high: 0, thick: 6.4, leg: 4.4, fur: 0x86827c, belly: 0xc6c0b4, dark: 0x3a3532, neck: 4, head: 3.3, tail: 1, ear: 0.38, brush: [9, 1.9, 0x2f2b29, true], mask: true }, 2.4, 4.4),
])
/** A rabbit is round, with long ears, and only hops. */
function rabbit({ hop = 0, down = 0, lie = 0, ears = 0 }: { hop?: number; down?: number; lie?: number; ears?: number }): Model {
  const m = new Model(30), F = 0x9b8468, z = 4 + hop * 5 - lie * 1.2, long = 1 + hop * 0.35
  m.ball([-2, 0, z], [4.6 * long, 3.6, 3.9], F).ball([2.5 * long, 0, z + 0.2 - down], [3.2, 2.7, 2.8], F, 2).ball([-6.4 * long, 0, z + 0.6], 1.7, 0xf4efe2)
  const x = 5.4 * long, h = z + 2.6 - down * 3
  m.ball([x, 0, h], [2.7, 2.2, 2.3], F, 1).ball([x + 2.4, 0, h - 0.4], 0.6, 0x3a2620)
  for (const e of [-1, 1]) {
    m.ball([x + 1.1, e * 1.7, h + 0.5], 0.7, 0x17100c)
    m.limb([x - 0.8, e, h + 1.6], [x - 2 - hop * 3 - lie * 3, e * (1.6 + ears), h + 6.6 - hop * 3 - lie * 3.6], 1, tone(F, 0.92), 0, 0.8)
    m.limb([3 * long, e * 1.6, z - 1.6], [4 * long + hop * 3, e * 1.7, 0.9 + hop * 4], 0.9, tone(F, 0.85)).limb([-3 * long, e * 2.4, z - 1.4], [-2 - hop * 6, e * 2.6, 0.9 + hop * 3.4], 1.2, tone(F, 0.85))
  }
  return m
}
await creature('rabbit.aseprite', 36, 36, 10, [
  { name: 'idle', ms: 700, count: 2, model: (_t, i) => rabbit({ ears: i * 0.8 }) },
  { name: 'walk', ms: 110, count: 4, model: (t) => rabbit({ hop: max(0, sin(t * PI * 2)) * 0.5 }) },
  { name: 'run', ms: 60, count: 4, model: (t) => rabbit({ hop: max(0, sin(t * PI * 2)) }) },
  { name: 'graze', ms: 300, count: 2, model: (_t, i) => rabbit({ down: 0.8 + i * 0.2 }) },
  { name: 'alert', ms: 500, count: 1, model: () => rabbit({ ears: -0.4 }) },
  { name: 'sleep', ms: 900, count: 1, model: () => rabbit({ lie: 1, down: 0.7 }) },
])

/** A duck swims, walks, and flies up. `wing` is where its wings are, from -1 to 1. */
function duck({ wing = -2, waddle = 0, down = 0, lie = 0 }: { wing?: number; waddle?: number; down?: number; lie?: number }): Model {
  const m = new Model(34), fly = wing > -2, z = fly ? 6 : 4 - lie * 1.4, B = 0x8c7358
  m.ball([0, waddle * 0.6, z], [5.4, 3.2, 3], (x, _y, h) => (x > 2.4 ? 0x5b3a2a : h < z - 0.8 ? 0xd2c8b4 : B)).limb([-4.6, 0, z + 0.6], [-7.6, 0, z + 1.8], 1.2, 0x2c2a28, 1, 0.6)
  const h: Vec = fly ? [8.6, 0, z + 1] : [5.6 + down * 1.6, waddle * 0.4, z + 5.6 - down * 6.4 - lie * 2.4]
  m.limb([3.8, 0, z + 1], h, 1.3, 0x2f6a48).ball(h, [2.2, 1.8, 1.9], 0x2f6a48).limb([h[0] + 1.6, h[1], h[2] - 0.3], [h[0] + 3.8, h[1], h[2] - 0.6], 0.8, 0xd9a13a)
  m.limb([3.6, 0, z + 1.8], [4.3, 0, z + 2.6], 1.5, 0xefe8da)
  for (const e of [-1, 1]) {
    m.ball([h[0] + 0.8, h[1] + e * 1.5, h[2] + 0.5], 0.5, 0x17100c)
    if (fly) m.limb([0.6, e * 2.4, z + 1], [-0.4, e * 7, z + 1 + wing * 4], 1.4, B, 0, 1.3).limb([-0.4, e * 7, z + 1 + wing * 4], [-2.4, e * 12, z + 1 + wing * 7.6], 1.2, 0x5b6f9a, 0, 0.7)
    else m.ball([-1, e * 2.6, z + 0.6], [4.2, 1.1, 2.1], (x) => (x < -2.4 ? 0x4a3d30 : x < 0 ? 0x5b6f9a : B))
  }
  return m
}
await creature('duck.aseprite', 44, 44, 13, [
  { name: 'idle', ms: 700, count: 2, model: (_t, i) => duck({ waddle: i * 0.5 }) },
  { name: 'walk', ms: 130, count: 4, model: (t) => duck({ waddle: sin(t * PI * 2) }) },
  { name: 'run', ms: 55, count: 4, model: (t) => duck({ wing: sin(t * PI * 2) }) },
  { name: 'graze', ms: 400, count: 2, model: (_t, i) => duck({ down: 0.75 + i * 0.25 }) },
  { name: 'alert', ms: 500, count: 1, model: () => duck({}) },
  { name: 'sleep', ms: 900, count: 1, model: () => duck({ lie: 1, down: 0.35 }) },
])

// ---------------------------------------------------------- small things

const arrow = (turn: number, stuck: boolean) => render(new Model(30).limb(stuck ? [-9, 0, 9] : [-9, 0, 0], stuck ? [0, 0, 0] : [8, 0, 0], 0.7, 0xc9a86a).ball(stuck ? [-9, 0, 9] : [-9, 0, 0], [2.6, 1.3, 1.3], 0xe8e2d2).ball(stuck ? [0, 0, 0] : [8.6, 0, 0], 1.1, 0xaab2bd), 32, 32, { x: 16, y: stuck ? 24 : 16, turn })
const bundle = (r: number) => render(new Model(30).ball([0, 0, r * 0.7], [r, r * 0.75, r * 0.7], 0x9a7450).limb([0, -r * 0.75, r * 0.7], [0, r * 0.75, r * 0.7], r * 0.74, 0x8d6946).add((x, y, z) => max(abs(abs(x) - r * 0.42) - 0.7, (Math.hypot(x / r, y / (r * 0.8), (z - r * 0.7) / (r * 0.76)) - 1) * r * 0.8 - 0.4), 0xd9c9a0), 32, 32, { x: 16, y: 22 })
/** Feet in the soft ground, as they are from above: x forward, y to the side. */
const FEET: Record<string, readonly (readonly [number, number])[]> = {
  hoof: [[-5, -3], [-4, -3], [-3, -3], [-5, -1.6], [-4, -1.6], [-3, -1.6], [3, 2], [4, 2], [5, 2], [3, 3.4], [4, 3.4], [5, 3.4]],
  hop: [[-4, -2], [-3, -2], [-4, 2], [-3, 2], [2, -0.6], [4, 0.6]],
  paw: [[-5, -2.6], [-4, -3.4], [-4, -1.8], [-2.6, -4], [-2.2, -2.6], [-2.6, -1.2], [3, 2.6], [4, 1.8], [4, 3.4], [5.4, 1.2], [5.8, 2.6], [5.4, 4]],
  bear: [[-6, -4], [-5, -5], [-5, -4], [-5, -3], [-4, -5], [-4, -4], [-4, -3], [-2, -6], [-1.6, -4.6], [-1.4, -3.4], [-2, -2], [3, 4], [4, 3], [4, 4], [4, 5], [5, 3], [5, 4], [5, 5], [7, 2], [7.4, 3.4], [7.6, 4.6], [7, 6]],
}
const print = (turn: number, feet: string) => { const p = new Picture(32, 32), c = cos(turn), s = sin(turn); for (const [x, y] of FEET[feet]) { const u = x * c - y * s, v = x * s + y * c; p.set(Math.round(16 + u - v), Math.round(16 + (u + v) / 2), 0x2e2018, 190) } return p }
/** Other things that animals leave: droppings, a broken twig, hair on a thorn, scratched ground. */
const droppings = render(new Model(20).ball([0, 0, 1], 1.5, 0x3a2a1c).ball([2.4, 1, 0.9], 1.3, 0x45321f).ball([-1.6, 2, 0.9], 1.3, 0x33251a).ball([1, -2, 0.8], 1.2, 0x3f2d1d), 32, 32, { x: 16, y: 18 })
const twig = render(new Model(26).limb([0, 0, 0], [0, 1, 8], 0.7, 0x6b4a2c).limb([0, 1, 8], [5, 3, 5], 0.6, 0xc9a06a).limb([0, 0.6, 5], [-3, -1, 9], 0.5, 0x6b4a2c).ball([-3, -1, 9.6], 1.4, 0x7f8f45).ball([5.4, 3, 4.6], 1.4, 0xa58a3e), 32, 32, { x: 16, y: 22 })
const tuft = render(new Model(20).limb([0, 0, 0], [0, 0, 5], 0.6, 0x5a4028).limb([0, 0, 4], [3, 1, 6], 0.5, 0x5a4028).ball([1.6, 0.6, 5.6], [2, 1.4, 1.2], 0xd8c8a8).limb([2, 1, 5], [3.4, 2, 3], 0.5, 0xd8c8a8), 32, 32, { x: 16, y: 20 })
const drop = render(new Model(20).ball([0, 0, 4], [3.5, 3.5, 4], 0x7b8f4a), 32, 32, { x: 16, y: 20 })
const shadow = (r: number) => { const p = new Picture(32, 32); for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (Math.hypot((x - 15.5) / r, (y - 15.5) / r * 2) < 1) p.set(x, y, 0x0a0c18, 90); return p }
const leaf = (c: number) => { const p = new Picture(32, 32); p.set(15, 15, c); p.set(16, 15, tone(c, 1.1)); p.set(16, 16, tone(c, 0.85)); return p }
await png('small.png', () => sheet([
  ...Array.from({ length: 16 }, (_, i) => arrow(i * PI / 8, false)), ...Array.from({ length: 8 }, (_, i) => arrow(i * PI / 4, true)),
  bundle(5.5), bundle(7.2), bundle(9), drop, shadow(7), shadow(12), shadow(15.5), leaf(0xc79a45),
  ...['hoof', 'hop', 'paw', 'bear'].flatMap((feet) => Array.from({ length: 8 }, (_, i) => print(i * PI / 4, feet))), droppings, twig, tuft,
]))
// ------------------------------------------------------------- interface

const plank = (w: number, light: number, base: number, dark: number, nails = false) => {
  const p = new Picture(w, w)
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    if ((x === 0 || x === w - 1) && (y === 0 || y === w - 1)) continue
    p.set(x, y, x === 0 || y === 0 || x === w - 1 || y === w - 1 ? dark : y === 1 ? light : base)
  }
  if (nails) for (const [x, y] of [[2, 2], [w - 3, 2], [2, w - 3], [w - 3, w - 3]]) p.set(x, y, 0xffcf6b)
  return p
}
await png('panel.png', () => plank(12, 0x4a3a2a, 0x2a211a, 0x8a6a44, true))
await png('button.png', () => plank(10, 0x9a7650, 0x6b4c30, 0x1a1410))
await png('button-lit.png', () => plank(10, 0xfff0c0, 0xffcf6b, 0x1a1410))
console.log('drawn')
