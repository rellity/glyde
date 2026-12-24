// Draws the placeholder sprites as PNG files: node battle/tools/art.mjs
import { writeFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'

class Art {
  constructor(w, h) { this.w = w; this.h = h; this.px = new Uint32Array(w * h) }
  set(x, y, c) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = c }
  get(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.px[y * this.w + x] : 0 }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c) }
  /** Filled ellipse, lit from the top left. */
  ball(cx, cy, rx, ry, base, light = base, dark = base) {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      const u = (x - cx) / rx, v = (y - cy) / ry
      if (u * u + v * v > 1) continue
      const lit = -u * 0.6 - v * 0.8
      this.set(x, y, lit > 0.45 ? light : lit < -0.4 ? dark : base)
    }
  }
  line(x0, y0, x1, y1, c, thick = 1) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1)
    for (let i = 0; i <= n; i++) this.rect(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), thick, thick, c)
  }
  poly(points, c) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      let inside = false
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [xi, yi] = points[i], [xj, yj] = points[j]
        if (yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside
      }
      if (inside) this.set(x, y, c)
    }
  }
  outline(c = 0x1a1426) {
    const old = this.px.slice()
    const at = (x, y) => (x >= 0 && y >= 0 && x < this.w && y < this.h ? old[y * this.w + x] : 0)
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (!at(x, y) && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1))) this.set(x, y, c)
    }
    return this
  }
  turned() { const o = new Art(this.w, this.h); for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) o.set(this.h - 1 - y, x, this.get(x, y)); return o }
  paste(src, ox, oy) { for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) if (src.get(x, y)) this.set(ox + x, oy + y, src.get(x, y)) }
  save(file) {
    const raw = Buffer.alloc((this.w * 4 + 1) * this.h)
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const c = this.get(x, y), at = y * (this.w * 4 + 1) + 1 + x * 4
      if (c) raw.set([c >> 16 & 255, c >> 8 & 255, c & 255, 255], at)
    }
    const chunk = (type, data) => {
      const body = Buffer.concat([Buffer.from(type), data]), size = Buffer.alloc(4), crc = Buffer.alloc(4)
      size.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(body))
      return Buffer.concat([size, body, crc])
    }
    const head = Buffer.alloc(13)
    head.writeUInt32BE(this.w, 0); head.writeUInt32BE(this.h, 4); head.set([8, 6, 0, 0, 0], 8)
    writeFileSync(new URL('../art/' + file, import.meta.url), Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]))
  }
}
const sheet = (file, size, rows) => {
  const all = new Art(size * rows[0].length, size * rows.length)
  rows.forEach((row, y) => row.forEach((f, x) => all.paste(f, x * size, y * size)))
  all.save(file)
}

