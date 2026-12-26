// What is in the way. They face right, and stand on 0, 0.

import { alpha, type Pen } from 'glyde'
import { form, INK, oval, patch, plate, stroke, tone, type Hex } from './brush'
import type { Rig } from './puppet'

/** Eyes that look cross, and the same ones shut. */
const glare = (g: Pen, x: number, y: number, r: number, white: Hex, iris: Hex = INK): void => {
  oval(g, x, y, r, r * 1.15, white, white, 3); oval(g, x + r * 0.3, y + r * 0.15, r * 0.5, r * 0.72, iris, INK); oval(g, x + r * 0.05, y - r * 0.4, r * 0.22, r * 0.22, '#ffffff')
}

const GREEN = '#5fd07a'
const slime: Rig = {
  reach: 70, unit: 0.52, size: 34, top: 36, wide: 50,
  parts: [
    { name: 'body', at: [0, 0], draw: (g) => {
      form(g, [0, -64, 16, -58, 30, -44, 42, -24, 49, -8, 44, 1, 28, 0, 14, 3, 0, 0, -16, 3, -32, 0, -45, 1, -49, -9, -41, -26, -29, -45, -14, -59], '#a6f4a2', '#1f8f68')
      patch(g, [0, -52, 20, -42, 32, -22, 30, -8, 10, -4, -14, -5, -31, -9, -31, -24, -18, -43], alpha('#167a5e', 0.42))
      // It had an adventurer for lunch.
      g.at({ x: -16, y: -22, rotation: -0.5 }, (g) => { g.rect(0, 0, 22, 4, alpha('#e9f6dd', 0.75), { radius: 2 }); for (const x of [-11, 11]) for (const y of [-2.4, 2.4]) g.circle(x, y, 3.4, alpha('#e9f6dd', 0.75)) })
      for (const [x, y, r] of [[4, -12, 2.6], [-24, -38, 2], [30, -16, 3], [-34, -12, 2.4]]) { g.circle(x, y, r, alpha('#d9ffd2', 0.6)); g.circle(x, y + 0.6, r * 0.6, alpha('#2c9a70', 0.5)) }
      patch(g, [-19, -46, -8, -56, -2, -55, -12, -45, -20, -35], alpha('#ffffff', 0.85)); oval(g, -24, -30, 2.6, 3.6, alpha('#ffffff', 0.8))
      stroke(g, [38, -26, 43, -12, 40, -4], alpha('#e4ffd4', 0.7), 2.6)
    } },
    { name: 'eyes', on: 'body', at: [14, -30], eyes: 'open', draw: (g) => {
      glare(g, -9, 0, 7, '#ffffff'); glare(g, 11, 0, 7, '#ffffff')
      stroke(g, [-17, -11, -8, -9, -2, -5], INK, 3.4); stroke(g, [18, -11, 12, -9, 6, -5], INK, 3.4)
      form(g, [-8, 13, 2, 11, 13, 13, 9, 20, 1, 22, -5, 19], '#143f3a', '#7a2f4a', 2.6); plate(g, [-4, 12.6, 0, 12, -2, 16.5], '#ffffff', '#ffffff', 0); plate(g, [6, 12, 10, 12.8, 8, 16.5], '#ffffff', '#ffffff', 0)
    } },
    { name: 'lids', on: 'body', at: [14, -30], eyes: 'shut', draw: (g) => {
      for (const s of [-1, 1]) g.line([1 + s * 16, -6, 1 + s * 6, 0, 1 + s * 16, 6], INK, { width: 3.6 })
      form(g, [-5, 14, 2, 11, 9, 14, 2, 20], '#143f3a', '#143f3a', 2.6)
    } },
  ],
  poses: { step: { tall: 0.06 }, ready: { tall: -0.32 }, strike: { tall: 0.3, x: 12, y: -10, body: 0.12 }, hurt: { tall: -0.26, x: -8, body: -0.1 }, cheer: {} },
  live: (t, pose) => {
    if (pose === 'step') { const s = Math.abs(Math.sin(t * 9)); return { y: -s * 16, tall: s * 0.16 - 0.08 } }
    return pose === 'strike' ? {} : { tall: Math.sin(t * 3.4) * 0.05, eyes: Math.sin(t * 1.7) * 0.05 }
  },
}

