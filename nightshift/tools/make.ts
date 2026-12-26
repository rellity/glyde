// Draws the placeholder art: bun nightshift/tools/make.ts
// The raccoon and the guard are files of Aseprite. Once you change them there, do not run this again, or they are overwritten.
import { writeAseprite } from '../../tests/aseprite'
import { Art } from '../../platformer/tools/canvas.mjs'
import { writePng } from '../../packages/glyde/src/native/png'

const to = (file: string) => new URL('../art/' + file, import.meta.url)
/** Colors as numbers, and `[color, alpha]` for the few that let light through. */
const bytes = (a: Art, alpha = 255) => { const out: number[] = []; for (const c of a.px) out.push(c >> 16 & 255, c >> 8 & 255, c & 255, c ? alpha : 0); return out }
const save = (file: string, a: Art, clear: Record<number, number> = {}) => {
  const px = bytes(a)
  a.px.forEach((c: number, i: number) => { if (c in clear) px[i * 4 + 3] = clear[c] })
  return Bun.write(to(file), writePng(a.w, a.h, new Uint8Array(px)))
}
/** Not random, so that the same files come out each time. */
const dice = (seed: number) => { let s = seed * 7919 + 17; return (n: number) => { s = (s * 1103515245 + 12345) & 0x7fffffff; return (s >> 8) % n } }

// -------------------------------------------------------------- characters

const W = 22, H = 24
type Way = 'side' | 'down' | 'up'
const FUR = 0x8d92a8, FUR2 = 0xb9bdd0, FUR3 = 0x5f6480, MASK = 0x272a3f, WHITE = 0xf3f1e6, NOSE = 0x14141f
/** Two feet, of which one is up. `phase` goes from 0 to 3, and 0 and 2 stand on both. */
const feet = (a: Art, x: number, y: number, phase: number, c: number, gap = 5) => {
  const up = phase === 1 ? 0 : phase === 3 ? 1 : -1
  for (const i of [0, 1]) a.rect(x + i * gap, y - (up === i ? 1 : 0), 3, 2, c)
}
function tail(a: Art, points: [number, number][]) { points.forEach(([x, y], i) => a.rect(x, y, 3, 3, i % 2 ? MASK : FUR2)) }

