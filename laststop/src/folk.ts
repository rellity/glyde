// Everybody who comes to the counter, drawn in curves. The lamp hangs at the upper left, so light and shade are always on the same side.

import { alpha, Canvas, mix, type ColorInput, type Pen } from 'glyde'
import { AMBER, INK, PAPER, RED } from './look'
import { kindOf, type KindId } from './people'

type Hex = `#${string}`
export const tone = (c: ColorInput, by: number): ColorInput => (by < 0 ? mix(c, '#1a1210', -by) : mix(c, '#ffe6b8', by))
/** A round outline through these points: x, y, x, y... */
export function curve(p: readonly number[], closed = true): number[] {
  const n = p.length / 2, out: number[] = [], at = (i: number, k: number) => p[(closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))) * 2 + k]
  for (let i = 0; i < (closed ? n : n - 1); i++) for (let s = 0; s < 5; s++) {
    const t = s / 5
    for (const k of [0, 1]) { const a = at(i - 1, k), b = at(i, k), c = at(i + 1, k), d = at(i + 2, k); out.push(b + (c - a) * t / 2 + (2 * a - 5 * b + 4 * c - d) * t * t / 2 + (3 * b - a - 3 * c + d) * t * t * t / 2) }
  }
  if (!closed) out.push(p[p.length - 2], p[p.length - 1])
  return out
}
/** The left half, and the same on the right. Goes from the top to the bottom. */
export const both = (half: readonly number[]): number[] => { const out = [...half]; for (let i = half.length - 2; i >= 0; i -= 2) if (half[i]) out.push(-half[i], half[i + 1]); return out }
export const form = (g: Pen, p: readonly number[], fill: ColorInput, to: ColorInput = tone(fill, -0.32), line = 5): void => { const c = curve(p); if (line) g.line(c, INK, { width: line, closed: true }); g.polygon(c, fill, { to }) }
const soft = (g: Pen, p: readonly number[], fill: ColorInput): void => g.polygon(curve(p), fill)
export const stroke = (g: Pen, p: readonly number[], fill: ColorInput, width = 3): void => g.line(curve(p, false), fill, { width })
export const rope = (g: Pen, p: readonly number[], fill: ColorInput, width: number): void => { const c = curve(p, false); g.line(c, INK, { width: width + 5 }); g.line(c, fill, { width }) }
export const oval = (g: Pen, x: number, y: number, rx: number, ry: number, fill: ColorInput, line = 0): void => { const p: number[] = []; for (let i = 0; i < 18; i++) p.push(x + Math.cos(i * 0.349) * rx, y + Math.sin(i * 0.349) * ry); if (line) g.line(p, INK, { width: line, closed: true }); g.polygon(p, fill) }
const box = (g: Pen, x: number, y: number, w: number, h: number, fill: ColorInput, radius = 3, rotation = 0): void => { g.rect(x, y, w + 4.5, h + 4.5, INK, { radius: radius + 2, rotation }); g.rect(x, y, w, h, fill, { radius, rotation, to: tone(fill, -0.25) }) }
const stitches = (g: Pen, x: number, y: number, w: number, h: number, fill: ColorInput): void => { for (let i = 0; i < 4; i++) { const t = (i + 0.5) / 4 - 0.5; for (const s of [-1, 1]) { g.line([x + t * w, y + s * h / 2 - 1.8, x + t * w, y + s * h / 2 + 1.8], fill, { width: 1.5 }); g.line([x + s * w / 2 - 1.8, y + t * h, x + s * w / 2 + 1.8, y + t * h], fill, { width: 1.5 }) } } }

const SKIN: Hex[] = ['#e3b08a', '#c98f68', '#9a6545', '#a9c07a', '#6e4630', '#f0c9a8']
const HAIR: Hex[] = ['#33251e', '#74472a', '#b07c35', '#9a9288', '#8a3a24', '#24222a']
const EYES: Hex[] = ['#5a3c22', '#3f6470', '#5a7a3a', '#6b5a4c']

interface Body { kind: KindId; pick: (n: number, k: number) => number; skin: ColorInput; hair: ColorInput; coat: Hex; time: number; seed: number; mood: number; ill: boolean; /** Half of the head. */ w: number }

// Only faces move. The rest is drawn once for each of the last few who were there, which costs a tenth of drawing it in every frame.
const FRAME = 640, FINE = 2.4, GROUND = 600
interface Picture { key: string; canvas: Canvas; used: number }
const pictures: Picture[] = []
let turn = 0
function cast(key: string, layers: readonly ((g: Pen) => void)[]): (g: Pen, layer: number) => void {
  let own = pictures.find((p) => p.key === key)
  if (!own) {
    const all = (g: Pen) => layers.forEach((draw, i) => g.at({ x: FRAME * (i + 0.5), y: GROUND, scale: FINE }, draw))
    // Never one that is on screen now, however many there are.
    pictures.sort((a, b) => a.used - b.used)
    if (pictures.length > 4 && pictures[0].used < turn - 30) pictures.shift()!.canvas.free()
    own = { key, used: 0, canvas: new Canvas(FRAME * 4, FRAME, { frameWidth: FRAME, frameHeight: FRAME, restore: all }) }
    own.canvas.draw(all)
    pictures.push(own)
  }
  own.used = ++turn
  const { canvas } = own
  return (g, frame) => g.image(canvas, 0, (FRAME / 2 - GROUND) / FINE, { frame, width: FRAME / FINE, height: FRAME / FINE })
}