// Heroes face left. Frames: idle, idle, step, ready, strike, hurt, down, cheer
const SKIN = 0xf2c6a0, SKIN2 = 0xd99c78, STEEL = 0xd8e2ee, WOOD = 0x8a5a3a
function hero(who, pose) {
  const a = new Art(32, 32)
  const bob = pose === 1 ? 1 : 0
  const lean = pose === 4 ? -3 : pose === 5 ? 3 : pose === 2 ? -1 : 0
  const { main, dark, hair, trim } = who
  const x = 13 + lean, y = 13 + bob
  if (who.cape) a.poly([[x + 3, y], [x + 9, y + 2], [x + 11 + (pose === 4 ? 3 : 0), 27], [x + 3, 26]], who.cape)
  if (who.robe) a.poly([[x - 1, y + 6], [x + 8, y + 6], [x + 10, 30], [x - 3, 30]], main)
  else {
    const stride = pose === 2 || pose === 4 ? 3 : 0
    a.rect(x - stride, y + 10, 3, 30 - y - 10, dark); a.rect(x + 4 + stride, y + 10, 3, 30 - y - 10, dark)
    a.rect(x - 1 - stride, 28, 4, 2, trim); a.rect(x + 3 + stride, 28, 4, 2, trim)
  }
  a.rect(x - 1, y + 1, 9, 10, main); a.rect(x + 5, y + 1, 3, 10, dark); a.rect(x - 1, y + 8, 9, 1, trim)
  // Head, face to the left
  a.ball(x + 3, y - 4, 5, 5, SKIN, SKIN, SKIN2)
  a.poly([[x - 1, y - 7], [x + 3, y - 11], [x + 9, y - 8], [x + 9, y + 1], [x + 5, y], [x + 4, y - 5]], hair)
  a.rect(x, y - 5, 1, 2, pose === 5 ? SKIN2 : 0x2a2038)
  if (who.hat) { a.poly([[x - 4, y - 6], [x + 11, y - 6], [x + 5, y - 9], [x + 9, y - 14], [x + 1, y - 9]], main); a.rect(x - 1, y - 8, 9, 1, trim) }
  if (who.hood) { a.poly([[x, y - 8], [x + 4, y - 11], [x + 10, y - 7], [x + 10, y + 2], [x + 6, y + 1], [x + 5, y - 6]], main); a.rect(x + 1, y - 9, 6, 1, trim) }
  // Arm and weapon
  const raised = pose === 3 || pose === 7
  const hx = pose === 4 ? x - 5 : raised ? x - 3 : x - 2, hy = pose === 4 ? y + 4 : raised ? y - 3 : y + 6
  a.line(x + 1, y + 3, hx, hy, main, 2); a.rect(hx, hy, 2, 2, SKIN)
  if (who.weapon === 'sword') {
    const [tx, ty] = pose === 4 ? [hx - 7, hy + 2] : raised ? [hx - 2, hy - 9] : [hx - 7, hy - 6]
    a.line(hx, hy, tx, ty, STEEL, 2); a.rect(hx, hy - 1, 2, 3, trim)
  } else {
    const [tx, ty, bx, by] = pose === 4 ? [hx - 6, hy - 2, hx + 6, hy + 4] : raised ? [hx, hy - 7, hx, hy + 12] : [hx, hy - 9, hx, 29]
    a.line(tx, ty, bx, by, WOOD); a.ball(tx, ty, 2, 2, who.gem, 0xffffff, who.gem)
  }
  a.outline()
  if (pose !== 6) return a
  const down = new Art(32, 32)
  down.paste(a.turned(), 0, 13)
  return down
}
const heroes = [
  { main: 0x3f6fc4, dark: 0x2b4b8a, trim: 0xe8c35a, hair: 0x9a5a2c, cape: 0xb5383f, weapon: 'sword' },
  { main: 0x5a3f8f, dark: 0x402b6b, trim: 0xf0a64a, hair: 0xd8d8ec, robe: true, hat: true, weapon: 'staff', gem: 0xff6a4a },
  { main: 0xe9e6f2, dark: 0xbdb7d6, trim: 0xd9566b, hair: 0xe0b050, robe: true, hood: true, weapon: 'staff', gem: 0x7fe0a0 },
]
sheet('heroes.png', 32, heroes.map((h) => [0, 1, 2, 3, 4, 5, 6, 7].map((pose) => hero(h, pose))))