function raccoon(way: Way, phase: number, pose: 'go' | 'dash' | 'caught' = 'go') {
  const body = new Art(W, H), face = new Art(W, H)
  const bob = phase % 2 ? 1 : 0, y = pose === 'dash' ? 3 : bob
  const ears = (x: number, gap: number, inside = 0xd99a9a) => { for (const [i, e] of [x, x + gap].entries()) { body.rect(e, 2 + y, 3, 4, FUR3); if (way !== 'up') body.rect(e + (i ? 0 : 1), 3 + y, 2, 2, inside) } }
  if (way === 'down') {
    tail(body, phase % 2 ? [[14, 17], [16, 16], [17, 14]] : [[14, 17], [16, 17], [18, 15]])
    feet(body, 7, 21, phase, MASK)
    body.ball(10.5, 17, 5, 4.6, FUR, FUR2, FUR3)
    body.rect(8, 16, 6, 4, FUR2)
    ears(4, 11)
    body.ball(10.5, 9 + y, 7.4, 5.8, FUR, FUR2, FUR3)
    face.rect(4, 8 + y, 14, 3, MASK); face.rect(5, 11 + y, 4, 1, MASK); face.rect(13, 11 + y, 4, 1, MASK)
    face.rect(9, 7 + y, 4, 1, FUR2); face.rect(8, 11 + y, 6, 3, WHITE); face.rect(10, 12 + y, 2, 1, NOSE)
    if (pose === 'caught') for (const x of [6, 13]) { face.set(x, 8 + y, WHITE); face.set(x + 2, 8 + y, WHITE); face.set(x + 1, 9 + y, WHITE); face.set(x, 10 + y, WHITE); face.set(x + 2, 10 + y, WHITE) }
    else for (const x of [6, 13]) { face.rect(x, 8 + y, 3, 3, WHITE); face.rect(x + 1, 8 + y, 1, 2, NOSE) }
  } else if (way === 'up') {
    feet(body, 7, 21, phase, MASK)
    body.ball(10.5, 17, 5, 4.6, FUR, FUR2, FUR3)
    ears(4, 11)
    body.ball(10.5, 9 + y, 7.4, 5.8, FUR, FUR2, FUR3)
    tail(body, phase % 2 ? [[9, 20], [10, 18], [11, 15], [10, 13]] : [[9, 20], [8, 18], [8, 15], [9, 13]])
  } else {
    tail(body, pose === 'dash' ? [[5, 17], [3, 17], [1, 17]] : phase % 2 ? [[5, 18], [3, 16], [2, 13]] : [[5, 18], [3, 17], [2, 14]])
    feet(body, 7, 21, phase, MASK, 6)
    body.ball(11, 17, 5.4, 4.4, FUR, FUR2, FUR3)
    ears(7, 7)
    body.ball(12, 9 + y, 6.8, 5.8, FUR, FUR2, FUR3)
    face.rect(17, 10 + y, 4, 3, WHITE); face.rect(20, 10 + y, 2, 2, NOSE)
    face.rect(11, 8 + y, 8, 3, MASK); face.rect(11, 11 + y, 4, 1, MASK)
    face.rect(14, 8 + y, 3, 3, WHITE); face.rect(16, 9 + y, 1, 2, NOSE)
  }
  return [body.outline(0x10121f), face]
}
function guard(way: Way, phase: number) {
  const body = new Art(W, H), face = new Art(W, H)
  const COAT = 0x3f5f9e, COAT2 = 0x5a80c6, COAT3 = 0x2b4377, SKIN = 0xe8b48c, SKIN2 = 0xc98d68, GOLD = 0xffd45c, CAP = 0x24335c
  const y = phase % 2 ? 1 : 0
  feet(body, 7, 21, phase, 0x1a1c2c); body.rect(7, 18, 8, 3, COAT3)
  body.rect(6, 11 + y, 10, 8, COAT); body.rect(6, 11 + y, 2, 7, COAT2); body.rect(14, 12 + y, 2, 7, COAT3)
  body.rect(6, 17 + y, 10, 1, 0x1a1c2c)
  body.ball(10.5, 7 + y, 5.4, 4.8, SKIN, SKIN, SKIN2)
  body.rect(5, 1 + y, 12, 4, CAP); body.rect(6, y, 10, 1, CAP)
  const torch = (x: number, h: number) => { face.rect(x, h + y, 3, 3, SKIN); face.rect(x + 1, h + y + 1, 3, 2, 0x20222f); face.rect(x + 4, h + y, 1, 4, GOLD) }
  if (way === 'down') {
    body.rect(5, 5 + y, 12, 1, 0x141c36)
    face.rect(10, 1 + y, 2, 2, GOLD); face.rect(7, 7 + y, 2, 2, NOSE); face.rect(13, 7 + y, 2, 2, NOSE); face.rect(9, 10 + y, 4, 1, 0x7a4a35)
    face.rect(10, 12 + y, 2, 5, 0x1a1c2c); face.rect(7, 13 + y, 2, 2, GOLD)
    face.rect(15, 13 + y, 3, 4, COAT2); face.rect(15, 17 + y, 3, 2, 0x20222f); face.rect(15, 19 + y, 3, 1, GOLD)
  } else if (way === 'up') {
    body.rect(6, 5 + y, 10, 4, 0x5b3a2c)
    face.rect(4, 13 + y, 3, 4, COAT2); face.rect(4, 11 + y, 3, 2, 0x20222f)
  } else {
    body.rect(9, 5 + y, 10, 1, 0x141c36); body.rect(5, 6 + y, 3, 4, 0x5b3a2c)
    face.rect(13, 7 + y, 2, 2, NOSE); face.rect(15, 1 + y, 2, 2, GOLD)
    face.rect(9, 13 + y, 5, 3, COAT2); torch(13, 13)
  }
  return [body.outline(0x10121f), face]
}
type Drawn = Art[]
async function animation(file: string, tags: [name: string, ms: number, frames: Drawn[]][]) {
  const all = tags.flatMap(([, ms, frames]) => frames.map((layers) => ({ ms, layers })))
  const shadow = new Art(W, H); shadow.ball(10.5, 21.5, 6.5, 2, 0x05060f)
  let at = 0
  await Bun.write(to(file), writeAseprite({
    width: W, height: H,
    layers: [{ name: 'shadow', opacity: 110 }, { name: 'body' }, { name: 'face' }],
    frames: all.map(({ ms, layers }, i) => ({
      ms,
      cels: [i ? { layer: 0, link: 0 } : { layer: 0, w: W, h: H, pixels: bytes(shadow) }, ...layers.map((l, j) => ({ layer: j + 1, w: W, h: H, pixels: bytes(l) }))],
    })),
    tags: tags.map(([name, , frames]) => ({ name, from: at, to: (at += frames.length) - 1 })),
  }))
}
const ways: Way[] = ['side', 'down', 'up']
await animation('raccoon.aseprite', [
  ...ways.map((w) => [`idle-${w}`, 450, [raccoon(w, 0), raccoon(w, 1)]] as [string, number, Drawn[]]),
  ...ways.map((w) => [`run-${w}`, 80, [0, 1, 2, 3].map((p) => raccoon(w, p))] as [string, number, Drawn[]]),
  ...ways.map((w) => [`dash-${w}`, 60, [raccoon(w, 1, 'dash'), raccoon(w, 3, 'dash')]] as [string, number, Drawn[]]),
  ['caught', 160, [raccoon('down', 0, 'caught'), raccoon('down', 1, 'caught')]],
])
await animation('guard.aseprite', [
  ...ways.map((w) => [`idle-${w}`, 600, [guard(w, 0), guard(w, 1)]] as [string, number, Drawn[]]),
  ...ways.map((w) => [`walk-${w}`, 140, [0, 1, 2, 3].map((p) => guard(w, p))] as [string, number, Drawn[]]),
])