/** From the waist up, in about 200 by 260, standing on 0, 0. `mood` goes from -1, angry, to 1. */
export function person(g: Pen, kind: KindId, seed: number, time: number, mood = 0, ill = false): void {
  const { look } = kindOf(kind) as ReturnType<typeof kindOf>, pick = (n: number, k: number) => Math.floor(((seed * (k * 7 + 3)) % 997) / 997 * n)
  const own = SKIN[look.skin ?? [0, 1, 2, 4, 5][pick(5, 1)]]
  const b: Body = {
    kind, pick, time, seed, mood, ill, coat: look.coat as Hex, skin: ill ? mix(own, '#b9c48a', 0.42) : own,
    hair: kind === 'veteran' ? '#d3ccbf' : HAIR[pick(6, 2)], w: 31 + pick(4, 4) * 1.6,
  }
  const breath = Math.sin(time * 1.7 + seed) * 1.5
  const show = cast(`${kind} ${seed} ${ill}`, [(g) => { behind(g, b); body(g, b); clothes(g, b) }, (g) => hands(g, b), (g) => head(g, b), (g) => wear(g, b)])
  g.at({ scale: look.small ? 0.76 : 1, rotation: Math.sin(time * 0.6 + seed * 2) * 0.01 }, (g) => {
    g.at({ y: breath * 0.6 }, (g) => { show(g, 0); lights(g, b) })
    show(g, 1)
    g.at({ y: breath + (mood < 0 ? 2 : 0) + (look.small ? 10 : 0), rotation: Math.sin(time * 0.45 + seed) * 0.03, scale: look.small ? 1.14 : 1 }, (g) => { show(g, 2); face(g, b); show(g, 3) })
  })
}
/** For those who are not behind a counter. */
export function legs(g: Pen, kind: KindId): void {
  const cloth = tone(kindOf(kind).look.coat as Hex, -0.45), s = kindOf(kind).look.small ? 0.76 : 1
  g.at({ scale: s }, (g) => {
    for (const k of [-1, 1]) {
      form(g, [k * 48, -12, k * 4, -12, k * 9, 40, k * 12, 86, k * 40, 86, k * 44, 40], cloth)
      stroke(g, [k * 16, 34, k * 28, 40, k * 40, 35], tone(cloth, -0.35), 2.5)
      form(g, [k * 8, 78, k * 42, 78, k * 46, 98, k * 48, 108, k * 6, 108, k * 7, 94], '#4e3626')
      g.line([k * 8, 107, k * 47, 107], '#1b1512', { width: 5 })
    }
    if (kind !== 'machinist' && kind !== 'kid') form(g, [-68, -16, 68, -16, 72, 20, 60, 34, 6, 26, 0, 6, -6, 26, -60, 34, -72, 20], tone(kindOf(kind).look.coat as Hex, -0.12))
  })
}

function behind(g: Pen, { kind }: Body): void {
  if (kind !== 'scavver') return
  form(g, both([0, -178, -44, -174, -72, -150, -78, -100, -70, 0]), '#6d7448')
  form(g, both([0, -192, -46, -188, -78, -168, -74, -150, 0, -158]), '#7d8553'); for (const s of [-1, 1]) { rope(g, [s * 58, -176, s * 60, -146], '#4a3626', 7); box(g, s * 60, -143, 11, 8, '#c9a54a', 2) }
}

function body(g: Pen, { coat, kind }: Body): void {
  const bare = kind === 'cook'
  // The arms come forward to the counter.
  for (const s of [-1, 1]) {
    form(g, [s * 50, -102, s * 74, -90, s * 90, -56, s * 93, -22, s * 82, 8, s * 44, 10, s * 40, -10, s * 58, -26, s * 56, -60], tone(coat, s < 0 ? 0.06 : -0.14), tone(coat, s < 0 ? -0.24 : -0.45))
    stroke(g, [s * 60, -30, s * 74, -34, s * 88, -30], tone(coat, -0.42), 2.6); stroke(g, [s * 62, -40, s * 74, -45, s * 84, -43], tone(coat, -0.34), 2)
  }
  form(g, both([0, -118, -26, -114, -54, -102, -64, -80, -60, -40, -62, 8]), coat, tone(coat, -0.42))
  soft(g, [18, -114, 52, -100, 61, -78, 57, -40, 58, 6, 34, 6, 30, -40, 34, -82], alpha('#1a1210', 0.2))
  // What the lamp reaches
  stroke(g, [-30, -110, -54, -99, -74, -86, -87, -54], alpha('#ffe6b8', 0.42), 3.4)
  if (bare) for (const s of [-1, 1]) g.line([s * 62, -22, s * 92, -20], tone(coat, 0.25), { width: 9 })
}

function hands(g: Pen, { kind, skin, coat, pick }: Body): void {
  const glove = kind === 'scavver' || kind === 'machinist' ? '#6b4a33' : kind === 'guard' || kind === 'smuggler' ? '#2b2c31' : null, fill: ColorInput = glove ?? skin
  for (const s of [-1, 1]) {
    if (kind === 'cook') form(g, [s * 84, -22, s * 90, -8, s * 62, 6, s * 40, 2, s * 44, -12, s * 60, -22], skin)
    else form(g, [s * 66, -17, s * 72, 2, s * 56, 8, s * 50, -13], tone(coat, 0.12), tone(coat, -0.2), 4)
    form(g, [s * 58, -14, s * 44, -17, s * 28, -11, s * 24, 1, s * 40, 8, s * 58, 6], fill, tone(fill, -0.22), 4)
    for (let i = 0; i < 3; i++) stroke(g, [s * (27 + i * 5), -7 + i * -2, s * (26 + i * 5.5), 0], tone(fill, -0.42), 1.8)
    if (kind === 'scavver') for (let i = 0; i < 3; i++) g.circle(s * (26 + i * 4), 0 - i * 0.5, 2.6, skin)
    if (kind === 'gambler' && s > 0) { g.circle(33, -8, 3.6, INK); g.circle(33, -8, 2.4, '#ffd65a') }
  }
  if (kind === 'medic' && pick(2, 9)) g.line([-52, -14, -64, -2], '#f4eedd', { width: 6 })
}

/** What glows on their clothes. */
function lights(g: Pen, { kind, time, seed }: Body): void {
  if (kind === 'guard') g.circle(21, -72, 1.8, Math.sin(time * 4 + seed) > 0 ? '#ff6a4a' : '#5a2418')
  if (kind === 'glowling') g.circle(0, -46, 26, alpha('#c6ff5a', 0.1 + Math.sin(time * 2.2 + seed) * 0.08))
}

