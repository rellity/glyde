// Draws the placeholder art and lays out the level: node platformer/tools/make.mjs
// The level is a map for the Tiled editor. Once you change it there, do not run this again, or it is overwritten.
import { writeFileSync } from 'node:fs'
import { Art } from '../../battle/tools/canvas.mjs'

const to = (file) => new URL('../art/' + file, import.meta.url)
const T = 16

// ------------------------------------------------------------------ tiles

const STONE = 0x3a4a63, LIGHT = 0x4d6180, DARK = 0x2b384d, EDGE = 0x1d2737, MOSS = 0x7fb069, MOSS2 = 0xa9d18e, MOSS3 = 0x55813f, WOOD = 0xb5794a, WOOD2 = 0xd79a63, WOOD3 = 0x7d4f30
/** Not random, so that the same files come out each time. */
const dice = (seed) => { let s = seed * 7919 + 17; return (n) => { s = (s * 1103515245 + 12345) & 0x7fffffff; return (s >> 8) % n } }

function stone(seed, { top = false, left = false, right = false, bottom = false } = {}) {
  const a = new Art(T, T), roll = dice(seed)
  a.rect(0, 0, T, T, STONE)
  // Courses of hewn blocks.
  const shift = seed % 2 ? 5 : 11
  for (const y of [7, 15]) a.rect(0, y, T, 1, DARK)
  a.rect(shift, 0, 1, 7, DARK); a.rect((shift + 8) % 16, 8, 1, 7, DARK)
  a.rect(0, 8, T, 1, LIGHT)
  for (let i = 0; i < 4; i++) a.set(roll(16), roll(16), roll(2) ? LIGHT : DARK)
  if (left) { a.rect(0, 0, 1, T, EDGE); a.rect(1, 0, 1, T, LIGHT) }
  if (right) { a.rect(15, 0, 1, T, EDGE); a.rect(14, 0, 1, T, DARK) }
  if (bottom) a.rect(0, 15, T, 1, EDGE)
  if (top) {
    a.rect(0, 0, T, 4, MOSS); a.rect(0, 0, T, 1, MOSS2)
    for (let x = 0; x < T; x++) { const d = roll(4); a.rect(x, 4, 1, d, MOSS); a.set(x, 4 + d, MOSS3) }
    if (left) a.set(0, 0, 0)
    if (right) a.set(15, 0, 0)
  }
  return a
}
function plank(end) {
  const a = new Art(T, T)
  a.rect(0, 0, T, 5, WOOD); a.rect(0, 0, T, 1, WOOD2); a.rect(0, 5, T, 1, WOOD3)
  a.rect(4, 2, 5, 1, WOOD3); a.rect(12, 3, 3, 1, WOOD3)
  if (end) { const x = end < 0 ? 0 : 13; a.rect(x, 0, 3, 7, WOOD3); a.rect(x + 1, 1, 1, 5, WOOD2) }
  return a
}
function spikes() {
  const a = new Art(T, T)
  for (const x of [0, 5, 10]) {
    a.poly([[x, 16], [x + 2.9, 5], [x + 5.8, 16]], 0xc9d6e2)
    a.poly([[x + 3, 16], [x + 3, 6], [x + 5.8, 16]], 0x7f92a8)
  }
  a.rect(0, 15, T, 1, EDGE)
  return a
}
function plant(kind) {
  const a = new Art(T, T)
  if (kind < 2) for (const [x, h, lean] of kind ? [[4, 6, -1], [7, 9, 0], [10, 5, 1]] : [[6, 4, -1], [8, 6, 1]]) { a.line(x, 15, x + lean, 15 - h, MOSS3); a.set(x + lean, 15 - h, MOSS2) }
  else { a.line(8, 15, 8, 8, MOSS3); a.set(7, 12, MOSS); a.set(9, 11, MOSS); a.ball(8, 6, 2.4, 2.4, 0xffd9ec, 0xffffff, 0xe59ac0); a.set(8, 6, 0xffc93c) }
  return a
}
/** Ground that rises from one height to another, in pixels. */
function slope(from, to) {
  const a = stone(6)
  for (let x = 0; x < T; x++) {
    const y = Math.round(T - from - (to - from) * (x + 0.5) / T)
    for (let i = 0; i < T; i++) if (i < y) a.set(x, i, 0); else if (i < y + 4) a.set(x, i, i === y ? MOSS2 : MOSS); else if (i === y + 4) a.set(x, i, MOSS3)
  }
  return a
}
// Rows of the picture: with moss, inside, planks, things. The number is the frame.
const tiles = [
  ...[{ left: 1 }, {}, { right: 1 }, { left: 1, right: 1 }].map((e, i) => stone(i + 1, { ...e, top: true })),
  ...[{ left: 1 }, {}, { right: 1 }, { left: 1, right: 1 }].map((e, i) => stone(i + 5, e)),
  plank(-1), plank(0), plank(1), spikes(), plant(0), plant(1), plant(2), stone(12),
  slope(0, 8), slope(8, 16),
]
const picture = new Art(T * 8, T * 3)
tiles.forEach((t, i) => picture.paste(t, (i % 8) * T, Math.floor(i / 8) * T))
picture.save(to('tiles.png'))