// Enemies face right. Frames: idle, idle, attack, hurt
const each = (draw) => [[0, 1, 2, 3].map((f) => draw(f).outline())]
const eye = (a, x, y, hurt, c = 0xffffff) => { if (hurt) a.rect(x, y + 1, 3, 1, 0x1a1426); else { a.rect(x, y, 3, 3, c); a.rect(x + 1, y + 1, 2, 2, 0x1a1426) } }
sheet('slime.png', 32, each((f) => {
  const a = new Art(32, 32), squash = [0, 2, -4, 3][f], top = 13 + squash
  a.ball(16 + (f === 2 ? 3 : 0), (top + 30) / 2, 11 + squash / 2, (30 - top) / 2, 0x58c46a, 0x9cf0a0, 0x2f8a56)
  eye(a, 17, top + 5, f === 3); eye(a, 23, top + 5, f === 3)
  a.rect(19, top + 10, f === 2 ? 6 : 4, f === 2 ? 3 : 1, 0x1f5a3c)
  return a
}))
sheet('bat.png', 32, each((f) => {
  const a = new Art(32, 32), up = [-8, 5, -4, 7][f], y = 15
  for (const s of [-1, 1]) a.poly([[16 + s * 3, y], [16 + s * 14, y + up], [16 + s * 12, y + up + 6], [16 + s * 8, y + 5], [16 + s * 4, y + 7]], s < 0 ? 0x5b3a78 : 0x7a4f9e)
  a.ball(16, y + 2, 5, 6, 0x8f5fb5, 0xb98ad6, 0x5b3a78)
  a.poly([[12, y - 2], [12, y - 8], [16, y - 3]], 0x8f5fb5); a.poly([[17, y - 3], [21, y - 8], [21, y - 2]], 0x8f5fb5)
  eye(a, 14, y, f === 3, 0xffe066); eye(a, 18, y, f === 3, 0xffe066)
  a.rect(16, y + 5, 1, 2, 0xffffff); a.rect(19, y + 5, 1, 2, 0xffffff)
  return a
}))
sheet('golem.png', 48, each((f) => {
  const a = new Art(48, 48), b = f === 1 ? 1 : 0, reach = f === 2 ? 8 : f === 3 ? -3 : 0
  const S = 0x8d8a99, L = 0xb9b6c6, D = 0x5e5b6e
  a.ball(15, 41, 6, 6, D, S, D); a.ball(32, 41, 6, 6, D, S, D)
  a.ball(8, 28 + b, 6, 9, D, S, D)
  a.ball(24, 24 + b, 14, 13, S, L, D)
  a.ball(39 + reach * 0.6, 27 + b - reach, 7, 8, S, L, D)
  a.ball(26 + reach / 3, 10 + b, 8, 7, S, L, D)
  eye(a, 26 + Math.round(reach / 3), 8 + b, f === 3, 0x7ff0ff); eye(a, 31 + Math.round(reach / 3), 8 + b, f === 3, 0x7ff0ff)
  a.line(18, 20 + b, 23, 27 + b, 0x4a8a5a, 2); a.line(28, 30 + b, 32, 26 + b, 0x4a8a5a, 2)
  return a
}))
sheet('wyrm.png', 96, each((f) => {
  const a = new Art(96, 96), b = f === 1 ? 2 : 0, r = f === 2 ? 1 : f === 3 ? -5 : 0
  const R = 0xb8393c, L = 0xe8694c, D = 0x73233a, BELLY = 0xf0c070
  a.poly([[34, 44 + b], [6, 6 + b * 3], [22, 18 + b * 2], [30, 4 + b * 3], [36, 20 + b], [50, 12 + b * 2], [48, 46 + b]], D)
  a.poly([[38, 46 + b], [14, 14 + b * 3], [26, 26 + b * 2], [34, 14 + b * 3], [40, 28 + b], [50, 20 + b * 2], [50, 48 + b]], 0x9a2f48)
  a.line(24, 74, 6, 84, R, 7); a.line(6, 84, 2, 72, R, 4); a.poly([[0, 74], [5, 62], [9, 74]], BELLY)
  a.ball(40, 64 + b, 22, 20, R, L, D); a.ball(48, 68 + b, 12, 15, BELLY, 0xffe0a0, 0xc08a50)
  a.rect(26, 80, 12, 11, D); a.rect(48, 80, 12, 11, R); a.rect(26, 89, 15, 3, BELLY); a.rect(48, 89, 15, 3, BELLY)
  a.line(50, 48 + b, 62 + r, 28 + b, R, 13)
  a.ball(70 + r, 26 + b, 14, 10, R, L, D)
  a.poly([[76 + r, 20 + b], [94 + r, 25 + b], [92 + r, 31 + b], [74 + r, 33 + b]], L)
  a.poly([[74 + r, f === 2 ? 36 : 32], [90 + r, f === 2 ? 42 : 33 + b], [74 + r, f === 2 ? 42 : 36 + b]], D)
  if (f === 2) a.ball(84 + r, 36, 5, 3, 0xffd25a, 0xffffff, 0xff8a3a)
  a.poly([[60 + r, 20 + b], [48 + r, 6 + b], [66 + r, 16 + b]], BELLY); a.poly([[68 + r, 18 + b], [60 + r, 2 + b], [74 + r, 16 + b]], BELLY)
  eye(a, 74 + r, 21 + b, f === 3, 0xffe066)
  return a
}))