// ------------------------------------------------------------------ tiles

const T = 16
const TOP = 0x171a33, EDGE = 0x3d4478, FACE = 0x414a82, FACE2 = 0x4f5a9c, FACE3 = 0x2c3363, WOOD = 0x6b4a4e, WOOD2 = 0x85605d
const GLASS = 0x7fb4ff
/** A wall from above. Its edges are where the next tile is open: 1 above, 2 left, 4 right. With 8 it is open below, and the front can be seen. */
function wall(open: number, window = false) {
  const a = new Art(T, T)
  a.rect(0, 0, T, T, TOP)
  if (open & 8) {
    a.rect(0, 4, T, 12, FACE); a.rect(0, 4, T, 1, FACE2); a.rect(0, 3, T, 1, EDGE)
    a.rect(0, 12, T, 4, FACE3); a.rect(0, 12, T, 1, WOOD2); a.rect(0, 15, T, 1, WOOD)
    if (open & 2) a.rect(0, 4, 1, 12, FACE2)
    if (open & 4) a.rect(15, 4, 1, 12, FACE3)
  }
  if (open & 1) a.rect(0, 0, T, 1, EDGE)
  if (open & 2) a.rect(0, 0, 1, open & 8 ? 4 : T, EDGE)
  if (open & 4) a.rect(15, 0, 1, open & 8 ? 4 : T, EDGE)
  if (window) { a.rect(2, 4, 12, 9, WOOD2); a.rect(3, 5, 10, 7, GLASS); a.rect(7, 5, 2, 7, WOOD2); a.rect(1, 12, 14, 1, 0xa5817a) }
  return a
}
/** Three kinds of floor. `dark` is next to a wall, in its shadow. */
function ground(kind: number, seed: number, dark: boolean) {
  const a = new Art(T, T), roll = dice(seed + kind * 10)
  const [base, line, light] = [[0x343056, 0x2a2748, 0x3e3965], [0x2b3a58, 0x233049, 0x354769], [0x4a2b4a, 0x3d233f, 0x5a3557]][kind]
  a.rect(0, 0, T, T, base)
  if (kind === 0) { for (const y of [0, 8]) a.rect(0, y, T, 1, line); a.rect(seed % 2 ? 4 : 11, 1, 1, 7, line); a.rect(seed % 2 ? 12 : 3, 9, 1, 7, line); a.rect(1 + roll(8), 3 + roll(3), 4, 1, light) }
  if (kind === 1) { if (seed % 2) a.rect(0, 0, T, T, light); a.rect(0, 0, T, 1, line); a.rect(0, 0, 1, T, line); a.set(3 + roll(10), 3 + roll(10), line) }
  if (kind === 2) { for (let y = 0; y < T; y += 4) for (let x = (y / 4 + seed) % 2 ? 2 : 0; x < T; x += 4) a.set(x, y + 1, light); a.rect(0, 0, 1, 1, line) }
  if (dark) for (let y = 0; y < 5; y++) for (let x = 0; x < T; x++) if (y < 3 || (x + y) % 2) a.set(x, y, line)
  return a
}
const PLINTH = 0xb8b3c8, PLINTH2 = 0xd9d5e4, PLINTH3 = 0x827d9b
const plinth = (draw: (a: Art) => void) => { const a = new Art(T, T); a.rect(2, 9, 12, 7, PLINTH3); a.rect(2, 9, 12, 2, PLINTH2); a.rect(3, 11, 9, 4, PLINTH); draw(a); return a.outline(0x10121f) }
const plain = (draw: (a: Art) => void) => { const a = new Art(T, T); draw(a); return a.outline(0x10121f) }
const picture = (draw: (a: Art) => void) => { const a = new Art(T, T); a.rect(2, 4, 12, 8, 0xd9a441); a.rect(3, 5, 10, 6, 0x1f2a48); draw(a); return a }
const things = [
  plain((a) => { a.rect(3, 12, 10, 4, PLINTH3); a.rect(4, 1, 8, 12, PLINTH); a.rect(4, 1, 2, 12, PLINTH2); a.rect(10, 2, 2, 11, PLINTH3); a.rect(3, 0, 10, 2, PLINTH2) }), // 0 column
  plinth((a) => { a.ball(8, 5, 3.4, 3.6, 0x4fb0a5, 0x8ad8cd, 0x2f7f80); a.rect(7, 0, 3, 2, 0x4fb0a5) }), // 1 vase
  plinth((a) => { a.ball(8, 3, 2.6, 2.8, PLINTH2, WHITE, PLINTH); a.rect(6, 6, 5, 3, PLINTH2) }), // 2 bust
  plain((a) => { a.rect(1, 6, 14, 4, 0xa8464e); a.rect(1, 6, 14, 1, 0xd2656a); a.rect(1, 10, 14, 2, 0x7a2f3a); a.rect(2, 12, 2, 3, WOOD); a.rect(12, 12, 2, 3, WOOD) }), // 3 bench
  plain((a) => { a.rect(5, 11, 6, 5, 0xb5604a); a.rect(5, 11, 6, 1, 0xd98667); for (const [x, y] of [[8, 5], [4, 6], [12, 6], [6, 3], [10, 3]]) a.ball(x, y, 2.6, 3, 0x3f8f5f, 0x6cc083, 0x27644a) }), // 4 plant
  picture((a) => { a.ball(8, 8, 2, 2, 0xffd45c); a.rect(3, 9, 10, 2, 0x3f8f5f) }), // 5
  picture((a) => { a.rect(4, 6, 3, 4, 0xe5695e); a.rect(8, 6, 4, 2, 0x5a80c6); a.rect(8, 9, 4, 1, 0xffd45c) }), // 6
  plain((a) => { a.rect(6, 6, 4, 4, 0xffe9a8); a.rect(5, 5, 6, 1, 0xd9a441); a.rect(6, 10, 4, 1, 0xd9a441) }), // 7 lamp on the wall
  plinth((a) => { a.rect(3, 6, 10, 3, 0x39406f) }), // 8 plinth of a piece
]
const pieces = [
  plain((a) => { a.rect(3, 4, 10, 4, 0xffd45c); for (const x of [3, 7, 11]) a.rect(x, 2, 2, 3, 0xffd45c); a.rect(3, 9, 10, 2, 0xd99a2b); a.rect(7, 5, 2, 2, 0xe5483b) }), // crown
  plain((a) => { a.poly([[8, 1], [14, 6], [8, 14], [2, 6]], 0x5ce0e6); a.poly([[8, 1], [11, 6], [8, 14], [5, 6]], 0xc4fbff); a.rect(3, 6, 11, 1, 0x2fa6bd) }), // gem
  plain((a) => { a.ball(8, 6, 4, 4.4, 0xe7c48a, 0xffe9bd, 0xb58a52); a.rect(5, 6, 2, 2, NOSE); a.rect(9, 6, 2, 2, NOSE); a.rect(6, 10, 5, 3, 0xe7c48a); a.rect(7, 10, 1, 3, 0xb58a52); a.rect(9, 10, 1, 3, 0xb58a52) }), // skull
  plain((a) => { a.rect(3, 3, 10, 10, 0xd9a441); a.rect(4, 4, 8, 8, 0x8fc7e8); a.ball(8, 7, 2, 2.4, 0xe8b48c); a.rect(6, 9, 5, 3, 0x7a2f3a) }), // small painting
  plain((a) => { a.rect(4, 2, 8, 5, 0xffd45c); a.rect(2, 3, 2, 3, 0xd99a2b); a.rect(12, 3, 2, 3, 0xd99a2b); a.rect(5, 7, 6, 1, 0xffd45c); a.rect(7, 8, 2, 3, 0xd99a2b); a.rect(5, 11, 6, 2, 0xffd45c) }), // cup
  plain((a) => { a.ball(8, 8, 5, 5.4, 0xe0a0ff, 0xf6ddff, 0x9a5cc4); a.rect(3, 7, 10, 1, 0xffd45c); a.rect(3, 9, 10, 1, 0xffd45c) }), // egg
]
const door = (open: boolean) => { const a = wall(8); a.rect(2, 2, 12, 14, 0x10121f); a.rect(3, 3, 10, 13, open ? 0x9fd8ff : 0x59414a); if (open) { a.rect(3, 3, 10, 5, 0xd6f1ff) } else { a.rect(4, 4, 4, 11, 0x6b4f57); a.rect(9, 4, 3, 11, 0x6b4f57); a.rect(10, 9, 1, 2, 0xffd45c) } return a }