// ---------------------------------------------------------------- sprites

const INK = { o: 0xf2703d, O: 0xc94a2b, l: 0xffa45c, k: 0x2a1420, w: 0xfff4d6, y: 0xffd84a, Y: 0xffa62b, r: 0xe5483b }
const drawn = (rows, ink = INK) => { const a = new Art(16, 16); rows.forEach((row, y) => [...row].forEach((c, x) => { if (ink[c]) a.set(x, y, ink[c]) })); return a }
/** A small creature with a flame for hair. */
function imp({ flame = 0, legs = 'stand', y = 0, eyes = 'open' }) {
  const a = new Art(16, 16)
  const flames = [
    [[8, 0], [6, 1], [8, 1], [9, 2]], [[6, 0], [7, 1], [9, 1], [7, 2]], [[9, 0], [8, 1], [10, 1], [7, 2]],
  ][flame]
  a.rect(6, 2 + y, 5, 2, INK.Y); a.rect(7, 2 + y, 3, 2, INK.y)
  for (const [fx, fy] of flames) a.set(fx, fy + y, fy ? INK.y : INK.w)
  a.rect(4, 4 + y, 9, 8, INK.o); a.rect(5, 3 + y, 7, 1, INK.o)
  a.rect(4, 5 + y, 1, 6, INK.l); a.rect(5, 4 + y, 3, 1, INK.l); a.rect(12, 5 + y, 1, 7, INK.O); a.rect(5, 11 + y, 7, 1, INK.O)
  if (eyes === 'open') { a.rect(8, 6 + y, 1, 3, INK.k); a.rect(11, 6 + y, 1, 3, INK.k); a.set(8, 6 + y, INK.w); a.set(11, 6 + y, INK.w) }
  else { a.rect(8, 7 + y, 2, 1, INK.k); a.rect(11, 7 + y, 2, 1, INK.k) }
  const foot = (x, fy, w = 2) => { a.rect(x, fy, w, 16 - fy > 3 ? 3 : 16 - fy, INK.O); a.rect(x, Math.min(15, fy + 2), w + 1, 1, INK.k) }
  if (legs === 'stand') { foot(5, 12 + y); foot(10, 12 + y) }
  else if (legs === 'wide') { foot(3, 12); foot(11, 12) }
  else if (legs === 'pass') { foot(7, 12); foot(8, 11) }
  else if (legs === 'up') { foot(5, 11); foot(9, 12) }
  else { foot(4, 13); foot(11, 11) }
  return a
}
function slime(flat) {
  const a = new Art(16, 16)
  const h = flat ? 7 : 9
  a.ball(7.5, 16 - h / 2, flat ? 7.4 : 6.4, h / 2 + 0.4, 0x8b6fd6, 0xb7a0f0, 0x6148a8)
  a.rect(flat ? 1 : 2, 14, flat ? 14 : 12, 2, 0x6148a8)
  for (const x of [4, 9]) { a.rect(x, 16 - h + 2, 2, 3, INK.w); a.set(x, 16 - h + 3, INK.k); a.set(x, 16 - h + 4, INK.k) }
  return a
}
function spark(wide) {
  const a = new Art(16, 16)
  a.poly([[8, 2], [8 + wide, 8], [8, 14], [8 - wide, 8]], INK.Y)
  a.poly([[8, 4], [8 + wide * 0.55, 8], [8, 12], [8 - wide * 0.55, 8]], INK.y)
  a.rect(8, 6, 1, 3, INK.w)
  return a
}
const crate = () => { const a = new Art(16, 16); a.rect(0, 0, 16, 16, WOOD3); a.rect(1, 1, 14, 14, WOOD); a.line(2, 2, 13, 13, WOOD2, 2); a.line(13, 2, 2, 13, WOOD2, 2); a.rect(1, 1, 14, 2, WOOD2); a.rect(1, 13, 14, 2, WOOD3); a.rect(1, 1, 2, 14, WOOD2); a.rect(13, 1, 2, 14, WOOD); return a }
const spring = (up) => { const a = new Art(16, 16), y = up ? 3 : 10; for (let r = y + 3; r < 15; r += 2) a.rect(4 + (r % 4 ? 1 : 0), r, 7, 1, 0xc9d6e2); a.rect(1, y, 14, 3, INK.r); a.rect(1, y, 14, 1, 0xff8a6b); a.rect(2, 15, 12, 1, EDGE); return a }
function brazier(frame) {
  const a = new Art(16, 16)
  a.rect(7, 11, 2, 4, 0x7f92a8); a.rect(4, 15, 8, 1, 0x5f7187); a.rect(3, 8, 10, 2, 0xc9d6e2); a.rect(4, 10, 8, 1, 0x7f92a8)
  if (frame) { const s = frame === 1 ? 0 : 1; a.poly([[4, 8], [6 + s, 1], [8, 4], [10 - s, 2], [12, 8]], INK.Y); a.poly([[6, 8], [8 - s, 3], [10, 8]], INK.y); a.rect(7, 6, 2, 2, INK.w) }
  else { a.rect(5, 7, 6, 1, 0x3a2a30) }
  return a
}
const sprites = [
  imp({}), imp({ flame: 1, y: 1 }), imp({ flame: 2, legs: 'wide' }), imp({ flame: 0, legs: 'pass' }), imp({ flame: 1, legs: 'up' }), imp({ flame: 2, legs: 'pass' }), imp({ flame: 0, legs: 'jump' }), imp({ flame: 1, legs: 'wide', eyes: 'shut' }),
  slime(false), slime(true), spark(5), spark(3), spark(1), crate(), spring(false), spring(true),
  brazier(0), brazier(1), brazier(2),
]
const all = new Art(T * 8, T * 3)
sprites.forEach((s, i) => all.paste(s, (i % 8) * T, Math.floor(i / 8) * T))
all.save(to('sprites.png'))