const DUSK = '#8f5cc0'
const wing = (s: number, shade: number) => (g: Pen): void => {
  const at = (p: number[]) => p.map((v, i) => (i % 2 ? v : v * s))
  plate(g, at([0, 2, 6, -14, 18, -34, 26, -44, 42, -46, 60, -36, 76, -16, 84, 4, 76, 0, 68, 4, 63, 14, 54, 6, 44, 6, 38, 18, 28, 9, 18, 9, 8, 18]), tone('#6a3f98', shade), tone('#30205c', shade))
  for (const p of [[26, -44, 60, -26, 84, 4], [26, -44, 50, -18, 63, 14], [26, -44, 34, -12, 38, 18]]) stroke(g, at(p), tone('#a878d8', shade), 2.6)
  stroke(g, at([0, 2, 6, -14, 18, -34, 26, -44]), INK, 8.6); stroke(g, at([0, 2, 6, -14, 18, -34, 26, -44]), tone(DUSK, shade), 5)
  plate(g, at([24, -44, 22, -55, 30, -46]), '#f0e2c8', '#b99c86', 2.6)
}
const bat: Rig = {
  reach: 90, unit: 0.46, size: 48, top: 50, wide: 34,
  parts: [
    { name: 'wingB', on: 'body', at: [-12, -8], draw: wing(-1, -0.18) },
    { name: 'feet', on: 'body', at: [0, 16], draw: (g) => { for (const x of [-7, 7]) { stroke(g, [x, -2, x + 1, 8], INK, 7); stroke(g, [x, -2, x + 1, 8], '#6a3f98', 3.4); plate(g, [x - 4, 7, x + 6, 7, x + 4, 14, x + 1, 10, x - 2, 14], '#f0e2c8', '#b99c86', 2.4) } } },
    { name: 'body', at: [0, -56], draw: (g) => {
      plate(g, [-18, -12, -25, -44, -4, -22], DUSK, '#4a2c7c'); plate(g, [6, -22, 24, -46, 21, -12], DUSK, '#4a2c7c')
      plate(g, [-16, -18, -21, -36, -8, -22], '#e58ab0', '#8a3f78', 0); plate(g, [10, -21, 21, -37, 18, -16], '#e58ab0', '#8a3f78', 0)
      form(g, [0, -24, 14, -20, 23, -8, 21, 8, 12, 20, 0, 23, -13, 20, -22, 8, -23, -8, -14, -20], '#a874da', '#4d2d80')
      // Fur
      plate(g, [-13, 4, -8, 10, -5, 5, 0, 12, 5, 5, 9, 11, 14, 4, 12, 17, 0, 22, -12, 17], '#e0c2f4', '#a07ac4', 0)
      stroke(g, [-18, -8, -12, -17, -3, -20], '#d3aef4', 2.8)
    } },
    { name: 'wingF', on: 'body', at: [13, -8], draw: wing(1, 0) },
    { name: 'eyes', on: 'body', at: [3, -6], eyes: 'open', draw: (g) => {
      glare(g, -8, 0, 5.8, '#ffe466', '#c0392b'); glare(g, 8, 0, 5.8, '#ffe466', '#c0392b')
      stroke(g, [-16, -9, -7, -7, -2, -3], INK, 3.2); stroke(g, [16, -9, 7, -7, 2, -3], INK, 3.2)
      form(g, [-8, 9, 0, 8, 9, 9, 5, 15, -4, 15], '#3a1236', '#8a2f4a', 2.4); plate(g, [-6, 9, -2, 8.6, -4, 16], '#ffffff', '#ffffff', 0); plate(g, [3, 8.6, 7, 9, 5, 16], '#ffffff', '#ffffff', 0)
    } },
    { name: 'lids', on: 'body', at: [3, -6], eyes: 'shut', draw: (g) => { for (const s of [-1, 1]) g.line([s * 14, -4, s * 5, 0, s * 14, 4], INK, { width: 3.2 }); form(g, [-5, 10, 0, 8, 6, 10, 0, 16], '#3a1236', '#3a1236', 2.4) } },
  ],
  poses: { ready: { x: -10, y: -14, body: -0.2 }, strike: { x: 16, y: 12, body: 0.4 }, hurt: { x: -12, y: 6, body: -0.4 }, step: { body: 0.12 }, cheer: {} },
  live: (t, pose) => { const f = Math.sin(t * (pose === 'step' ? 20 : 11)), w = pose === 'hurt' ? 0.7 : f * 0.55; return { wingF: w, wingB: -w, y: f * 3.5 + Math.sin(t * 2.1) * 4, feet: f * 0.12 } },
}