function clothes(g: Pen, { kind, coat }: Body): void {
  const dark = tone(coat, -0.5)
  const collar = (fill: ColorInput) => { for (const s of [-1, 1]) form(g, [s * 6, -118, s * 28, -120, s * 38, -98, s * 20, -72, s * 9, -88], s < 0 ? tone(fill, 0.1) : tone(fill, -0.1), tone(fill, -0.3), 4) }
  const shirt = (fill: ColorInput) => soft(g, [-24, -116, 24, -116, 17, -70, 10, 6, -10, 6, -17, -70], fill)
  const seam = () => { stroke(g, [0, -74, 2, -36, 0, 6], dark, 3) }
  const buttons = (x: number, fill: ColorInput, ys = [-58, -34, -10]) => { for (const y of ys) { g.circle(x, y, 4.6, INK); g.circle(x, y, 3.2, fill); g.circle(x - 1, y - 1, 1, '#ffffff99') } }
  const patch = (x: number, y: number, w: number, h: number, fill: ColorInput) => { g.rect(x, y, w, h, fill, { radius: 2, to: tone(fill, -0.2) }); stitches(g, x, y, w, h, PAPER) }
  if (kind === 'scavver') {
    shirt('#4c4a40'); collar(coat); seam(); patch(-72, -58, 18, 17, '#8a4a38'); patch(70, -64, 16, 15, '#5f7480')
    for (const s of [-1, 1]) rope(g, [s * 34, -114, s * 41, -72, s * 46, -20, s * 48, 4], '#3f3128', 8)
    for (const s of [-1, 1]) box(g, s * 42, -68, 13, 9, '#a9a294', 2)
    // The mask that hangs on the chest
    stroke(g, [-22, -108, -14, -66, 0, -54, 14, -66, 22, -108], '#241d19', 3.5)
    form(g, both([0, -62, -17, -58, -21, -40, -12, -22, 0, -18]), '#43504c'); for (const s of [-1, 1]) { g.circle(s * 9, -46, 7.4, INK); g.circle(s * 9, -46, 5.6, '#8fc7b6'); g.circle(s * 9 - 2, -48, 1.8, '#eafff7') } g.circle(0, -23, 8.6, INK); g.circle(0, -23, 6.6, '#8e959a'); for (const x of [-3, 0, 3]) g.line([x, -26, x, -20], INK, { width: 1.2 })
  }
  if (kind === 'mother') {
    seam()
    const shawl = '#b98a5f'
    form(g, [-26, -118, -58, -104, -78, -78, -80, -50, -44, -44, -8, -30, 8, -36, 4, -64, -12, -96], tone(shawl, 0.08), tone(shawl, -0.26)); form(g, [26, -118, 58, -104, 78, -78, 80, -50, 46, -42, 10, -22, -10, -34, -2, -58, 14, -94], shawl, tone(shawl, -0.38))
    for (let i = 0; i < 8; i++) { const x = 76 - i * 9.4, y = -46 + i * 3.2; g.line([x, y, x - 1, y + 10], tone(shawl, 0.15), { width: 2.4 }) }
    for (let i = 0; i < 4; i++) g.line([-76 + i * 10, -49 + i * 1.5, -76 + i * 10, -39 + i * 1.5], tone(shawl, 0.2), { width: 2.4 })
    stroke(g, [66, -76, 38, -62, 8, -46], '#7a3f3a', 3); stroke(g, [58, -90, 32, -76, 6, -64], '#7a3f3a', 2); stroke(g, [-68, -72, -40, -66, -14, -52], '#7a3f3a', 3)
    g.circle(1, -47, 8, INK); g.circle(1, -47, 6, '#d9b65a'); g.circle(1, -47, 3, '#6fb0a3')
  }
  if (kind === 'guard') {
    collar('#3f464e')
    form(g, both([0, -92, -34, -98, -46, -84, -46, -30, -40, 2, 0, 6]), '#6d7780', '#3f474f')
    form(g, both([0, -80, -30, -80, -34, -48, 0, -42]), '#7f8a93', '#5a646c', 3); g.line([-28, -76, -30, -52], '#ffffff44', { width: 3 })
    for (const s of [-1, 1]) { rope(g, [s * 34, -112, s * 36, -86], '#2b3036', 10); form(g, [s * 50, -106, s * 78, -94, s * 88, -66, s * 74, -58, s * 56, -76], s < 0 ? '#808b94' : '#5f6970', '#444c54') }
    for (const x of [-26, 0, 26]) { box(g, x, -20, 19, 22, '#4b4636', 3); g.line([x - 9, -22, x + 9, -22], INK, { width: 2 }); g.circle(x, -18, 2, '#b9a25a') }
    form(g, [-20, -74, -10, -70, -11, -60, -20, -53, -29, -60, -30, -70], '#e8bb45', '#a87a22', 3); g.circle(-20, -64, 3, '#7a5518')
    box(g, 24, -66, 12, 21, '#26292e', 2); g.line([28, -76, 28, -92], INK, { width: 3 });
  }
  if (kind === 'medic') {
    shirt('#5f8f8a'); collar(coat); stroke(g, [-14, -70, -11, -30, -12, 6], dark, 3); stroke(g, [14, -70, 11, -30, 12, 6], dark, 3)
    box(g, 38, -58, 22, 5, coat, 1); g.line([32, -60, 32, -72], '#3f7fb0', { width: 3.4 }); g.line([38, -60, 38, -70], '#d6533a', { width: 3.4 }); g.line([44, -60, 43, -74], '#8e959a', { width: 2.6 })
    stroke(g, [-20, -112, -26, -80, -16, -54, -2, -46], '#2b2c31', 4); stroke(g, [20, -112, 25, -80, 14, -56, -2, -46], '#2b2c31', 4); stroke(g, [-2, -46, -2, -30], '#2b2c31', 4); g.circle(-2, -25, 8, INK); g.circle(-2, -25, 6, '#cfd6da'); g.circle(-2, -25, 3, '#8e959a')
    form(g, [-46, -64, -30, -64, -30, -42, -46, -42], '#f4eedd', '#d8cfb8', 3); g.rect(-38, -56, 9, 3, '#5f8f8a'); g.rect(-38, -50, 9, 2, '#a99f8a')
    oval(g, -40, -18, 7, 4, '#8a5a4455'); oval(g, 46, -24, 4, 6, '#8a5a4444')
  }
  if (kind === 'glowling') {
    for (const [a, b] of [[-46, -30], [-26, -14], [28, 14], [48, 32]]) stroke(g, [a * 0.6, -108, a, -50, b * 1.5, 6], tone(coat, -0.3), 3)
    form(g, both([0, -120, -34, -116, -50, -98, -30, -84, 0, -72]), tone(coat, -0.15), tone(coat, -0.4))
    stroke(g, [-28, -104, -16, -70, 0, -56, 16, -70, 28, -104], '#2b2118', 3); g.circle(0, -46, 30, '#b8ee4a1a'); g.circle(0, -46, 20, '#b8ee4a2e'); g.circle(0, -46, 12, INK); g.circle(0, -46, 9.6, '#c6ff5a'); g.circle(-3, -49, 3, '#f6ffd0')
    for (let i = 0; i < 3; i++) g.at({ y: -46, rotation: i * 2.094 }, (g) => g.polygon([-3.6, 3.4, 3.6, 3.4, 5.4, 8.6, -5.4, 8.6], '#3a4a18'))
    stroke(g, [-60, -14, 0, -6, 60, -14], '#8a7a52', 6); for (let i = -5; i < 6; i++) g.line([i * 11 - 3, -14 + (25 - i * i) * 0.3, i * 11 + 3, -8 + (25 - i * i) * 0.3], '#5a4d30', { width: 2 })
  }
  if (kind === 'kid') {
    soft(g, [-22, -116, 22, -116, 30, 6, -30, 6], '#c9bfa0'); for (let y = -92; y < 4; y += 17) stroke(g, [-24, y, 0, y + 4, 24, y], '#a8573f', 5)
    for (const s of [-1, 1]) { form(g, [s * 20, -118, s * 44, -108, s * 58, -84, s * 56, 8, s * 28, 8, s * 25, -60], s < 0 ? tone(coat, 0.08) : coat, tone(coat, -0.4)); rope(g, [s * 14, -112, s * 18, -60, s * 18, 6], '#5a3c28', 5) }
    patch(-42, -28, 19, 17, '#5f7480'); g.circle(42, -72, 7, INK); g.circle(42, -72, 5, '#d6533a'); g.polygon([42, -76, 43.4, -73, 46, -73, 44, -71, 45, -68, 42, -70, 39, -68, 40, -71, 38, -73, 40.6, -73], '#ffe2a0')
  }
  if (kind === 'gambler') {
    shirt('#e6dcc4'); stroke(g, [-7, -60, -7, 4], '#b8ad92', 2)
    form(g, [-18, -102, -44, -92, -40, -40, -34, 8, 0, 8, 0, -44], '#a8823a', '#6a4d1e', 4); form(g, [18, -102, 44, -92, 40, -40, 34, 8, 0, 8, 0, -44], '#94702f', '#573d17', 4)
    for (const x of [-30, -20, 20, 30]) g.line([x * 0.9, -86, x, 4], '#d9b65a44', { width: 2 })
    buttons(0, '#e8c55a', [-34, -16]); for (const s of [-1, 1]) form(g, [s * 14, -120, s * 34, -118, s * 60, -100, s * 60, 8, s * 42, 8, s * 40, -56, s * 22, -84], s < 0 ? tone(coat, 0.06) : tone(coat, -0.08), tone(coat, -0.45))
    form(g, [-4, -102, 4, -102, 8, -92, 11, -66, 0, -54, -11, -66, -8, -92], RED, '#8a2c1f', 4); g.circle(0, -96, 4, '#e8c55a'); stroke(g, [4, -30, 16, -20, 30, -28], '#e8c55a', 2.6)
    form(g, [38, -84, 52, -88, 50, -68, 40, -66], '#e6dcc4', '#b8ad92', 3)
  }
  if (kind === 'machinist') {
    collar(tone(coat, 0.1)); const bib = '#4a5a7a'
    form(g, both([0, -78, -32, -80, -36, -30, -54, -8, -56, 8, 0, 8]), bib, tone(bib, -0.4))
    for (const s of [-1, 1]) { rope(g, [s * 30, -76, s * 34, -98, s * 30, -114], bib, 9); g.circle(s * 29, -72, 5.4, INK); g.circle(s * 29, -72, 3.8, '#d9b65a') }
    box(g, 0, -44, 36, 26, tone(bib, 0.08), 3); g.line([-10, -58, -10, -78], INK, { width: 9 }); g.line([-10, -58, -10, -76], '#cfd6da', { width: 5 }); g.circle(-10, -80, 7.6, INK); g.circle(-10, -80, 5.6, '#cfd6da'); g.polygon([-13, -87, -7, -87, -8, -79, -12, -79], INK)
    g.line([7, -58, 7, -74], INK, { width: 10 }); g.line([7, -60, 7, -73], '#d6533a', { width: 6 }); stroke(g, [-17, -52, 0, -50, 17, -52], tone(bib, 0.35), 1.8)
    oval(g, 26, -16, 8, 5, '#15110f55'); oval(g, -30, -40, 4, 7, '#15110f44')
  }
  if (kind === 'cook') {
    collar(coat); form(g, both([0, -82, -29, -84, -34, -46, -52, -20, -54, 8, 0, 8]), '#efe6d2', '#b3a78c'); for (const s of [-1, 1]) rope(g, [s * 27, -80, s * 30, -100, s * 22, -114], '#d8cdb2', 5)
    form(g, [-26, -36, 26, -36, 24, -8, -24, -8], '#e2d7bd', '#b3a78c', 3); stroke(g, [18, -22, 21, -54, 19, -64], INK, 7); stroke(g, [18, -22, 21, -54, 19, -64], '#a9742f', 3.6); oval(g, 18, -68, 6, 8, '#a9742f', 4)
    oval(g, -16, -58, 8, 6, '#a3482f66'); oval(g, -8, -50, 3, 3, '#a3482f66'); oval(g, 32, -14, 6, 9, '#8a6a3355')
    form(g, [-24, -116, 24, -116, 20, -101, 5, -94, 9, -78, -3, -86, -10, -76, -9, -94, -21, -101], '#c4452e', '#8a2c1f', 4); for (const [x, y] of [[-12, -107], [0, -103], [12, -107], [3, -87]]) g.circle(x, y, 1.8, '#f4eedd')
  }
  if (kind === 'smuggler') {
    seam(); for (const y of [-58, -34, -10]) { g.line([-9, y, 9, y], '#8a7a52', { width: 4 }) }
    form(g, [-22, -108, -40, -132, -52, -112, -44, -84, -14, -62, -6, -84], tone(coat, 0.14), tone(coat, -0.2)); form(g, [22, -108, 40, -132, 52, -112, 44, -84, 14, -62, 6, -84], coat, tone(coat, -0.4))
    rope(g, [-54, -96, -14, -48, 34, -6, 44, 6], '#5a3c28', 11); for (let i = 0; i < 5; i++) { const x = -34 + i * 15, y = -71 + i * 14.5; box(g, x, y, 5, 11, '#d9a94a', 2, -0.75) }
    box(g, -40, -22, 21, 4, tone(coat, 0.15), 2)
  }
  if (kind === 'veteran') {
    collar(tone(coat, -0.12)); seam(); for (const s of [-1, 1]) { buttons(s * 13, '#e0b547'); form(g, [s * 40, -108, s * 72, -96, s * 76, -84, s * 44, -94], '#c9a03a', '#8a6a1f', 4); for (let i = 0; i < 5; i++) g.line([s * (48 + i * 6), -90 + i * 1.7, s * (48 + i * 6), -81 + i * 1.7], '#e8c55a', { width: 2.6 }) }
    for (const [i, c] of [[0, '#8a3029'], [1, '#3f6a7a'], [2, '#6d7f3a']] as const) { const x = -47 + i * 11; g.rect(x, -68, 9, 11, INK); g.rect(x, -68, 7.4, 9, c); g.line([x, -72, x, -64], '#eadcbc', { width: 1.8 }); g.circle(x, -57, 5.2, INK); g.circle(x, -57, 3.8, i === 1 ? '#cfd6da' : '#e0b547') }
    stroke(g, [16, -36, 30, -26, 44, -36], '#e8c55a', 2.4); patch(70, -58, 16, 15, tone(coat, -0.25))
  }
}