const tiles: Art[] = [
  ...Array.from({ length: 16 }, (_, i) => wall(i)), // 0 to 15
  ...[0, 1, 2].flatMap((k) => [ground(k, 1, false), ground(k, 2, false), ground(k, 1, true), ground(k, 2, true)]), // 16 to 27
  wall(8, true), door(false), door(true), new Art(T, T), // 28 to 31, the last is empty
  ...things, // 32
]
const sheet = new Art(T * 8, T * 6)
tiles.forEach((t, i) => sheet.paste(t, (i % 8) * T, Math.floor(i / 8) * T))
await save('tiles.png', sheet, { [GLASS]: 46 })
const treasure = new Art(T * 6, T)
pieces.forEach((p, i) => treasure.paste(p, i * T, 0))
await save('pieces.png', treasure)

// ------------------------------------------------------ city, panel, button

function city(seed: number, w: number, h: number, wall: number, lights: number[], low: number, high: number, chance: number) {
  const a = new Art(w, h), roll = dice(seed)
  for (let x = 0; x < w;) {
    const wide = Math.min(w - x, 9 + roll(14)), tall = low + roll(high - low), top = h - tall
    a.rect(x, top, wide - 1, tall, wall)
    if (roll(3) === 0 && wide > 8) a.rect(x + 3 + roll(3), top - 5, 1, 5, wall)
    for (let y = top + 3; y < h - 2; y += 4) for (let i = x + 2; i < x + wide - 3; i += 3) if (roll(100) < chance) a.rect(i, y, 1, 2, lights[roll(lights.length)])
    x += wide
  }
  return a
}
await save('city-far.png', city(3, 256, 80, 0x1b2350, [0x4a5aa0, 0x5f6fb8], 24, 70, 40))
await save('city-near.png', city(8, 256, 64, 0x10142f, [0xffd98a, 0xffb85c, 0x8fc7ff], 14, 52, 34))

const panel = new Art(12, 12)
panel.rect(1, 0, 10, 12, 0x6d78c4); panel.rect(0, 1, 12, 10, 0x6d78c4); panel.rect(1, 1, 10, 10, 0x1c2145); panel.rect(2, 2, 8, 1, 0x2b3268)
for (const [x, y] of [[2, 2], [9, 2], [2, 9], [9, 9]]) panel.set(x, y, 0xffd45c)
await save('panel.png', panel)
const plate = (light: number, base: number, dark: number) => { const a = new Art(10, 10); a.rect(1, 0, 8, 10, dark); a.rect(0, 1, 10, 8, dark); a.rect(1, 1, 8, 7, base); a.rect(1, 1, 8, 1, light); return a }
await save('button.png', plate(0x5663ad, 0x39427f, 0x131735))
await save('button-lit.png', plate(0xffefb0, 0xffd45c, 0x8a5a1a))