// ------------------------------------------------------------------ level

const W = 150, H = 18
const solid = Array.from({ length: H }, () => new Array(W).fill(false))
const ground = new Array(W * H).fill(0), plants = new Array(W * H).fill(0)
const objects = []
let id = 1
const place = (type, column, row, width = 1, height = 1, properties = {}) => objects.push({
  id: id++, name: '', type, x: column * T, y: row * T, width: width * T, height: height * T, rotation: 0, visible: true,
  properties: Object.entries(properties).map(([name, value]) => ({ name, type: 'float', value })),
})
const land = (from, to, top) => { for (let x = from; x <= to; x++) for (let y = top; y < H; y++) solid[y][x] = true }
/** Gently up to the right from `from`, one tile higher in every two, and down again on the other side of `top` and the one next to it. */
const slopes = new Map()
const hill = (from, top) => {
  for (let i = 0; i < top - from; i++) {
    const row = 13 - (i >> 1)
    for (const [x, mirrored] of [[from + i, false], [top + 1 + top - from - i, true]]) {
      land(x, x, row)
      // Tiled marks a mirrored tile with the highest bit.
      slopes.set(row * W + x, 17 + (i & 1) + (mirrored ? 0x80000000 : 0))
    }
  }
}
const ledge = (from, to, row) => { for (let x = from; x <= to; x++) ground[row * W + x] = (x === from ? 8 : x === to ? 10 : 9) + 1 }
const sparks = (...places) => { for (const [x, y] of places) place('spark', x, y) }