function head(g: Pen, b: Body): void {
  const { kind, skin, hair, w, pick, coat } = b
  if (kind === 'scavver' || kind === 'glowling') form(g, both([0, -230, -30, -220, -52, -186, -56, -140, -44, -106, 0, -98]), tone(coat, -0.45), tone(coat, -0.65))
  if (kind === 'mother') form(g, both([0, -218, -30, -210, -46, -178, -46, -138, -34, -108, 0, -100]), '#7a3f3a', '#4a2422')
  const style = pick(4, 7)
  if (kind === 'medic') {
    if (style < 2) form(g, both([0, -216, -30, -210, -46, -180, -46, -142, -40, style ? -96 : -124, -18, style ? -90 : -118, 0, -110]), tone(hair, -0.15), tone(hair, -0.45))
    if (style === 2) { g.circle(0, -220, 18, INK); g.circle(0, -220, 15.5, hair); stroke(g, [-10, -224, 0, -216, 10, -222], tone(hair, -0.35), 2) }
  }
  if ((kind === 'kid' || kind === 'machinist') && style < 2) for (const s of [-1, 1]) { form(g, [s * (w - 4), -178, s * (w + 12), -160, s * (w + 8), -124, s * (w - 6), -116, s * (w - 6), -150], hair) }
  // Neck
  form(g, [-14, -134, 14, -134, 17, -108, 0, -96, -17, -108], tone(skin, -0.24), tone(skin, -0.4), 4)
  if (!['scavver', 'glowling', 'mother'].includes(kind)) for (const s of [-1, 1]) { form(g, [s * (w - 2), -170, s * (w + 9), -168, s * (w + 8), -152, s * (w - 1), -145], s < 0 ? skin : tone(skin, -0.2), tone(skin, -0.3), 4); stroke(g, [s * (w + 2), -164, s * (w + 5), -160, s * (w + 2), -154], tone(skin, -0.45), 1.8) }
  const jaw = 0.58 + pick(4, 6) * 0.07
  form(g, both([0, -206, -w * 0.7, -198, -w, -172, -w * 0.97, -148, -w * jaw, -124, 0, -115]), tone(skin, 0.05), tone(skin, -0.16))
  soft(g, [w * 0.45, -200, w * 0.92, -174, w * 0.9, -148, w * jaw * 0.95, -126, w * 0.12, -117, w * 0.42, -136, w * 0.6, -160], alpha(tone(skin, -0.7), 0.26))
  soft(g, [-w * 0.55, -196, -w * 0.86, -172, -w * 0.84, -152, -w * 0.7, -160, -w * 0.62, -180], alpha('#ffe6b8', 0.3))
}