const STONE = '#a19db2'
/** A boulder: corners, a lit top and a crack or two. */
function boulder(g: Pen, p: number[], shade: number, cracks: number[][] = []): void {
  plate(g, p, tone(STONE, shade + 0.12), tone('#5c5872', shade))
  let left = 0, top = 0
  for (let i = 0; i < p.length; i += 2) { left = Math.min(left, p[i]); top = Math.min(top, p[i + 1]) }
  g.polygon(p.map((v, i) => (i % 2 ? top + (v - top) * 0.52 + 2.5 : left + (v - left) * 0.7 + 3)), alpha('#ffffff', 0.16), { to: alpha('#ffffff', 0.02) })
  for (const c of cracks) g.line(c, tone('#4a465e', shade), { width: 2 })
}
const moss = (g: Pen, p: number[]): void => { form(g, p, '#8fc65a', '#3f7a48', 3.4) }
const fist = (shade: number) => (g: Pen): void => {
  boulder(g, [-9, -8, 7, -10, 13, 2, 10, 20, -4, 22, -12, 10], shade - 0.1)
  boulder(g, [-14, 20, -2, 15, 13, 18, 20, 30, 17, 44, 2, 50, -14, 45, -19, 32], shade, [[-6, 48, -4, 40, -7, 36], [6, 49, 7, 41], [2, 18, 5, 26, 1, 30]])
}
const golem: Rig = {
  reach: 80, unit: 0.62, size: 64, top: 72, wide: 66,
  parts: [
    { name: 'armB', on: 'torso', at: [-32, -26], draw: fist(-0.22) },
    { name: 'legB', at: [-15, -26], draw: (g) => boulder(g, [-12, -6, 10, -8, 14, 8, 17, 26, -15, 26, -14, 8], -0.24) },
    { name: 'legF', at: [15, -26], draw: (g) => boulder(g, [-12, -8, 12, -6, 15, 10, 19, 26, -15, 26, -14, 8], -0.06, [[4, -4, 7, 6, 3, 12]]) },
    { name: 'torso', at: [0, -28], draw: (g) => {
      boulder(g, [-20, 6, -36, -10, -38, -34, -24, -52, 4, -58, 28, -50, 40, -32, 36, -8, 20, 8], 0, [[-30, -18, -20, -22, -16, -14], [26, -44, 20, -34, 26, -28], [-6, 6, -2, -4, -8, -8]])
      // What keeps it going
      for (const [x, y, r] of [[4, -24, 11], [4, -24, 7.4]]) g.line([x, y - r, x + r, y, x, y + r, x - r, y], r > 8 ? INK : '#7ff0ff', { width: r > 8 ? 6 : 3, closed: true })
      g.circle(4, -24, 3, '#e4fdff')
      moss(g, [-38, -30, -34, -46, -20, -56, 2, -61, 14, -57, 8, -50, 2, -53, -4, -44, -12, -50, -18, -38, -26, -44, -30, -32])
      form(g, [-27, -52, -26, -62, -22, -62, -21, -53], '#f0e4cc', '#c0a890', 2.8); form(g, [-33, -60, -24, -70, -14, -61, -24, -58], '#e0584a', '#9a2f40', 3); g.circle(-26, -64, 1.7, '#ffffff'); g.circle(-20, -62, 1.3, '#ffffff')
    } },
    { name: 'head', on: 'torso', at: [14, -48], draw: (g) => {
      boulder(g, [-16, 8, -20, -8, -12, -24, 8, -28, 23, -18, 26, 0, 16, 11], 0.05, [[-12, -14, -6, -10, -9, -4]])
      plate(g, [-9, -12, 24, -13, 24, -2, -8, -1], '#28243c', '#28243c', 0)
      moss(g, [-20, -10, -18, -26, 0, -34, 16, -30, 24, -20, 16, -20, 10, -23, 6, -16, -2, -23, -8, -14, -14, -18])
      stroke(g, [2, 5, 10, 6, 17, 4], '#3a364e', 2.6)
    } },
    { name: 'eyes', on: 'head', at: [0, 0], eyes: 'open', draw: (g) => { for (const x of [2, 16]) { oval(g, x, -7, 4, 3.6, '#b9fbff', '#4fd8f0'); oval(g, x + 1, -7, 1.7, 1.9, '#ffffff') } } },
    { name: 'lids', on: 'head', at: [0, 0], eyes: 'shut', draw: (g) => { for (const x of [2, 16]) g.line([x - 4, -6, x + 4, -6], '#3f8fa8', { width: 2.4 }) } },
    { name: 'armF', on: 'torso', at: [35, -26], draw: fist(0.02) },
  ],
  lights: [{ on: 'head', x: 9, y: -7, radius: 20, color: '#6fe8ff' }, { on: 'torso', x: 4, y: -24, radius: 20, color: '#6fe8ff' }],
  stance: { armF: -0.08, armB: 0.08 },
  poses: { ready: { armF: -2.7, armB: 2.5, torso: -0.1, y: 1 }, strike: { armF: -0.95, armB: -0.5, torso: 0.24, x: 10, legF: -0.3 }, hurt: { torso: -0.2, armF: 0.4, armB: 0.6, x: -8, head: -0.15 }, step: { torso: 0.05 }, cheer: {} },
  live: (t, pose) => {
    if (pose === 'step') { const s = Math.sin(t * 9); return { legF: s * 0.32, legB: -s * 0.32, armF: -s * 0.3, armB: s * 0.3, torso: s * 0.05, y: -Math.abs(s) * 2.5 } }
    const b = Math.sin(t * 1.6)
    return { torso: b * 0.012, y: b * 0.4, head: Math.sin(t * 0.8) * 0.05, armF: b * 0.04, armB: -b * 0.04 }
  },
}

