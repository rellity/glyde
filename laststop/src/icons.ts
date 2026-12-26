// Every thing has a picture, drawn once onto one sheet.

import { alpha, Canvas, mix, type ColorInput, type Pen } from 'glyde'
import { curve } from './folk'
import { ALL_ITEMS, madeOf, type ItemId } from './items'

const SIDE = 128, ACROSS = 10, LINE = '#120d0a', RED = '#d6533a'
type Draw = (g: Ink) => void
/** Darker towards the ground. Glass stays as it is. */
const shade = (c: ColorInput): ColorInput => (typeof c === 'string' && c.length === 9 ? c : mix(c, '#2a1712', 0.34))
/** A pen that draws an outline around everything. Each picture is 64 wide, with 0, 0 in its middle. */
class Ink {
  constructor(readonly g: Pen) {}
  p(points: number[], fill: ColorInput, to?: ColorInput) {
    this.g.line(points, LINE, { width: 5.4, closed: true }); this.g.polygon(points, fill, { to: to ?? shade(fill) })
    // Light on the edges that look to the upper left, shade on the others.
    const n = points.length; let area = 0
    for (let i = 0; i < n; i += 2) area += points[i] * points[(i + 3) % n] - points[(i + 2) % n] * points[i + 1]
    for (let i = 0; i < n; i += 2) {
      const x = points[i], y = points[i + 1], dx = points[(i + 2) % n] - x, dy = points[(i + 3) % n] - y, l = Math.hypot(dx, dy); if (l < 5) continue
      const side = area > 0 ? 1 : -1, nx = dy / l * side, ny = -dx / l * side, light = -(nx * 0.6 + ny * 0.8), a = 2 / l, inX = -nx * 1.3, inY = -ny * 1.3
      if (Math.abs(light) > 0.25) this.g.line([x + dx * a + inX, y + dy * a + inY, x + dx * (1 - a) + inX, y + dy * (1 - a) + inY], light > 0 ? alpha('#fff6df', light * 0.55) : alpha('#140c0a', -light * 0.32), { width: 2.4 })
    }
  }
  r(x: number, y: number, w: number, h: number, fill: ColorInput, radius = 2, to?: ColorInput) {
    this.g.rect(x, y, w + 5.4, h + 5.4, LINE, { radius: radius + 2.7 }); this.g.rect(x, y, w, h, fill, { radius, to: to ?? shade(fill) })
    if (w < 7 || h < 5) return
    const in2 = Math.min(radius, w / 2, h / 2) * 0.7
    this.g.line([x - w / 2 + 1.3, y + h / 2 - 1.5 - in2, x - w / 2 + 1.3, y - h / 2 + 1.3 + in2, x - w / 2 + 1.3 + in2, y - h / 2 + 1.3, x + w / 2 - 1.5 - in2, y - h / 2 + 1.3], '#fff6df77', { width: 2.2 })
    if (h > 12) this.g.line([x - w / 2 + 2 + in2, y + h / 2 - 1.2, x + w / 2 - 1.2 - in2, y + h / 2 - 1.2, x + w / 2 - 1.2, y + h / 2 - 1.2 - in2, x + w / 2 - 1.2, y - h / 2 + 3 + in2], '#140c0a44', { width: 2.2 })
  }
  c(x: number, y: number, r: number, fill: ColorInput) {
    this.g.circle(x, y, r + 2.7, LINE); this.g.circle(x, y, r, fill, { to: shade(fill) })
    if (r < 5) return
    const arc: number[] = []; for (let i = 0; i <= 10; i++) { const a = Math.PI * (0.98 + i * 0.062); arc.push(x + Math.cos(a) * (r - 1.6), y + Math.sin(a) * (r - 1.6)) }
    this.g.line(arc, '#fff6df88', { width: Math.min(2.6, r * 0.24) }); this.g.circle(x - r * 0.36, y - r * 0.42, r * 0.13, '#ffffff77')
  }
  l(points: number[], fill: ColorInput, width = 4) { this.g.line(points, LINE, { width: width + 5.4 }); this.g.line(points, fill, { width }); if (width > 3) this.g.line(points.map((v) => v - width * 0.2), '#fff6df66', { width: width * 0.3 }) }
  /** Without an outline, for light and marks. */
  dot(x: number, y: number, r: number, fill: ColorInput) { this.g.circle(x, y, r, fill) }
  bar(x: number, y: number, w: number, h: number, fill: ColorInput) { this.g.rect(x, y, w, h, fill, { radius: Math.min(w, h) / 2.2 }) }
  thin(points: number[], fill: ColorInput, width = 2.5) { this.g.line(points, fill, { width }) }
  turn(rotation: number, draw: Draw, x = 0, y = 0) { this.g.at({ rotation, x, y }, (g) => draw(new Ink(g))) }
}
const bottle = (glass: ColorInput, inside: ColorInput, label?: ColorInput, cork: ColorInput = '#a9743f'): Draw => (i) => {
  i.r(0, -23, 8, 9, cork)
  i.p([-5, -18, 5, -18, 6, -9, 13, -2, 13, 25, -13, 25, -13, -2, -6, -9], glass)
  i.g.polygon([-11, 5, 11, 5, 11, 23, -11, 23], inside)
  if (label) i.g.rect(0, 13, 22, 11, label)
  i.bar(-8, 6, 3, 24, '#ffffff66')
}
const tin = (body: ColorInput, band: ColorInput): Draw => (i) => { i.r(0, 2, 30, 38, '#b9b6ab', 4, '#7d7a71'); i.g.rect(0, 3, 30, 22, body); i.g.rect(0, 3, 30, 6, band); i.r(0, -17, 32, 5, '#d8d5ca', 2) }
const rolled = (a: ColorInput, b: ColorInput): Draw => (i) => { i.p([-24, -6, 14, -14, 24, -6, 24, 14, -14, 22, -24, 14], a, b); i.c(-19, 5, 9, b); i.thin([-23, 5, -19, 0, -15, 5, -19, 8], LINE) }
const heap = (colors: ColorInput[]): Draw => (i) => { [[-14, 12], [12, 13], [0, 8], [-7, -1], [9, -1], [1, -10]].forEach(([x, y], k) => i.c(x, y, 9, colors[k % colors.length])) }
const pills = (a: ColorInput, b: ColorInput): Draw => (i) => { i.r(0, 4, 32, 34, b, 5); i.r(0, -17, 26, 8, '#efe8d6', 3); i.g.rect(0, 6, 32, 16, '#f4eedd'); i.bar(0, 6, 14, 4.5, a); i.bar(0, 6, 4.5, 14, a) }
const bowl = (inside: ColorInput, bits: ColorInput): Draw => (i) => { i.p([-26, -2, 26, -2, 18, 20, -18, 20], '#8d5f43', '#5e3c2a'); i.r(0, -3, 54, 9, inside, 4); for (const x of [-15, -3, 10, 18]) i.dot(x, -4, 3.4, bits); i.thin([-8, -14, -4, -20, -8, -26], '#ffffff66'); i.thin([6, -14, 10, -20, 6, -26], '#ffffff66') }