place('hero', 3, 13)
land(0, 17, 14); sparks([8, 10], [9, 9], [10, 9], [11, 10])
hill(5, 9); land(9, 10, 12)
sparks([18, 10], [19, 9], [20, 10])
land(21, 26, 14); land(27, 34, 12); place('slime', 30, 11); sparks([24, 11], [32, 10], [33, 10])
ledge(36, 37, 11); sparks([36, 9], [37, 9])
land(39, 56, 14); place('flame', 40, 13); ledge(42, 44, 11); ledge(46, 48, 8); ledge(50, 53, 5); place('slime', 47, 13); place('slime', 53, 13)
sparks([43, 10], [47, 7], [51, 4], [52, 4], [53, 4])
place('lift', 58, 13, 3, 0.5, { dx: 5 * T, seconds: 5 }); sparks([60, 10], [62, 9], [64, 10])
land(67, 74, 13); land(75, 84, 9); place('crate', 70, 12); place('flame', 77, 8); sparks([75, 7], [80, 7], [81, 7])
land(85, 95, 15); for (let x = 85; x <= 95; x++) plants[14 * W + x] = 12
place('spikes', 85, 14.4, 11, 0.6); ledge(87, 88, 9); ledge(91, 92, 8); sparks([87, 7], [92, 6])
land(96, 113, 11); place('slime', 100, 10); place('slime', 106, 10); place('spring', 111, 10); sparks([103, 8], [104, 8], [111, 5], [111, 3])
land(114, 126, 4); place('flame', 116, 3); sparks([119, 2], [120, 2], [121, 2])
place('lift', 128, 5, 3, 0.5, { dy: 8 * T, seconds: 6 })
land(132, 149, 14); place('crate', 136, 13); place('crate', 136, 12); place('slime', 139, 13); ledge(134, 135, 10); sparks([134, 8], [135, 8])
place('goal', 145, 13)

const at = (x, y) => y >= H || x < 0 || x >= W || (y >= 0 && solid[y][x])
const roll = dice(4)
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (solid[y][x]) {
  const left = !at(x - 1, y), right = !at(x + 1, y), top = !at(x, y - 1)
  if (slopes.has(y * W + x)) { ground[y * W + x] = slopes.get(y * W + x); continue }
  ground[y * W + x] = 1 + (top ? 0 : 4) + (left && right ? 3 : left ? 0 : right ? 2 : 1)
  if (!top && !left && !right && roll(5) === 0) ground[y * W + x] = 16
  if (top && y > 0 && !plants[(y - 1) * W + x] && roll(3) === 0) plants[(y - 1) * W + x] = 13 + roll(3)
}
const layer = (name, data) => ({ id: id++, name, type: 'tilelayer', x: 0, y: 0, width: W, height: H, opacity: 1, visible: true, data })
const flag = (name) => [{ name, type: 'bool', value: true }]
writeFileSync(new URL('../src/level.json', import.meta.url), JSON.stringify({
  type: 'map', version: '1.10', tiledversion: '1.11.0', orientation: 'orthogonal', renderorder: 'right-down', infinite: false,
  width: W, height: H, tilewidth: T, tileheight: T, compressionlevel: -1, nextlayerid: 1000, nextobjectid: 1000,
  tilesets: [{
    firstgid: 1, name: 'quarry', image: '../art/tiles.png', imagewidth: T * 8, imageheight: T * 3, columns: 8, tilecount: 24, tilewidth: T, tileheight: T, margin: 0, spacing: 0,
    tiles: [...[0, 1, 2, 3, 4, 5, 6, 7, 15].map((id) => ({ id, properties: flag('solid') })), ...[8, 9, 10].map((id) => ({ id, properties: flag('oneWay') })), ...['0,0.5', '0.5,1'].map((value, i) => ({ id: 16 + i, properties: [{ name: 'slope', type: 'string', value }] }))],
  }],
  layers: [layer('plants', plants), layer('ground', ground), { id: id++, name: 'things', type: 'objectgroup', draworder: 'topdown', x: 0, y: 0, opacity: 1, visible: true, objects }],
}) + '\n')
console.log(`${objects.filter((o) => o.type === 'spark').length} sparks, ${objects.length} things`)