function face(g: Pen, { kind, skin, hair, w, pick, time, seed, mood, ill }: Body): void {
  const dark = tone(skin, -0.5), glow = kind === 'glowling', child = kind === 'kid', old = kind === 'veteran' || (kind === 'gambler' && pick(2, 8) > 0)
  const eye = w * 0.43, y = -160, blink = (time * 0.31 + seed * 0.13) % 1 < 0.03, side = Math.sin(time * 0.7 + seed) > 0.75 ? 2 : Math.sin(time * 0.53 + seed) < -0.8 ? -2 : 0, wide = child ? 1.2 : 1
  for (const s of [-1, 1]) {
    const x = s * eye
    oval(g, x, y, 10.5, 8, alpha(tone(skin, -0.6), ill ? 0.42 : 0.22))
    if (blink) stroke(g, [x - 8, y, x, y + 2.6, x + 8, y], dark, 2.6)
    else {
      const lid = mood < -0.2 ? 0.55 : mood > 0.5 ? 0.8 : ill ? 0.6 : 1, h = 5.2 * wide
      const lens = [x - 8 * wide, y + 0.6, x - 3, y - h * lid, x + 3, y - h * lid, x + 8 * wide, y + 0.2, x + 3, y + h * 0.75, x - 3, y + h * 0.75]
      soft(g, lens, glow ? '#eaffb0' : '#f7f0e2')
      g.circle(x + side, y - 0.2, 3.7 * wide, glow ? '#6fae1e' : EYES[pick(4, 3)]); g.circle(x + side, y - 0.2, 1.9 * wide, '#120d0c'); g.circle(x + side - 1.3, y - 1.7, 1.15, '#ffffff')
      stroke(g, [x - 8.6 * wide, y + 0.4, x - 3, y - h * lid - 0.4, x + 3, y - h * lid - 0.4, x + 8.6 * wide, y], '#1d1411', 2.7)
      stroke(g, [x - 5, y + h * 0.9 + 0.6, x, y + h + 1, x + 5, y + h * 0.9 + 0.4], alpha(dark, 0.55), 1.5)
      if (glow) g.circle(x, y, 13, '#c6ff5a22')
    }
    const angry = mood < 0 ? -mood * 5 : 0, up = mood > 0 ? mood * 3.4 : 0, by = y - 13 - up
    form(g, [x - s * 9, by + 1 + angry, x - s * 1, by - 2.6, x + s * 9.5, by + 1 - angry * 0.4 + (ill ? 2 : 0), x + s * 0.5, by + 1.4], kind === 'cook' ? '#4a3021' : tone(hair, -0.25), tone(hair, -0.4), 0)
    if (old) { stroke(g, [x + s * 10, y - 1, x + s * 14, y - 4], alpha(dark, 0.6), 1.5); stroke(g, [x + s * 10, y + 2, x + s * 14.5, y + 3], alpha(dark, 0.6), 1.5) }
    oval(g, s * (eye + 3), -143, 8, 5.5, alpha(ill ? '#d6433a' : '#d6604a', ill ? 0.38 : child ? 0.3 : 0.17))
  }
  if (old) for (const yy of [-186, -181]) stroke(g, [-12, yy, 0, yy - 1.6, 12, yy], alpha(dark, 0.5), 1.6)
  // Nose
  const n = child ? 0.75 : 1 + pick(3, 5) * 0.12, tip = -145
  soft(g, [2, y - 2, 6 * n, tip - 3, 7.5 * n, tip + 2, 0, tip + 4, 1, tip - 6], alpha(tone(skin, -0.6), 0.32)); oval(g, -1.4, tip - 1, 4.6 * n, 4, tone(skin, 0.12)); oval(g, -2.6, tip - 2.6, 1.7, 1.4, alpha('#fff3da', 0.55))
  stroke(g, [-5.5 * n, tip + 1.5, -3, tip + 4, 0, tip + 3.4, 3, tip + 4, 6 * n, tip + 1], dark, 2)
  if (kind === 'smuggler') {
    form(g, [-w - 1, -152, -14, -147, 0, -151, 14, -147, w + 1, -152, w * 0.8, -124, 4, -98, -4, -98, -w * 0.8, -124], '#8a3a30', '#4e1f1b'); stroke(g, [-w + 4, -145, -10, -134, 0, -118], '#5e2620', 2.2); stroke(g, [w - 4, -145, 12, -136, 3, -112], '#4a1c18', 2.2)
    for (const [x, yy] of [[-16, -138], [-4, -141], [9, -139], [-9, -126], [5, -124], [18, -134]]) { g.circle(x, yy, 1.7, '#e9c9a8') }
  } else {
    const m = -130, k = mood * 4.2
    if (mood > 0.55) { form(g, [-11, m - 2, 0, m, 11, m - 2, 7, m + 6, 0, m + 8, -7, m + 6], '#5a1f1c', '#3a1210', 2); g.polygon([-8.5, m - 0.6, 0, m + 1, 8.5, m - 0.6, 6.5, m + 2.6, 0, m + 3.6, -6.5, m + 2.6], '#f4eedd') }
    else { stroke(g, [-11, m - k, -5, m + k * 0.5 - 0.5, 0, m + k * 0.7, 5, m + k * 0.5 - 0.5, 11, m - k], '#54231e', 3); stroke(g, [-5, m + 5 + k * 0.5, 0, m + 6 + k * 0.6, 5, m + 5 + k * 0.5], alpha(dark, 0.45), 2); stroke(g, [-4, m + 3 + k * 0.4, 3, m + 3 + k * 0.4], alpha('#ffd9c0', 0.35), 2) }
  }
  // What life left behind
  const mark = pick(6, 11)
  if (child) { g.at({ x: 15, y: -146, rotation: 0.4 }, (g) => { g.rect(0, 0, 13, 5.4, '#eccfa6', { radius: 2.6 }); g.rect(0, 0, 4.4, 5.4, '#d9b083') }); for (const [x, yy] of [[-14, -147], [-10, -144], [-17, -143], [-6, -148]]) g.circle(x, yy, 1, dark) }
  else if (mark === 0 && kind !== 'mother') { stroke(g, [w * 0.45, -178, w * 0.62, -164, w * 0.58, -146], alpha('#f2cdb5', 0.85), 2.4); stroke(g, [w * 0.5, -178, w * 0.67, -164, w * 0.63, -146], alpha(dark, 0.6), 1.2) }
  else if (mark === 1) for (const [x, yy] of [[-15, -148], [-10, -145], [-18, -144], [10, -147], [15, -145]]) g.circle(x, yy, 1.1, alpha(dark, 0.7))
  if (kind === 'scavver' || kind === 'machinist') { oval(g, -w * 0.55, -140, 7, 3.4, '#15110f55'); oval(g, w * 0.2, -190, 9, 3, '#15110f44') }
  if (['scavver', 'guard', 'gambler'].includes(kind) && pick(2, 12)) for (let i = 0; i < 26; i++) { const a = 0.35 + i / 25 * 2.45, r = 0.72 + (i % 3) * 0.1; g.circle(Math.cos(a) * w * r * 0.92, -143 + Math.sin(a) * 25 * r, 0.95, alpha('#1d1411', 0.5)) }
  if (glow) for (const [x, yy, r] of [[-17, -146, 2.4], [-12, -140, 1.6], [18, -148, 2], [12, -141, 1.5], [0, -184, 2.8], [-7, -181, 1.5], [7, -181, 1.5]]) { g.circle(x, yy, r * 2.4, '#c6ff5a33'); g.circle(x, yy, r, '#dcff8a') }
  if (kind === 'cook') { form(g, [0, -139, -9, -141, -20, -133, -27, -137, -20, -127, -8, -130, 0, -134, 8, -130, 20, -127, 27, -137, 20, -133, 9, -141], '#5a3a26', '#38231a', 3) }
  if (kind === 'gambler') { stroke(g, [-2, -138, -8, -139, -15, -134, -19, -137], tone(hair, -0.2), 3.2); stroke(g, [2, -138, 8, -139, 15, -134, 19, -137], tone(hair, -0.2), 3.2) }
  if (kind === 'veteran') {
    const beard = '#d9d2c4'
    form(g, [-w - 1, -158, -w + 6, -146, -14, -140, 0, -138, 14, -140, w - 6, -146, w + 1, -158, w, -126, 20, -98, 6, -84, -4, -80, -18, -96, -w, -126], beard, '#a49b8c')
    soft(g, [-7, -131, 0, -133, 7, -131, 4, -127, -4, -127], '#5a2a24'); form(g, [0, -141, -10, -143, -22, -134, -12, -131, 0, -136, 12, -131, 22, -134, 10, -143], '#ebe5d9', '#c9c1b2', 2)
    for (const [x, x2] of [[-20, -13], [-9, -6], [3, 1], [13, 8], [22, 14]]) stroke(g, [x, -122, x * 0.9, -108, x2, -94], '#a89f90', 2)
  }
  if (kind === 'medic') { for (const s of [-1, 1]) { const ring: number[] = []; for (let i = 0; i < 20; i++) ring.push(s * eye + Math.cos(i * 0.314) * 11, y + 1 + Math.sin(i * 0.314) * 10); g.polygon(ring, '#dff2f01c'); g.line(ring, '#2b2420', { width: 2.6, closed: true }); g.line([s * eye - 6, y - 4, s * eye - 1, y - 7], '#ffffff88', { width: 2 }) } stroke(g, [-eye + 11, y, 0, y - 3, eye - 11, y], '#2b2420', 2.4) }
  if (kind === 'gambler') { stroke(g, [9, -129, 24, -123, 32, -121], INK, 8); stroke(g, [9, -129, 24, -123, 32, -121], '#5a3826', 4); form(g, [27, -132, 43, -132, 42, -117, 35, -112, 28, -117], '#6b432c', '#3a2418', 4); oval(g, 35, -131, 6, 2, '#e0713a'); for (let i = 0; i < 3; i++) { const t = (time * 0.35 + i / 3) % 1; g.circle(36 + Math.sin(time + i * 2 + t * 4) * 6, -138 - t * 46, 4 + t * 8, alpha('#e9e0d0', 0.2 * (1 - t))) } }
}