const PICTURES: Partial<Record<ItemId, Draw>> = {
  scrap: (i) => { i.p([-27, 13, -10, -20, 5, -12, 2, -3, -3, 20], '#9aa1a7', '#565c62'); i.p([-3, 19, 0, 2, 9, -23, 25, -13, 18, 0, 21, 16], '#b5683e', '#6a3a25'); for (const [x, y] of [[13, -12], [-12, 5], [10, 9]]) { i.dot(x, y, 3, LINE); i.dot(x - 0.6, y - 0.6, 1.3, '#d8d2c4') } i.dot(4, 12, 2.4, '#6a3a2599'); i.dot(16, 3, 3, '#6a3a2599'); i.thin([-18, 10, -9, -6], '#ffffff44', 2); i.g.rect(-4, -1, 5, 3, '#a8623c99') },
  wire: (i) => { for (const r of [20, 14, 8]) { i.g.circle(0, 0, r + 2.5, LINE); i.g.circle(0, 0, r, '#d98443'); i.g.circle(0, 0, r - 3.4, LINE) } i.l([14, 14, 24, 22], '#d98443', 3.4) },
  circuit: (i) => { i.r(0, 0, 46, 36, '#3f8a55', 3, '#2a6340'); i.g.rect(-6, -2, 16, 14, '#1b1f1c'); for (const y of [-7, -2, 3]) { i.thin([-14, y, -20, y], '#e8c55a', 2); i.thin([2, y, 14, y], '#e8c55a', 2) } i.dot(16, -10, 3, '#e8c55a'); i.dot(16, 10, 3, RED); i.dot(-17, 12, 2.4, '#e8c55a') },
  cell: (i) => { i.r(0, -22, 10, 6, '#cfcabd'); i.r(0, 3, 24, 42, '#2f3436', 4); i.g.rect(0, -10, 24, 14, '#e0a13a'); i.thin([-4, 8, 4, 8], '#fff', 3); i.thin([0, 4, 0, 12], '#fff', 3) },
  bulb: (i) => { i.g.circle(0, -7, 24, '#ffd97033'); i.c(0, -7, 16, '#fff0b5'); i.r(0, 14, 14, 12, '#9aa0a3', 2); i.thin([-7, 12, 7, 12], LINE, 2); i.thin([-7, 17, 7, 17], LINE, 2); i.thin([-5, 4, -4, -6, 0, -2, 4, -6, 5, 4], '#d9772a', 2.4) },
  cloth: rolled('#8f9fb0', '#66768a'),
  leather: (i) => { i.p(curve([-21, -19, -12, -15, 0, -19, 12, -15, 22, -20, 18, -7, 20, 6, 24, 18, 11, 15, 0, 20, -11, 15, -23, 19, -18, 5, -20, -7]), '#a5683d', '#6b3f24'); i.thin(curve([-13, -8, 0, -10, 12, -8], false), '#d39a68', 2); i.thin(curve([-11, 7, 0, 10, 12, 6], false), '#7d4c2c', 2); i.dot(-5, 0, 2, '#7d4c2c'); i.dot(6, -1, 1.6, '#7d4c2c') },
  thread: (i) => { i.r(0, -19, 30, 7, '#a9743f'); i.r(0, 19, 30, 7, '#a9743f'); i.r(0, 0, 22, 30, '#d9d0b8'); for (const y of [-10, -4, 2, 8]) i.thin([-11, y + 2, 11, y - 2], '#9d9278', 2); i.thin([11, 8, 22, 14, 18, 26], '#d9d0b8') },
  rubber: (i) => { i.c(0, 0, 24, '#34363a'); i.c(0, 0, 11, '#8c7a63'); for (let a = 0; a < 10; a++) i.thin([Math.cos(a * 0.63) * 17, Math.sin(a * 0.63) * 17, Math.cos(a * 0.63) * 23, Math.sin(a * 0.63) * 23], '#5a5d63', 3) },
  bottle: bottle('#9fc0ae99', '#9fc0ae33'),
  charcoal: heap(['#33302e', '#45413e', '#2a2725']),
  salts: (i) => { i.p([-8, -24, 8, -24, 8, -8, 22, 20, 18, 25, -18, 25, -22, 20, -8, -8], '#cfe0dc88'); i.g.polygon([-13, 6, 13, 6, 20, 21, 17, 23, -17, 23, -20, 21], '#d9c14a'); i.dot(-3, 14, 3, '#fff3a8'); i.dot(7, 17, 2, '#fff3a8'); i.r(0, -24, 20, 4, '#e6f2ef') },
  spirit: bottle('#b9d6e888', '#dcefff88', '#d6533a'),
  herbs: (i) => { i.l(curve([2, 27, -3, 8, 0, -12], false), '#5a8a3e', 3); for (const [x, y, r, s] of [[-12, 9, -0.95, 1], [12, 3, 0.95, 1], [-11, -7, -0.75, 0.9], [10, -12, 0.75, 0.85], [0, -20, 0, 0.95]]) i.g.at({ x, y, rotation: r, scale: s }, (g) => { const j = new Ink(g); j.p(curve([0, 9, -7, 1, 0, -13, 7, 1]), '#8fc05f', '#4f8238'); j.thin([0, 6, 0, -8], '#d6f0a8', 1.6) }); i.r(2, 21, 13, 5, '#c9a26a', 2) },
  mold: (i) => { i.r(0, 6, 48, 26, '#cfe0dc', 10); i.g.rect(0, 8, 42, 18, '#e6d9ae', { radius: 8 }); for (const [x, y, r] of [[-12, 8, 7], [4, 5, 8], [14, 11, 5]]) { i.dot(x, y, r, '#5f93b8'); i.dot(x - 1, y - 1, r * 0.55, '#a5cfe0') } },
  dirty: bottle('#a5a08088', '#8a7a45', undefined, '#8a8f94'),
  water: bottle('#a8d6ea88', '#5fb4dc', undefined, '#e9eef0'),
  mushrooms: (i) => { const cap = (x: number, y: number, s: number, r: number) => i.g.at({ x, y, scale: s, rotation: r }, (g) => { const j = new Ink(g); j.p(curve([-4, 0, 4, 0, 6, 18, 0, 21, -6, 18]), '#efe5cf', '#b8a98c'); j.p(curve([-20, 1, -15, -12, 0, -19, 15, -12, 20, 1, 9, 5, -9, 5]), '#b5664a', '#7a3d2c'); g.polygon(curve([-14, 3, 0, 0, 14, 3, 8, 5, -8, 5]), '#e6d3b4'); for (const [a, b, c] of [[-8, -7, 3], [3, -12, 2.6], [10, -5, 2.2], [0, -4, 1.7]]) j.dot(a, b, c, '#f6e6cc') }); cap(13, -4, 0.8, 0.22); cap(-9, 5, 1.02, -0.12) },
  meat: (i) => { i.p(curve([-23, 6, -17, -14, 4, -20, 22, -9, 21, 9, 4, 20, -15, 20]), '#c4524a', '#8a2f2b'); i.g.line(curve([-20, 6, -15, -12, 4, -17, 19, -8]  , false), '#f4dcc0', { width: 4 }); i.g.circle(4, 0, 8.4, '#f0e2c8'); i.g.circle(4, 0, 5, '#c98a78'); i.g.circle(3, -1, 2.4, '#f7dcc8'); i.thin(curve([-14, 8, -8, 13, 0, 13], false), '#eab0a0'); i.thin(curve([-13, 0, -9, 3], false), '#eab0a0') },
  can: tin('#a8432f', '#e8d9b5'), stew: bowl('#a8743a', '#e6d2a4'),
  jerky: (i) => { for (const [x, r] of [[-13, -0.15], [1, 0.05], [14, 0.2]]) i.turn(r, (j) => { j.p([-6, -22, 5, -24, 7, 0, 4, 23, -6, 22, -4, 0], '#8a4a2c', '#5a2d1b'); j.thin([-1, -14, 0, 14], '#b5704a', 2) }, x) },
  tea: (i) => { i.p([-20, -8, 16, -8, 12, 20, -16, 20], '#d9d2c0', '#a69f8d'); i.l([16, -2, 25, 0, 23, 10, 14, 12], '#d9d2c0', 3); i.r(-2, -9, 38, 6, '#8a9a3f', 3); i.thin([-8, -16, -4, -22, -8, -28], '#ffffff66'); i.thin([4, -16, 8, -22, 4, -28], '#ffffff66') },
  fat: (i) => { i.p([-24, 2, 8, -14, 24, -6, 24, 10, -8, 24, -24, 16], '#f0e2b4', '#d6c07c'); i.thin([-24, 2, -8, 10, 24, -6], '#fff7dc', 2.6); i.thin([-8, 10, -8, 23], '#fff7dc', 2.6) },
  cola: (i) => { i.r(0, -25, 9, 5, '#d8d5ca'); i.p([-4, -22, 4, -22, 5, -12, 10, -4, 8, 6, 11, 26, -11, 26, -8, 6, -10, -4, -5, -12], '#4a2216', '#2e130c'); i.g.rect(0, 4, 17, 9, '#d6533a'); i.bar(-5, 14, 2.6, 16, '#ffffff55') },
  bandage: (i) => { i.c(-4, 2, 20, '#efe6d2'); i.g.circle(-4, 2, 13, '#cbbfa4'); i.g.circle(-4, 2, 10, '#efe6d2'); i.dot(-4, 2, 3.5, LINE); i.p([4, 20, 26, 16, 26, 25, 0, 25], '#efe6d2'); i.g.rect(-4, 2, 0.1, 0.1, '#fff') },
  painkiller: pills('#3f7fb0', '#6d9cc0'), antibiotic: pills('#d6533a', '#d98a4a'), radtabs: pills('#6a9a1f', '#a8c94a'),
  stim: (i) => i.turn(0.75, (j) => { j.r(0, -26, 16, 4, '#cfcabd'); j.r(0, -18, 4, 14, '#cfcabd'); j.r(0, 0, 14, 26, '#e6f2efaa', 3); j.g.rect(0, 4, 12, 16, '#e0713a'); j.l([0, 14, 0, 28], '#cfd6da', 2) }),
  torch: (i) => i.turn(0.7, (j) => { j.g.polygon([-10, -22, 10, -22, 20, -40, -20, -40], '#ffe9a044'); j.p([-11, -22, 11, -22, 8, -8, -8, -8], '#d6b04a'); j.r(0, 8, 14, 32, '#4a5a66', 3, '#2f3b45'); j.r(0, -22, 22, 4, '#fff3c4'); j.dot(0, 2, 3, RED) }),
  pack: (i) => { i.r(0, 4, 46, 34, '#3a4148', 4); for (const x of [-14, 0, 14]) { i.r(x, 4, 9, 26, '#e0a13a', 3); i.r(x, -13, 5, 4, '#cfcabd', 1) } i.g.rect(0, 5, 46, 7, '#20262b') },
  alarm: (i) => { i.p([-24, -10, -6, -10, 12, -24, 12, 18, -6, 6, -24, 6], '#d6533a', '#97331f'); i.thin([18, -10, 24, -3, 18, 5], '#ffd65a', 3.4); i.thin([22, -17, 30, -3, 22, 12], '#ffd65a', 3.4) },
  radio: (i) => { i.l([10, -12, 20, -30], '#cfcabd', 2.4); i.r(0, 6, 50, 34, '#8a5a35', 4, '#5e3c24'); i.c(-12, 6, 10, '#d9c39a'); for (const x of [-17, -12, -7]) i.thin([x, 0, x, 12], '#6b4a2f', 2); i.g.rect(12, 0, 18, 8, '#ffe2a0'); i.thin([14, -4, 14, 4], RED, 2); i.dot(7, 14, 3.4, '#d9c39a'); i.dot(18, 14, 3.4, '#d9c39a') },
  geiger: (i) => { i.r(-4, 6, 40, 34, '#d9b03a', 3, '#a9832a'); i.g.rect(-4, 0, 28, 14, '#f4eedd'); i.thin([-4, 7, 5, -4], RED, 2.4); i.dot(-14, 16, 3, LINE); i.dot(2, 16, 3, LINE); i.l([16, 4, 24, -4, 24, -14], '#2b2b2b', 3); i.r(24, -20, 8, 14, '#cfcabd', 2) },
  knife: (i) => i.turn(0.75, (j) => { j.p([-5, 6, -5, -22, 1, -32, 6, -20, 6, 6], '#d6dadd', '#8e959a'); j.r(0, 7, 18, 5, '#5a4636'); j.r(0, 19, 10, 20, '#7a4a2c', 3) }),
  pot: (i) => { i.p([-22, -8, 22, -8, 19, 20, -19, 20], '#7b8389', '#4b5257'); i.r(0, -10, 50, 6, '#9aa2a8', 3); i.r(0, -17, 12, 6, '#3a3f43', 3); i.l([-24, -2, -29, 4], '#7b8389'); i.l([24, -2, 29, 4], '#7b8389') },
  crowbar: (i) => i.turn(0.7, (j) => { j.l([-10, -22, -4, -28, 3, -24, 3, 26], '#c4452e', 6); j.l([3, 26, 10, 30], '#c4452e', 5); j.thin([1, -18, 1, 20], '#f08a6a', 1.8) }),
  crossbow: (i) => i.turn(0.75, (j) => { j.r(0, 6, 8, 48, '#7a4a2c', 2); j.l([-26, -4, -14, -16, 0, -19, 14, -16, 26, -4], '#8e959a', 4.5); j.thin([-26, -4, 0, 4, 26, -4], '#e6dcc4', 2); j.l([0, 4, 0, -28], '#d6dadd', 2.4) }),
  vest: (i) => { i.p([-20, -22, -9, -22, -6, -12, 6, -12, 9, -22, 20, -22, 24, 0, 20, 25, -20, 25, -24, 0], '#6b7480', '#454c56'); i.g.polygon([0, -8, 14, 6, 0, 20, -14, 6], '#e0b83a'); i.thin([0, 1, 0, 8], LINE, 4); i.dot(0, 13, 2.2, LINE) },
  picks: (i) => { i.c(0, -16, 9, '#b9b6ab'); i.g.circle(0, -16, 5, LINE); for (const [r, end] of [[-0.45, 4], [0, -4], [0.45, 4]]) i.turn(r, (j) => { j.l([0, -8, 0, 26, end, 28], '#cfd6da', 3) }) },
  bag: (i) => { i.l(curve([-9, -20, -8, -29, 8, -29, 9, -20], false), '#5a4636', 4); i.p(curve([-14, -21, 14, -21, 21, -10, 23, 20, 12, 25, -12, 25, -23, 20, -21, -10]), '#7d8a4a', '#4a542a'); i.r(0, 13, 26, 17, '#97a45c', 5); i.p(curve([-19, -14, 0, -20, 19, -14, 18, -1, 0, 4, -18, -1]), '#8f9c56', '#5c6733'); for (const x of [-9, 9]) { i.g.rect(x, -1, 4, 13, '#4a3626'); i.r(x, 4, 6, 4, '#e8c55a', 1) } i.thin([-11, 7, 11, 7], '#5c6733', 1.8) },
  boots: (i) => { const b = (x: number) => { i.p(curve([x - 8, -23, x + 6, -23, x + 7, -2, x + 18, 8, x + 20, 18, x - 8, 18, x - 9, 0]), '#8a5532', '#4e2e1b'); i.r(x + 6, 20, 28, 5, '#26201c', 2); i.r(x - 1, -23, 15, 4, '#b07a4a', 2); for (const y of [-13, -7, -1]) i.thin([x, y, x + 7, y + 1], '#ecd9b0', 2) }; b(4); b(-14) },
  coat: (i) => { i.p(curve([-10, -25, 10, -25, 24, -14, 30, 10, 26, 19, 19, 17, 17, 27, -17, 27, -19, 17, -26, 19, -30, 10, -24, -14]), '#6d7f5a', '#414f35'); i.p(curve([-12, -26, 0, -20, 12, -26, 14, -14, 0, -5, -14, -14]), '#efe2bd', '#bda878'); i.thin([0, -5, 0, 26], LINE, 2.4); for (const y of [2, 11, 20]) i.dot(4.4, y, 2.2, '#e8c55a'); for (const x of [-12, 12]) i.g.rect(x, 12, 9, 2.6, '#33402a'); i.thin(curve([-20, -8, -23, 6, -20, 15], false), '#33402a', 1.8) },
  mask: (i) => { i.l([-24, -12, -29, -18], '#5a4636', 4); i.l([24, -12, 29, -18], '#5a4636', 4); i.p(curve([-17, -24, 0, -27, 17, -24, 25, -8, 20, 10, 9, 18, -9, 18, -20, 10, -25, -8]), '#4c5a56', '#252e2c'); for (const x of [-11, 11]) { i.c(x, -7, 9, '#8a9296'); i.g.circle(x, -7, 6.6, '#7fc4b4', { to: '#2f6a62' }); i.thin([x - 4, -6, x + 1, -11], '#eafff7', 2.2) } i.c(0, 17, 10, '#aab0b4'); for (const x of [-4, 0, 4]) i.thin([x, 12, x, 22], '#3a4145', 2) },
  suit: (i) => { i.p([-13, -10, 13, -10, 26, 6, 20, 14, 14, 8, 14, 28, -14, 28, -14, 8, -20, 14, -26, 6], '#e0b83a', '#b38a22'); i.c(0, -16, 12, '#e0b83a'); i.g.rect(0, -16, 16, 10, '#2f3f42', { radius: 3 }); i.thin([-5, -19, 0, -19], '#c6f0e4', 2); i.dot(0, 6, 5, LINE); i.dot(0, 6, 2, '#e0b83a') },
  filter: (i) => { i.r(0, 2, 38, 28, '#5f6a4a', 6, '#3f4731'); i.r(0, -16, 22, 8, '#8e959a', 2); for (const x of [-12, -4, 4, 12]) i.thin([x, -6, x, 11], '#a9b58a', 3) },
  flare: (i) => i.turn(0.6, (j) => { j.g.circle(0, -26, 14, '#ff7a4a55'); j.dot(0, -24, 6, '#ffe2a0'); j.r(0, 4, 13, 44, '#d6533a', 3); j.g.rect(0, 4, 13, 8, '#f4eedd'); j.r(0, -19, 13, 5, '#26201c') }),
  soap: (i) => { i.r(0, 8, 46, 24, '#e6c9c0', 9, '#c99a92'); i.bar(0, 6, 24, 8, '#f7e6e0'); for (const [x, y, r] of [[-12, -13, 7], [3, -19, 5], [13, -10, 4]]) { i.g.circle(x, y, r, '#ffffff66'); i.dot(x - r / 3, y - r / 3, r / 3, '#fff') } },
  shine: (i) => { i.c(12, -10, 6, '#c9a27a'); i.g.circle(12, -10, 3, LINE); i.r(0, -22, 8, 7, '#a9743f'); i.p([-6, -18, 6, -18, 8, -8, 19, 2, 19, 22, -19, 22, -19, 2, -8, -8], '#c9a27a', '#8d6a49'); for (const x of [-8, 0, 8]) i.turn(0, (j) => { j.thin([-2.6, -4, 2.6, 4], LINE, 2.4); j.thin([2.6, -4, -2.6, 4], LINE, 2.4) }, x, 10) },
  oil: (i) => { i.p([-18, -10, 8, -10, 20, -22, 26, -18, 18, -2, 18, 24, -18, 24], '#5f7f96', '#3c5568'); i.l([-14, -12, -10, -22, 4, -22, 6, -12], '#5f7f96', 3.4); i.g.polygon([0, -2, 7, 9, 0, 16, -7, 9], '#e0a13a') },
  smokes: (i) => { i.r(8, -14, 6, 24, '#f4eedd'); i.r(-1, -11, 6, 24, '#f4eedd'); i.g.rect(8, -22, 6, 7, '#e0a13a'); i.r(0, 8, 34, 34, '#c4452e', 3); i.g.rect(0, 6, 34, 10, '#f4eedd'); i.dot(0, 6, 3.4, '#c4452e') },
  book: (i) => i.turn(-0.15, (j) => { j.r(0, 0, 36, 46, '#3f6a7a', 3, '#2a4a57'); j.g.rect(16, 0, 4, 42, '#efe6d0'); j.g.rect(-14, 0, 3, 46, '#2a4a57'); j.bar(0, -10, 18, 4, '#d9b65a'); j.bar(0, -3, 12, 3, '#d9b65a') }),
  cards: (i) => { i.turn(-0.3, (j) => j.r(0, 0, 26, 38, '#8a3029', 3), -8, 0); i.turn(0.2, (j) => { j.r(0, 0, 26, 38, '#f4eedd', 3); j.g.polygon([0, -9, 7, 0, 0, 9, -7, 0], '#c4452e') }, 8, 1) },
  record: (i) => { i.c(0, 0, 25, '#1f1b1d'); for (const r of [20, 16, 12]) { i.g.circle(0, 0, r, '#3a3438'); i.g.circle(0, 0, r - 1.6, '#1f1b1d') } i.dot(0, 0, 8.5, '#d6533a'); i.dot(0, 0, 2.2, '#f4eedd') },
  toy: (i) => { i.r(-6, -2, 28, 20, '#c4452e', 2); i.r(-14, -14, 14, 16, '#3f7fb0', 2); i.g.rect(-14, -15, 7, 7, '#ffe2a0'); i.r(4, -16, 7, 12, '#2b2b2b'); i.r(-2, 10, 44, 6, '#2b2b2b', 2); for (const x of [-16, 0, 14]) i.c(x, 17, 6, '#e0b83a') },
  ring: (i) => { i.g.circle(0, 7, 20.5, LINE); i.g.circle(0, 7, 18, '#ffd865', { to: '#a8761c' }); i.g.circle(0, 7, 12.6, LINE); i.g.circle(0, 7, 10, '#1b1512'); const arc: number[] = []; for (let a = 0; a < 9; a++) arc.push(Math.cos(2.6 + a * 0.16) * 15.4, 7 + Math.sin(2.6 + a * 0.16) * 15.4); i.thin(arc, '#fff6d0', 2.4); i.p([-8, -21, 8, -21, 13, -13, 0, -1, -13, -13], '#c9f7f5', '#58a8b0'); i.g.polygon([-8, -21, -4, -13, -13, -13], '#ffffffaa'); i.g.polygon([-4, -13, 4, -13, 0, -2], '#e9ffff'); i.g.polygon([4, -13, 8, -21, 13, -13], '#8fd6d8') },
  oldradio: (i) => { i.r(0, 4, 50, 36, '#6b5a4c', 6, '#443830'); i.c(-11, 4, 11, '#2b2420'); i.thin([-18, -2, -10, 6, -14, 12], '#6b5a4c', 2); i.g.rect(13, -3, 16, 8, '#2b2420'); i.dot(9, 13, 3, '#2b2420'); i.dot(18, 13, 3, '#8a7a66'); i.thin([16, -14, 22, -26, 28, -20], '#8a7a66', 3) },
  toaster: (i) => { i.r(0, 5, 48, 32, '#aab0b4', 9, '#6b7277'); i.g.rect(-7, -12, 12, 4, LINE); i.g.rect(9, -12, 12, 4, LINE); i.l([24, 0, 29, 0], '#2b2b2b', 5); i.g.polygon([-18, 12, -8, 4, -4, 14, -14, 20], '#a8623c99') },
  clock: (i) => { i.c(0, 0, 24, '#c9bfa8'); i.g.circle(0, 0, 19, '#f4eedd'); for (let a = 0; a < 12; a++) i.dot(Math.cos(a * 0.5236) * 16, Math.sin(a * 0.5236) * 16, 1.5, LINE); i.thin([0, 0, -10, 3], LINE, 3.4); i.thin([0, 0, 15, 0], LINE, 2.4); i.thin([-8, -18, -2, -6, -10, 4], '#8a7a66', 1.6) },
  accu: (i) => { i.r(-13, -15, 10, 8, '#8e959a'); i.r(13, -15, 10, 8, '#c4452e'); i.r(0, 5, 50, 32, '#2f3a44', 3, '#1c242b'); i.thin([-18, 4, -8, 4], '#fff', 3); i.thin([8, 4, 18, 4], '#fff', 3); i.thin([13, -1, 13, 9], '#fff', 3); i.g.polygon([-24, 14, -14, 18, -20, 21, -24, 21], '#8fae4a') },
  case: (i) => { i.l([-8, -14, -8, -22, 8, -22, 8, -14], '#5a4636', 4); i.r(0, 4, 50, 34, '#a8743a', 4, '#74502a'); i.g.rect(-15, 4, 5, 34, '#5a3c20'); i.g.rect(15, 4, 5, 34, '#5a3c20'); i.dot(-15, -2, 2.4, '#e8c55a'); i.dot(15, -2, 2.4, '#e8c55a'); i.g.rect(1, 8, 13, 9, '#6fb0a3', { rotation: 0.2 }) },
  machine: (i) => { i.r(0, 20, 54, 8, '#7a4a2c', 2); i.p([-22, 14, -22, -16, 22, -20, 26, -12, 26, 14, 14, 14, 14, -4, -12, -4, -12, 14], '#3a4148', '#23282d'); i.c(24, -6, 8, '#8e959a'); i.thin([-17, -2, -17, 18], '#cfd6da', 2); i.thin([-4, -11, 10, -13], '#e8c55a', 2.4) },
  controller: (i) => { i.r(0, 0, 50, 46, '#cfd2c4', 4, '#8f9386'); i.g.rect(-8, -9, 26, 18, '#16302a', { radius: 2 }); i.thin([-19, -9, -13, -9, -10, -15, -6, -3, -3, -9, 3, -9], '#7dff9a', 2); for (const y of [-14, -5, 4]) i.dot(17, y, 3.4, y < -10 ? '#d6533a' : y < 0 ? '#f2a93b' : '#86b362'); for (const x of [-16, -8, 0, 8, 16]) i.g.rect(x, 16, 5, 8, '#d98443') },
  ceramic: (i) => { i.r(0, 2, 34, 44, '#efe9da', 8, '#c3b89e'); i.r(0, -20, 38, 7, '#8e959a', 3); i.r(0, 23, 38, 7, '#8e959a', 3); for (const x of [-10, -3, 4, 11]) for (const y of [-9, -1, 7, 14]) i.dot(x + (y % 2 ? 2 : 0), y, 1.7, '#8a7f68'); i.dot(-2, 3, 0.1, '#fff') },
  rotor: (i) => { for (let a = 0; a < 6; a++) i.turn(a * 1.047, (j) => j.p([-4, -8, -8, -26, 4, -28, 6, -8], '#c98f4a', '#8a5a2a')); i.c(0, 0, 10, '#e0b070'); i.dot(0, 0, 4, LINE) },
  pistol: (i) => i.turn(-0.12, (j) => { j.p([-4, 0, 10, 0, 16, 25, 4, 25], '#5a3c28', '#3a2518'); j.r(-2, -7, 48, 14, '#4b5257', 2, '#2c3135'); j.l([-6, 2, -4, 11, 4, 11], '#4b5257', 2.6); j.thin([-24, -11, 18, -11], '#8e959a', 2) }),
  dust: (i) => { i.g.circle(0, 4, 30, '#c6ff5a22'); i.p([-15, -14, 15, -14, 20, 20, -20, 20], '#e6f2ef66'); i.g.polygon([-17, 4, 17, 0, 19, 18, -19, 18], '#b8ee4a'); for (const [x, y] of [[-8, 9], [3, 6], [10, 13], [-2, 15]]) i.dot(x, y, 1.8, '#f6ffd0'); i.r(0, -16, 32, 5, '#c4452e') },
  stamps: (i) => { i.turn(-0.2, (j) => j.r(0, 0, 30, 36, '#c9b88a', 1), -7, 2); i.turn(0.12, (j) => { j.r(0, 0, 32, 38, '#eadcbc', 1); j.c(0, -5, 9, '#8a3029'); j.dot(0, -5, 4, '#eadcbc'); j.bar(0, 11, 20, 3, '#8a3029') }, 6, 0) },
}