// Close-ups for the cut-ins, facing left
const face = (who, i) => {
  const a = new Art(64, 64)
  a.poly([[12, 64], [20, 47], [46, 45], [62, 56], [64, 64]], who.main); a.poly([[40, 46], [62, 56], [64, 64], [44, 64]], who.dark)
  if (who.cape) a.poly([[44, 44], [64, 50], [64, 64], [52, 64]], who.cape)
  a.line(20, 49, 44, 48, who.trim, 3)
  a.rect(29, 38, 11, 11, SKIN2)
  if (!who.robe || who.hood) a.poly([[22, 12], [36, 4], [54, 12], [58, 34], [50, 48], [42, 40], [40, 20]], who.hood ? who.main : who.hair)
  else a.poly([[26, 14], [52, 14], [60, 44], [52, 58], [42, 38]], who.hair)
  a.ball(31, 28, 13, 15, SKIN, 0xffdcbc, SKIN2)
  a.poly([[17, 27], [14, 33], [19, 34]], SKIN)
  // Fringe
  a.poly([[17, 20], [20, 9], [34, 6], [48, 12], [46, 30], [41, 20], [36, 25], [33, 16], [27, 23], [24, 15], [19, 25]], who.hair)
  // Eyes, brows, mouth
  for (const [x, w] of [[20, 5], [30, 7]]) {
    a.rect(x, 26, w, 6, 0xffffff); a.rect(x, 26, Math.ceil(w * 0.6), 6, [0x3f8fe0, 0xe0603a, 0x3fb07a][i]); a.rect(x + 1, 27, 2, 4, 0x1a1426)
    a.rect(x, 25, w, 1, 0x1a1426); a.line(x - 1, 23, x + w, 21, who.dark, 1)
  }
  a.rect(22, 38, 6, 1, 0x8a4a40)
  if (who.hat) { a.poly([[4, 18], [62, 16], [50, 8], [58, 0], [26, 0], [18, 9]], who.main); a.line(15, 14, 52, 12, who.trim, 3) }
  if (who.hood) { a.poly([[14, 20], [22, 5], [38, 0], [56, 8], [62, 40], [52, 52], [50, 26], [40, 10], [26, 10]], who.main); a.line(17, 18, 26, 9, who.trim, 2); a.line(26, 9, 40, 9, who.trim, 2); a.line(41, 10, 50, 26, who.trim, 2) }
  return a.outline()
}
sheet('faces.png', 64, [heroes.map(face)])

// Summons, facing left. Frames: calm, striking
sheet('stag.png', 96, [[0, 1].map((f) => {
  const a = new Art(96, 96), up = f ? 7 : 0
  const B = 0x9fd8f2, L = 0xe8fbff, D = 0x5a94c8, HORN = 0xffffff
  for (const [x, lift] of [[34, up * 2], [42, up], [70, 0], [78, 0]]) { a.line(x, 62 - up / 2, x - lift * 0.8, 78 - lift, D, 5); a.line(x - lift * 0.8, 78 - lift, x - lift * 0.3, 92 - lift, B, 3) }
  a.ball(56, 56 - up / 3, 27, 13, B, L, D); a.ball(38, 52 - up, 13, 14, L, 0xffffff, B)
  a.poly([[30, 50 - up], [24, 28 - up], [36, 26 - up], [48, 44 - up]], B)
  a.ball(24, 27 - up, 10, 6, B, L, D); a.poly([[17, 24 - up], [6, 30 - up], [10, 34 - up], [22, 33 - up]], L)
  a.poly([[32, 24 - up], [42, 20 - up], [36, 29 - up]], D)
  for (const s of [0, 9]) {
    a.line(26 + s, 21 - up, 32 + s * 1.6, 8, HORN, 2); a.line(32 + s * 1.6, 8, 28 + s * 2.4, 0, HORN, 2)
    a.line(29 + s, 14, 18 + s, 6, HORN, 2); a.line(31 + s * 1.4, 10, 44 + s * 1.4, 3, HORN, 2)
  }
  a.rect(20, 25 - up, 3, 2, 0x1a3a6a); a.poly([[80, 48], [94, 40], [88, 56]], L)
  return a.outline(0x24406e)
})])
sheet('whale.png', 96, [[0, 1].map((f) => {
  const a = new Art(96, 96), b = f ? -3 : 0
  const B = 0x4a4f9e, L = 0x7d86d8, D = 0x2c2c66, BELLY = 0xf6e7b8
  a.poly([[66, 52], [84, 36 + b * 3], [95, 24 + b * 3], [92, 42 + b * 2], [95, 60 + b * 2], [82, 52]], D)
  a.ball(42, 54, 38, 22, B, L, D)
  a.poly([[6, 60], [30, 64], [62, 62], [50, 74], [28, 76], [12, 70]], BELLY)
  for (let i = 0; i < 5; i++) a.line(16 + i * 8, 64, 20 + i * 8, 74, 0xc9a870)
  a.poly([[38, 66], [58, 66], [62, 88 + b * 3], [50, 82 + b * 2]], D)
  a.line(30, 34, 22, 14 + b, 0xc9a870, 2); a.ball(16, 16 + b, 7, 7, 0xffd86a, 0xffffff, 0xf0a030)
  a.rect(15, 52, 4, 4, 0xffffff); a.rect(15, 53, 2, 3, 0x1a1426)
  for (const [x, y] of [[44, 42], [54, 46], [60, 54], [36, 48], [50, 54]]) a.rect(x, y, 2, 2, 0xffe9a0)
  return a.outline()
})])