const SCALE = '#d24a40', DEEP = '#6e1f3e', HORN = '#f2d9a2', FIRE = '#ff8a3a'
const leg = (shade: number) => (g: Pen): void => {
  form(g, [-22, -8, -4, -24, 18, -16, 25, 4, 14, 18, 14, 34, -8, 36, -10, 22, -22, 12], tone(SCALE, shade), tone('#7e2440', shade))
  form(g, [-12, 32, 8, 29, 24, 36, 31, 46, -14, 46], tone(SCALE, shade - 0.05), tone('#7e2440', shade))
  for (const x of [8, 18, 28]) plate(g, [x - 5, 41, x + 2, 40, x + 7, 48, x - 5, 47], HORN, '#b58a5a', 2.4)
  stroke(g, [-12, -10, 0, -17, 12, -12], tone('#f59066', shade), 3); stroke(g, [-6, 4, 2, 8, 10, 5], tone('#8a2a42', shade), 2)
}
const sail = (shade: number) => (g: Pen): void => {
  plate(g, [4, 6, -4, -30, -14, -66, -26, -98, -50, -104, -76, -96, -104, -76, -92, -72, -86, -62, -98, -36, -82, -38, -72, -30, -76, -6, -58, -14, -46, -8, -38, 12, -22, 4], tone('#b23a52', shade), tone('#4c1a44', shade))
  for (const p of [[-26, -98, -66, -88, -104, -76], [-26, -98, -66, -66, -98, -36], [-26, -98, -56, -48, -76, -6], [-26, -98, -38, -40, -38, 12]]) { stroke(g, p, tone(DEEP, shade), 6); stroke(g, p, tone(SCALE, shade), 3) }
  stroke(g, [4, 6, -4, -30, -14, -66, -26, -98], INK, 14); stroke(g, [4, 6, -4, -30, -14, -66, -26, -98], tone(SCALE, shade), 9); stroke(g, [1, 0, -7, -30, -17, -66], tone('#f59066', shade), 2.6)
  plate(g, [-30, -96, -26, -114, -20, -96], HORN, '#b58a5a', 3.4)
}
const wyrm: Rig = {
  reach: 116, unit: 0.6, size: 108, top: 128, wide: 84,
  parts: [
    { name: 'wingB', on: 'body', at: [18, -38], draw: sail(-0.28) },
    { name: 'tail', on: 'body', at: [-30, 6], draw: (g) => {
      for (const [x, y, r] of [[-24, -14, 0.1], [-46, -5, 0.2], [-68, -10, 0.7]]) g.at({ x, y, rotation: -r }, (g) => plate(g, [-7, 2, 0, -12, 7, 2], HORN, '#b58a5a', 3.4))
      form(g, [8, -20, -20, -14, -46, -4, -68, -10, -80, -30, -80, -50, -90, -50, -94, -28, -82, 2, -54, 16, -24, 18, 6, 18], SCALE, '#7e2440')
      stroke(g, [4, -14, -22, -8, -46, 2, -70, -4], '#f59066', 3)
      plate(g, [-85, -46, -104, -58, -88, -88, -70, -60], FIRE, '#c23a2e'); plate(g, [-87, -54, -88, -78, -78, -60], '#ffd25a', FIRE, 0)
    } },
    { name: 'legB', on: 'body', at: [24, 16], draw: leg(-0.26) },
    { name: 'armB', on: 'body', at: [40, -8], draw: (g) => { form(g, [-6, -6, 6, -6, 12, 8, 24, 14, 22, 22, 8, 19, -4, 10], tone(SCALE, -0.28)); for (const y of [13, 18, 22]) plate(g, [21, y - 3, 31, y + 1, 21, y + 2], HORN, '#b58a5a', 2.2) } },
    { name: 'body', at: [-8, -62], draw: (g) => {
      for (const [x, y, r] of [[-30, -30, -0.7], [-14, -42, -0.35], [4, -48, -0.1], [22, -47, 0.2]]) g.at({ x, y, rotation: r }, (g) => plate(g, [-8, 4, 0, -12, 8, 4], HORN, '#b58a5a', 3.4))
      form(g, [-40, 10, -42, -14, -26, -36, 4, -47, 32, -44, 48, -26, 50, 0, 38, 22, 14, 33, -14, 31], SCALE, '#7e2440')
      patch(g, [34, -40, 47, -24, 48, 0, 36, 21, 14, 31, 4, 28, 20, 12, 26, -10, 24, -34], '#ffd98e', '#c98a4e')
      for (const p of [[26, -30, 36, -27, 46, -25], [27, -16, 38, -12, 48, -11], [24, -2, 36, 3, 46, 2], [18, 11, 28, 17, 37, 17]]) stroke(g, p, '#b3713e', 2.4)
      stroke(g, [-34, -14, -22, -30, 2, -40, 18, -40], '#f59066', 3.6)
      for (const [x, y] of [[-24, -14], [-10, -22], [6, -26], [-14, -4], [2, -8], [-26, 4], [12, -14]]) stroke(g, [x - 5, y - 1, x, y + 3, x + 5, y - 1], '#93304a', 2.2)
    } },
    { name: 'neck', on: 'body', at: [34, -30], draw: (g) => {
      for (const [x, y] of [[-11, -20], [-5, -38]]) g.at({ x, y, rotation: -0.9 }, (g) => plate(g, [-7, 3, 0, -11, 7, 3], HORN, '#b58a5a', 3.4))
      form(g, [-20, 8, -13, -16, -2, -44, 20, -50, 26, -34, 19, -10, 17, 12, -2, 18], SCALE, '#a83648')
      patch(g, [21, -46, 25, -34, 18, -10, 15, 10, 5, 13, 10, -14], '#ffd98e', '#e0a55e'); for (const y of [-34, -22, -10, 2]) stroke(g, [10 - y * 0.1, y, 20 - y * 0.12, y + 2], '#b3713e', 2.2)
      stroke(g, [-12, 2, -7, -18, 3, -38], '#f59066', 3)
    } },
    { name: 'jaw', on: 'head', at: [4, 2], draw: (g) => {
      form(g, [-10, -4, 10, -2, 48, -2, 52, 4, 42, 11, 18, 15, -6, 10], '#a83648', DEEP); patch(g, [8, 0, 46, 0, 40, 5, 16, 7], '#ff9a86', '#c2405a')
      for (const x of [22, 33, 43]) plate(g, [x - 3, 0, x, -8, x + 3, 0], '#fff6e0', '#d9c4a0', 1.8)
    } },
    { name: 'head', on: 'neck', at: [12, -44], draw: (g) => {
      plate(g, [-4, -20, -24, -30, -52, -30, -34, -22, -14, -8], HORN, '#a87a50'); plate(g, [6, -24, -8, -42, -34, -52, -20, -36, -4, -18], tone(HORN, 0.2), '#b58a5a')
      for (const x of [-40, -31, -22]) stroke(g, [x, -31, x + 3, -24], '#b58a5a', 2)
      plate(g, [-10, 2, -30, 4, -18, -4, -30, -8, -12, -12], '#b23a52', DEEP, 3.4)
      form(g, [-14, 6, -16, -12, -4, -25, 12, -26, 26, -19, 48, -16, 60, -9, 60, 1, 50, 5, 24, 4, 8, 9], SCALE, '#96304a')
      for (const x of [27, 37, 47, 55]) plate(g, [x - 3.4, 3, x + 3.4, 3, x, 12], '#fff6e0', '#d9c4a0', 1.8)
      stroke(g, [18, 3, 34, 0, 50, 3, 58, 0], DEEP, 2.2); oval(g, 53, -8, 2.8, 2, INK); stroke(g, [48, -12, 53, -13, 57, -10], '#f59066', 2)
      stroke(g, [-6, -20, 8, -23, 20, -19], '#f59066', 3); plate(g, [6, -14, 20, -18, 25, -13, 14, -10], DEEP, DEEP, 0)
    } },
    { name: 'eyes', on: 'head', at: [15, -9], eyes: 'open', draw: (g) => { form(g, [-8, -2, 0, -5, 8, -2, 3, 4, -4, 4], '#ffe66b', '#ffb03a', 2.4); oval(g, 1.6, -0.4, 1.4, 4, INK); g.line([-10, -5, 9, -4], INK, { width: 3.4 }) } },
    { name: 'lids', on: 'head', at: [15, -9], eyes: 'shut', draw: (g) => { stroke(g, [-8, -1, 0, 2, 8, -2], INK, 3) } },
    { name: 'legF', on: 'body', at: [-10, 16], draw: leg(0) },
    { name: 'armF', on: 'body', at: [30, -4], draw: (g) => { form(g, [-8, -8, 6, -8, 12, 6, 26, 12, 26, 22, 8, 21, -6, 11], SCALE, '#93304a'); for (const y of [12, 18, 23]) plate(g, [24, y - 3, 36, y + 2, 24, y + 2.4], HORN, '#b58a5a', 2.4) } },
    { name: 'wingF', on: 'body', at: [-2, -36], draw: sail(0) },
  ],
  lights: [{ on: 'head', x: 15, y: -9, radius: 13, color: '#ffb03a' }, { on: 'tail', x: -86, y: -66, radius: 34, color: FIRE }, { on: 'head', x: 52, y: 10, radius: 42, color: FIRE, pose: 'strike' }, { on: 'neck', x: 14, y: -14, radius: 46, color: FIRE, pose: 'ready' }],
  stance: { wingB: 0.5, jaw: 0.04 },
  poses: {
    ready: { neck: -0.4, head: 0.1, wingF: 0.35, wingB: 0.85, x: -8, armF: -0.5, armB: -0.5, tail: 0.12 },
    strike: { neck: 0.42, head: -0.3, jaw: 0.55, wingF: -0.3, wingB: 0.2, x: 12, armF: 0.4, armB: 0.3, tail: -0.12 },
    hurt: { neck: -0.5, head: -0.2, jaw: 0.4, wingF: 0.5, wingB: 0.9, x: -9 },
    step: { wingF: 0.2, wingB: 0.7 }, cheer: { neck: -0.2, head: -0.35, jaw: 0.5 },
  },
  live: (t, pose) => {
    const b = Math.sin(t * 1.9), f = pose === 'step' ? Math.sin(t * 13) * 0.35 : b * 0.07
    return { neck: Math.sin(t * 1.9 - 0.8) * 0.045, head: -Math.sin(t * 1.9 - 0.8) * 0.045 + Math.sin(t * 0.7) * 0.03, wingF: f, wingB: f, tail: Math.sin(t * 1.3) * 0.09, jaw: Math.max(0, Math.sin(t * 0.9)) * 0.1, armF: b * 0.06, armB: -b * 0.06, y: pose === 'step' ? -10 - Math.sin(t * 13) * 4 : 0 }
  },
}
export const foeRigs = { slime, bat, golem, wyrm }