/** In lines, so for any size. Food that was fried or dried is drawn with crumbs or in a bag. */
export function draw(g: Pen, id: ItemId): void {
  const from = madeOf(id), i = new Ink(g)
  if (!from) return PICTURES[id]!(i)
  if (from.way === 'fried') {
    i.p([-26, 6, 26, 6, 18, 27, -18, 27], '#d6533a', '#9a3524')
    g.at({ y: -5, scale: 0.8 }, (g) => PICTURES[from.food]!(new Ink(g)))
    for (const [x, y, r] of [[-17, 4, 4.5], [-6, 7, 5], [7, 6, 4.5], [18, 4, 4.5], [-12, -8, 2.6], [10, -10, 2.6], [1, -16, 2.2]]) i.dot(x, y, r, y > 0 ? '#e0a547' : '#ffd070')
    g.polygon([-23.6, 9, 23.6, 9, 18, 27, -18, 27], '#d6533a', { to: '#9a3524' })
    for (const x of [-12, 0, 12]) i.thin([x, 11, x * 0.8, 25], '#f4eedd99', 3)
  } else {
    i.p([-21, -26, 21, -26, 19, -19, 23, 26, -23, 26, -19, -19], '#c3c8cb', '#868d92')
    g.rect(0, 4, 33, 33, '#eadcbc', { radius: 3 })
    g.at({ y: 4, scale: 0.52 }, (g) => PICTURES[from.food]!(new Ink(g)))
    i.thin([-18, -20, 18, -20], '#f2f5f6', 2)
  }
}
export const frameOf = (id: ItemId): number => ALL_ITEMS.indexOf(id)
function all(g: Pen): void {
  ALL_ITEMS.forEach((id, n) => g.at({ x: (n % ACROSS + 0.5) * SIDE, y: (Math.floor(n / ACROSS) + 0.5) * SIDE, scale: SIDE / 68 }, (g) => draw(g, id)))
}
export const icons = new Canvas(ACROSS * SIDE, Math.ceil(ALL_ITEMS.length / ACROSS) * SIDE, { frameWidth: SIDE, frameHeight: SIDE, restore: all })
icons.draw(all)
/** In a scene. */
export const icon = (g: Pen, id: ItemId, x: number, y: number, size: number, rotation = 0): void => g.image(icons, x, y, { frame: frameOf(id), width: size, height: size, rotation })