function wear(g: Pen, { kind, hair, coat, w, pick }: Body): void {
  const style = pick(4, 7), shine = alpha('#ffe6b8', 0.4)
  const goggles = (y: number) => { rope(g, [-w - 3, y + 3, 0, y - 2, w + 3, y + 3], '#3a2a20', 6); for (const s of [-1, 1]) { g.circle(s * 14, y, 14, INK); g.circle(s * 14, y, 11.6, '#a07a3f'); g.circle(s * 14, y, 8.6, INK); g.circle(s * 14, y, 7.4, '#2f6462', { to: '#7fc4b0' }); g.line([s * 14 - 4, y + 1, s * 14 + 1, y - 4], '#e6fff7', { width: 2.4 }) } g.rect(0, y, 6, 5, '#a07a3f') }
  const fringe = (p: number[]) => { form(g, p, tone(hair, 0.1), tone(hair, -0.22)); }
  const rim = (fill: ColorInput, width: number, wide: number, top: number) => { const p = curve([-wide * 0.62, -108, -wide, -142, -wide * 0.92, -180, -wide * 0.45, top + 7, 0, top, wide * 0.45, top + 7, wide * 0.92, -180, wide, -142, wide * 0.62, -108], false); g.line(p, INK, { width: width + 5 }); g.line(p, fill, { width }); stroke(g, [-wide - width * 0.2, -142, -wide * 0.95 - width * 0.2, -180, -wide * 0.47, top + 5 - width * 0.2, 0, top - width * 0.25], shine, 2.6) }
  if (kind === 'scavver') { fringe([-24, -196, -10, -206, 12, -206, 26, -194, 14, -188, 6, -194, -4, -184, -10, -192, -20, -180]); rim(coat, 15, 42, -213); goggles(-198) }
  if (kind === 'glowling') { rim(coat, 17, 41, -214); g.line([-11, -214, 0, -202, 11, -214], '#c6ff5a', { width: 3 }); g.circle(0, -200, 3.6, '#c6ff5a'); g.circle(0, -200, 9, '#c6ff5a33') }
  if (kind === 'mother') {
    const c: Hex = (['#a8493f', '#4f7a78', '#b08a3a', '#7a5a8a'] as const)[pick(4, 13)]
    fringe([-w + 3, -170, -18, -194, 0, -202, 18, -194, w - 3, -170, 14, -184, 0, -187, -14, -184])
    rim(c, 15, 38, -207); for (const [x, y] of [[-37, -150], [-33, -178], [-15, -202], [6, -206], [26, -193], [37, -166], [34, -136]]) { g.circle(x, y, 2.6, '#f0e2c0'); g.circle(x, y, 1, c) }
    form(g, [-9, -106, 0, -112, 9, -106, 8, -96, 0, -93, -8, -96], c, tone(c, -0.3), 4); form(g, [-4, -96, -16, -78, -8, -74, 0, -92], c, tone(c, -0.35), 4); form(g, [4, -96, 14, -76, 6, -73, 0, -92], tone(c, -0.1), tone(c, -0.4), 4)
  }
  if (kind === 'guard') {
    for (const s of [-1, 1]) stroke(g, [s * (w + 1), -176, s * (w - 1), -140, s * 13, -117], '#2b2420', 4); g.rect(0, -116, 17, 6, '#2b2420', { radius: 3 })
    form(g, both([0, -226, -26, -220, -42, -198, -45, -176, -26, -181, 0, -183]), '#7a868f', '#454e56'); stroke(g, [-36, -196, -24, -213, -6, -220], '#dbe6ec88', 4)
    rope(g, [-45, -178, -24, -183, 0, -185, 24, -183, 45, -178], '#5a646c', 5); stroke(g, [-41, -188, 0, -197, 41, -188], '#2b2420', 5)
    g.circle(0, -200, 21, '#fff0b51f'); g.circle(0, -200, 11.5, INK); g.circle(0, -200, 9, '#c9b98a'); g.circle(0, -200, 6.6, '#fff6d6'); g.rect(26, -208, 8, 11, '#c9a03a55', { rotation: 0.4 })
  }
  if (kind === 'medic') {
    const lock = tone(hair, 0.3)
    if (style === 3) { fringe([-w - 2, -166, -w - 3, -190, -18, -212, 8, -216, w - 2, -204, w + 4, -182, w + 1, -164, w - 5, -182, 12, -194, -8, -190, -w + 5, -182]); stroke(g, [-22, -200, -4, -208, 16, -206], lock, 2.4) }
    else { fringe([-w - 3, -152, -w - 5, -184, -20, -211, 4, -215, 24, -208, w + 4, -184, w + 3, -152, w - 4, -174, 12, -190, -4, -199, -12, -186, -w + 5, -172]); stroke(g, [-28, -186, -16, -202, 0, -208], lock, 2.4); stroke(g, [10, -207, 24, -196, 31, -180], tone(hair, -0.35), 2.2) }
  }
  if (kind === 'kid' || kind === 'machinist') {
    const c = kind === 'kid' ? '#6b7a4a' : '#8a4a35'
    fringe([-w + 1, -168, -w + 1, -184, -8, -190, 14, -190, w - 1, -184, w - 1, -170, 16, -178, 8, -174, -2, -180, -14, -174])
    form(g, both([0, -224, -26, -218, -42, -200, -40, -182, -20, -188, 0, -190]), c, tone(c, -0.35)); stroke(g, [-34, -198, -22, -212, -6, -218], shine, 3.4); stroke(g, [0, -222, -9, -206, -10, -190], tone(c, -0.35), 2); stroke(g, [0, -222, 14, -208, 18, -190], tone(c, -0.4), 2); g.circle(0, -224, 5, INK); g.circle(0, -224, 3.4, c)
    form(g, [-38, -186, -10, -194, 22, -193, 46, -184, 58, -173, 40, -174, 8, -180, -22, -178], tone(c, -0.18), tone(c, -0.45)); if (kind === 'machinist') goggles(-205)
  }
  if (kind === 'gambler') {
    for (const s of [-1, 1]) form(g, [s * (w - 3), -186, s * (w + 3), -174, s * (w + 1), -152, s * (w - 5), -160], hair, tone(hair, -0.3), 4)
    const h = tone(coat, -0.35)
    form(g, [-29, -190, -33, -216, -28, -238, -10, -243, 2, -236, 14, -243, 30, -236, 33, -214, 29, -190], h, tone(h, -0.35)); stroke(g, [-25, -200, -27, -220, -22, -233], shine, 3.4); stroke(g, [0, -234, 3, -222, 1, -212], tone(h, -0.4), 3)
    soft(g, [-31, -206, 0, -201, 31, -206, 30, -192, 0, -187, -30, -192], RED); g.at({ x: 24, y: -216, rotation: 0.3 }, (g) => { box(g, 0, 0, 14, 21, '#f4eedd', 2); g.polygon([0, -5, 4, 0, 0, 5, -4, 0], '#c4452e') })
    form(g, [-58, -187, -30, -196, 0, -193, 30, -196, 58, -187, 34, -180, 0, -177, -34, -180], tone(h, 0.08), tone(h, -0.3))
  }
  if (kind === 'cook') { stroke(g, [-18, -197, -8, -202, 2, -203], alpha('#fff3da', 0.55), 3.4); for (const s of [-1, 1]) form(g, [s * (w - 1), -178, s * (w + 5), -168, s * (w + 1), -156, s * (w - 4), -164], '#4a3021', '#38231a', 3) }
  if (kind === 'smuggler') { const c = '#4a4d42'; form(g, both([0, -223, -24, -218, -39, -198, -40, -180, 0, -184]), c, tone(c, -0.4)); for (let i = -4; i < 5; i++) stroke(g, [i * 5, -220 + i * i * 0.5, i * 8.6, -188 + Math.abs(i) * 0.6], tone(c, -0.28), 2); rope(g, [-40, -180, -20, -185, 0, -186, 20, -185, 40, -180], tone(c, 0.14), 11); stroke(g, [-38, -184, -20, -189, 0, -190], shine, 2.4) }
  if (kind === 'veteran') {
    const c = '#39435a'
    form(g, [-38, -188, -50, -210, -30, -224, 0, -229, 30, -224, 50, -210, 38, -188, 0, -192], c, tone(c, -0.4)); stroke(g, [-42, -210, -26, -219, -4, -223], shine, 3.2)
    rope(g, [-38, -188, -18, -193, 0, -194, 18, -193, 38, -188], '#8a3029', 9); g.circle(0, -203, 10, INK); g.circle(0, -203, 7.8, '#e8bb45'); g.at({ y: -203 }, (g) => { g.rect(0, -1, 7, 7, '#7a5518', { radius: 2 }); g.rect(0, -2, 5, 2.4, '#ffe9a0') })
    form(g, [-34, -186, 0, -190, 34, -186, 36, -176, 18, -174, 0, -178, -18, -174, -36, -176], '#1d1a1c', '#0e0c0d'); stroke(g, [-26, -182, -10, -186, 4, -186], '#ffffff55', 2.4)
  }
}

/** Those who do not come to trade. */
export function stranger(g: Pen, face: string, time: number): void {
  if (face === 'warden') return person(g, 'guard', 41, time, -0.6)
  if (face === 'boss') {
    person(g, 'gambler', 77, time, 0.4)
    g.at({ y: Math.sin(time * 1.7 + 77) }, (g) => { stroke(g, [-34, -108, -22, -72, 0, -58, 22, -72, 34, -108], INK, 9); stroke(g, [-34, -108, -22, -72, 0, -58, 22, -72, 34, -108], '#e8bb45', 5); g.circle(0, -50, 12, INK); g.circle(0, -50, 9.6, '#e8bb45'); g.polygon([0, -57, 5, -50, 0, -43, -5, -50], '#7a1f2a') })
    return
  }
  if (face === 'robber') {
    person(g, 'smuggler', 13, time, -1)
    g.at({ x: 78, y: -14, rotation: 0.3 + Math.sin(time * 9) * 0.02 }, (g) => { stroke(g, [0, 24, 0, -96, -4, -112, -16, -116], INK, 14); stroke(g, [0, 24, 0, -96, -4, -112, -16, -116], '#b8442f', 9); stroke(g, [-2, 20, -2, -94], '#f08a6a', 2); form(g, [-15, -14, 12, -16, 15, 4, -12, 8], '#2b2c31', '#17181b', 4); for (const y of [-9, -3, 3]) g.line([-11, y, 11, y - 1], '#4a4c54', { width: 1.6 }) })
    return
  }
  if (face === 'stranger') return person(g, 'mother', 205, time, -0.4, true)
  if (face !== 'dogs') return
  const show = cast('dogs', ['#5a4a3e', '#4d4743', '#66503f'].map((c) => (g: Pen) => dog(g, c as Hex)))
  for (const [i, x, scale] of [[0, -84, 0.8], [1, 84, 0.85], [2, 0, 1.1]]) g.at({ x, scale, y: Math.sin(time * 5 + i) * 1.5, rotation: Math.sin(time * 2.3 + i * 2) * 0.03 }, (g) => show(g, i))
}
function dog(g: Pen, c: Hex): void {
  form(g, both([0, -78, -34, -70, -46, -36, -50, 6]), tone(c, -0.35), tone(c, -0.6)); for (let i = -3; i < 4; i++) stroke(g, [i * 11, -66, i * 13, -48, i * 12, -34], tone(c, -0.1), 3)
  for (const e of [-1, 1]) { form(g, [e * 14, -120, e * 26, -128, e * 42, -156, e * 44, -122, e * 34, -100], c, tone(c, -0.4)); soft(g, [e * 27, -122, e * 39, -144, e * 38, -120, e * 32, -108], '#8a5a50') }
  form(g, both([0, -128, -24, -122, -38, -98, -30, -74, -17, -48, 0, -40]), tone(c, 0.08), tone(c, -0.35))
  soft(g, both([0, -92, -12, -82, -17, -58, 0, -46]), tone(c, 0.22)); stroke(g, [0, -122, 0, -92], tone(c, -0.35), 3)
  for (const e of [-1, 1]) { g.circle(e * 15, -92, 11, '#ffd65a2e'); soft(g, [e * 8, -89, e * 14, -96, e * 23, -97, e * 17, -88], '#ffd65a'); g.circle(e * 15.5, -92.5, 2, INK); stroke(g, [e * 6, -93, e * 15, -101, e * 26, -102], INK, 3.4); stroke(g, [e * 6, -76, e * 12, -80], tone(c, -0.3), 2) }
  form(g, [-15, -62, 0, -58, 15, -62, 12, -40, 0, -34, -12, -40], '#4a1a1a', '#260c0c', 3); soft(g, [-7, -42, 0, -46, 7, -42, 4, -36, -4, -36], '#b0504a')
  for (const t of [-11, -5, 5, 11]) g.polygon([t - 2.8, -61, t + 2.8, -61, t, Math.abs(t) > 8 ? -47 : -53], '#f4eedd'); for (const t of [-7, 0, 7]) g.polygon([t - 2.2, -37, t + 2.2, -37, t, -44], '#e6dcc4')
  form(g, both([0, -74, -8, -73, -9, -67, 0, -62]), '#1d1614', '#0c0908', 2); g.circle(-3, -71, 1.6, '#ffffff77')
}
