// The party. They face left, stand on 0, 0 and are about 100 high.

import { alpha, type Pen } from 'glyde'
import { form, INK, oval, patch, plate, stroke, tone, type Hex } from './brush'
import type { Part, Rig } from './puppet'

export const SKIN = '#f4c8a4', STEEL = '#cfdbea', GOLD = '#ecc458', LEATHER = '#7a4d34'

const face = (g: Pen): void => {
  form(g, [-3, -36, -14, -32, -19, -20, -18, -10, -12, -2, -3, 1, 8, -3, 14, -13, 13, -26, 6, -34], SKIN, '#dc9d7a')
  patch(g, [-14, -10, -10, -11, -8, -8, -11, -6, -15, -7], alpha('#e8705a', 0.4))
  stroke(g, [-11.5, -13, -13.5, -9.5, -11, -9], '#b06c50', 1.6)
}
const open = (iris: Hex, brow: Hex) => (g: Pen): void => {
  for (const [x, w] of [[-14.5, 2.5], [-4.5, 3.4]]) {
    oval(g, x, -15.5, w, 4.8, '#ffffff'); oval(g, x - 0.5, -15, w * 0.8, 4.2, INK, iris); oval(g, x - 1, -17, w * 0.32, 1.3, '#ffffff')
    stroke(g, [x - w - 0.6, -19.4, x, -20.8, x + w + 1, -19], INK, 1.8)
  }
  stroke(g, [-18, -24, -15, -25, -12, -23.6], brow, 2.2); stroke(g, [-8.5, -23.8, -4, -25.4, 1, -23.6], brow, 2.2)
  stroke(g, [-12.5, -5, -9.5, -4, -6.5, -5.2], '#8a4038', 1.7)
}
const shut = (brow: Hex) => (g: Pen): void => {
  stroke(g, [-17, -15.5, -14.5, -13.8, -12, -15], INK, 1.8); stroke(g, [-8, -15.5, -4.5, -13.6, -1, -15.5], INK, 1.8)
  stroke(g, [-18, -22, -15, -23.6, -12, -23], brow, 2.2); stroke(g, [-8.5, -23, -4, -24, 1, -21.6], brow, 2.2)
  oval(g, -9.5, -4.6, 2, 1.6, '#8a4038')
}
const eyes = (iris: Hex, brow: Hex): Part[] => [
  { name: 'eyes', on: 'head', at: [0, 0], draw: open(iris, brow), eyes: 'open' }, { name: 'lids', on: 'head', at: [0, 0], draw: shut(brow), eyes: 'shut' },
]

const hand = (g: Pen, x: number, y: number, fill: Hex = SKIN): void => oval(g, x, y, 5, 5, fill, tone(fill, -0.25), 4)

// --------------------------------------------------------------- the knight

const BLUE = '#4676d2', RED = '#c23a44', BROWN = '#8a4f2a'
const boot = (shade: number) => (g: Pen): void => {
  form(g, [-6, -4, 6, -4, 6, 12, 5, 24, -6, 24, -6, 12], tone('#39507e', shade))
  form(g, [-7, 12, 7, 12, 7, 28, 6, 32, -13, 32, -14, 28, -8, 24], tone(STEEL, shade), tone(STEEL, shade - 0.4))
  stroke(g, [-7, 17, 0, 19, 7, 17], tone(STEEL, shade - 0.45), 1.8)
}
const knight: Rig = {
  reach: 64, unit: 0.52, size: 48, top: 58, wide: 34,
  parts: [
    { name: 'cape', on: 'torso', at: [6, -26], draw: (g) => {
      form(g, [-10, -2, 6, -4, 16, 12, 22, 34, 25, 54, 14, 51, 6, 55, -4, 50, -8, 26], RED, '#6e1f3c')
      stroke(g, [4, 6, 9, 28, 12, 47], '#7e2440', 2); stroke(g, [-3, 8, -1, 28, 1, 46], '#8e2a42', 2); stroke(g, [10, 4, 18, 22, 22, 46], '#e4686a', 2)
    } },
    { name: 'armB', on: 'torso', at: [-8, -22], draw: (g) => { form(g, [-5, -4, 5, -4, 6, 10, 4, 22, -4, 22, -6, 10], '#2f4f97'); hand(g, 0, 25, '#93a2b8') } },
    { name: 'legB', at: [7, -32], draw: boot(-0.22) },
    { name: 'legF', at: [-5, -32], draw: boot(0) },
    { name: 'torso', at: [1, -33], draw: (g) => {
      form(g, [-12, -2, 12, -2, 16, 14, 13, 17, 3, 13, 0, 17, -4, 13, -14, 16, -15, 10], BLUE, '#274387')
      form(g, [-8, -29, 8, -29, 15, -20, 14, -6, 11, 1, -11, 1, -15, -8, -14, -21], STEEL, '#7787a4')
      patch(g, [-10, -24, -3, -26, -6, -12, -11, -8], alpha('#ffffff', 0.6))
      stroke(g, [-2, -27, -4, -14, -2, -2], '#62718f', 1.8); stroke(g, [-12, -9, 0, -6, 12, -9], '#62718f', 1.8)
      plate(g, [-13, -1, 13, -1, 13, 4, -13, 4], LEATHER, '#4c2c24', 3.6); plate(g, [-6, -2, 0, -2, 0, 5, -6, 5], GOLD, '#a87a2c', 2.4)
    } },
    { name: 'head', on: 'torso', at: [-1, -28], draw: (g) => {
      form(g, [2, -40, 14, -36, 21, -24, 21, -8, 17, 2, 11, -2, 4, 0, -4, -20], BROWN, '#512a20')
      face(g)
      form(g, [-19, -20, -20, -32, -11, -42, 0, -40, 6, -46, 12, -39, 22, -36, 18, -28, 23, -18, 16, -16, 13, -8, 8, -14, 6, -24, 0, -28, -3, -22, -8, -29, -12, -21, -16, -27], BROWN, '#6b3823')
      stroke(g, [-14, -34, -6, -38, 2, -36], '#c98a4e', 2.4); stroke(g, [8, -37, 14, -33, 16, -26], '#c98a4e', 2)
      stroke(g, [-19, -26, -8, -30, 6, -30, 15, -24], '#d8404a', 3)
    } },
    ...eyes('#4c8fe8', '#5e3220'),
    { name: 'sword', on: 'foreF', at: [0, 16], free: true, draw: (g) => {
      plate(g, [-4, -9, 4, -9, 3.4, -50, 0, -59, -3.4, -50], '#eef5ff', '#93a9c8', 4)
      g.line([0, -11, 0, -52], '#8499bb', { width: 1.6 }); g.line([-2.2, -12, -2, -50], '#ffffff', { width: 1.4 })
      plate(g, [-10, -10, 10, -10, 12, -6, -12, -6], GOLD, '#a87a2c', 3.4)
      plate(g, [-2, -6, 2, -6, 2, 5, -2, 5], LEATHER, LEATHER, 3); oval(g, 0, 7, 2.8, 2.8, RED, '#7a2034', 3)
    } },
    { name: 'foreF', on: 'armF', at: [0, 15], draw: (g) => { form(g, [-5.5, -2, 5.5, -2, 6, 6, 4.5, 13, -4.5, 13, -6, 6], STEEL, '#7f90ae'); hand(g, 0, 16, '#b8c6da') } },
    { name: 'armF', on: 'torso', at: [10, -21], draw: (g) => {
      form(g, [-5, 0, 5, 0, 5.5, 10, 4, 17, -4, 17, -5.5, 10], BLUE, '#2f4f97')
      form(g, [-10, 3, -9, -6, 0, -10, 9, -6, 11, 4, 0, 6], STEEL, '#8293b0'); stroke(g, [-6, -3, 0, -6, 5, -4], '#ffffff', 2); stroke(g, [-9, 2, 0, 4, 10, 3], GOLD, 2)
    } },
  ],
  stance: { armF: 0.35, foreF: 0.95, sword: -0.6, armB: 0.35, legF: 0.12, legB: -0.14, cape: 0.02 },
  poses: {
    step: { armF: 0.1, foreF: 0.9, sword: -1.0, armB: 0.3, torso: -0.14, cape: -0.5 },
    ready: { armF: 2.75, foreF: 0.35, sword: 0.75, armB: 0.95, torso: 0.16, legF: 0.42, legB: -0.3, y: 2, cape: 0.1 },
    strike: { armF: 1.05, foreF: 0.25, sword: -1.95, armB: -0.7, torso: -0.34, head: 0.16, legF: 0.72, legB: -0.62, x: -7, y: 5, cape: -0.75 },
    hurt: { armF: -0.3, foreF: 0.5, sword: -1.9, armB: 1.1, torso: 0.36, head: 0.2, legF: 0.3, legB: 0.1, x: 6, y: 1, cape: 0.2 },
    down: { turn: 1.5, x: 4, y: -9, armF: 0.4, foreF: 0.4, sword: -0.2, armB: -0.3, legF: 0.35, legB: -0.1, cape: -0.1 },
    cheer: { armF: 2.85, foreF: 0.1, sword: 0.12, armB: 0.7, torso: 0.05, head: 0.06, legF: 0.1, legB: -0.1 },
  },
  live: (t, pose) => {
    const breath = Math.sin(t * 2.4)
    if (pose === 'step') { const s = Math.sin(t * 17); return { legF: s * 0.75, legB: -s * 0.75, armB: s * 0.6, y: -Math.abs(s) * 2.5, cape: Math.sin(t * 12) * 0.1 } }
    if (pose === 'down') return {}
    return { torso: breath * 0.015, head: breath * 0.02, armF: breath * 0.04, armB: breath * 0.04, cape: Math.sin(t * 1.9) * 0.05, sword: breath * 0.03, y: pose === 'cheer' ? -Math.abs(Math.sin(t * 5)) * 6 : breath * 0.5 }
  },
}

// ------------------------------------------------------------ the two in robes

interface Robed { main: Hex; dark: Hex; trim: Hex; gem: Hex; wood: Hex }
const sleeve = (c: Robed, shade: number) => (g: Pen): void => {
  hand(g, 0, 22, tone(SKIN, shade) as Hex)
  form(g, [-4, -5, 5, -5, 6, 6, 10, 20, 0, 22, -8, 19, -6, 6], tone(c.main, shade), tone(c.dark, shade)); stroke(g, [-7, 17, 0, 19.5, 8, 17.5], c.trim, 2.6)
}
const robe = (c: Robed) => (g: Pen): void => {
  for (const x of [-7, 7]) form(g, [x - 8, 28, x + 3, 27, x + 5, 33, x - 10, 33], LEATHER, '#40251f')
  form(g, [-11, -4, 11, -4, 15, 10, 21, 29, 10, 32, 0, 29.5, -10, 32, -19, 28, -14, 10], c.main, c.dark)
  stroke(g, [-17, 24, -9, 28, 0, 25.5, 10, 28, 19, 25], c.trim, 3)
  stroke(g, [-5, 2, -8, 13, -9, 23], tone(c.dark, -0.1), 2); stroke(g, [6, 2, 9, 12, 11, 23], tone(c.dark, -0.1), 2); stroke(g, [-10, 0, -13, 12, -15, 21], tone(c.main, 0.3), 2)
}
const chest = (c: Robed) => (g: Pen): void => {
  form(g, [-7, -29, 7, -29, 13, -20, 11, -4, 11, 1, -11, 1, -11, -5, -13, -20], c.main, c.dark)
  patch(g, [-9, -23, -4, -25, -6, -10, -10, -7], alpha('#ffffff', 0.22))
  plate(g, [-11, -3, 11, -3, 11.5, 2.5, -11.5, 2.5], c.trim, tone(c.trim, -0.4), 3.4)
}
const staff = (c: Robed, top: (g: Pen) => void) => (g: Pen): void => {
  g.line([0, -44, 0, 36], INK, { width: 8 }); g.line([0, -44, 0, 36], c.wood, { width: 4, to: tone(c.wood, -0.4) })
  g.line([-0.9, -40, -0.9, 30], tone(c.wood, 0.35), { width: 1.2 }); top(g)
}
const crystal = (c: Robed) => (g: Pen): void => {
  form(g, [-3, -38, -11, -44, -12, -54, -8, -60, -8, -50, -3, -44, 3, -44, 8, -50, 8, -60, 12, -54, 11, -44, 3, -38], c.wood, tone(c.wood, -0.35), 3.6)
  plate(g, [0, -63, 5, -55, 0, -45, -5, -55], tone(c.gem, 0.45), c.gem, 3.4); plate(g, [0, -61, -3.6, -55, 0, -54], '#ffffff', c.gem, 0)
}
const ring = (c: Robed) => (g: Pen): void => {
  g.circle(0, -53, 11.5, INK); g.circle(0, -53, 9.6, c.trim, { to: '#a8793a' }); g.circle(0, -53, 6.6, INK)
  oval(g, 0, -53, 5, 5, tone(c.gem, 0.5), c.gem); oval(g, -1.6, -54.8, 1.6, 1.6, '#ffffff')
  for (const s of [-1, 1]) form(g, [s * 8, -58, s * 14, -66, s * 22, -68, s * 18, -58, s * 11, -52], '#ffffff', '#c9cfe6', 3.2)
}
const robed = (c: Robed, back: (g: Pen) => void, head: (g: Pen) => void, look: Part[], top: (g: Pen) => void): Rig => ({
  reach: 82, unit: 0.52, size: 46, top: 60, wide: 32,
  parts: [
    { name: 'back', on: 'head', at: [6, -12], draw: back },
    { name: 'staff', on: 'armB', at: [0, 22], free: true, draw: staff(c, top) },
    { name: 'armB', on: 'torso', at: [-7, -23], draw: sleeve(c, -0.18) },
    { name: 'skirt', at: [0, -33], draw: robe(c) },
    { name: 'torso', at: [0, -33], draw: chest(c) },
    { name: 'head', on: 'torso', at: [-1, -28], draw: head },
    ...look,
    { name: 'armF', on: 'torso', at: [8, -23], draw: sleeve(c, 0) },
  ],
  lights: [{ on: 'staff', x: 0, y: -54, radius: 26, color: c.gem }, { on: 'staff', x: 0, y: -54, radius: 62, color: c.gem, pose: 'ready' }, { on: 'staff', x: 0, y: -54, radius: 74, color: c.gem, pose: 'strike' }],
  stance: { armB: 1.05, armF: 0.3, staff: -0.05 },
  poses: {
    step: { armB: 0.95, armF: 0.1, staff: -0.35, torso: -0.14, skirt: 0.12, back: -0.3 },
    ready: { armB: 2.05, armF: 1.5, staff: 0.12, torso: 0.1, head: 0.08, y: -3, back: 0.12 },
    strike: { armB: 1.45, armF: -0.5, staff: -0.95, torso: -0.28, head: 0.1, skirt: 0.16, x: -5, y: 1, back: -0.4 },
    hurt: { armB: 1.5, armF: 0.7, staff: 0.35, torso: 0.34, head: 0.2, skirt: -0.08, x: 6, back: 0.2 },
    down: { turn: 1.5, x: 4, y: -10, armB: 0.7, armF: 0.3, staff: -0.2, skirt: 0.06 },
    cheer: { armB: 2.3, armF: -0.35, staff: -0.1, head: 0.08 },
  },
  live: (t, pose) => {
    const breath = Math.sin(t * 2.2)
    if (pose === 'step') { const s = Math.sin(t * 16); return { skirt: s * 0.1, armF: s * 0.4, y: -Math.abs(s) * 2, back: Math.sin(t * 11) * 0.08 } }
    if (pose === 'down') return {}
    return { torso: breath * 0.015, head: breath * 0.025, skirt: Math.sin(t * 1.6) * 0.012, armF: breath * 0.05, armB: breath * 0.03, back: Math.sin(t * 1.8) * 0.06, y: pose === 'cheer' ? -Math.abs(Math.sin(t * 5)) * 6 : pose === 'ready' ? Math.sin(t * 6) - 1 : 0 }
  },
})

const PURPLE: Robed = { main: '#6b48b4', dark: '#37246e', trim: '#f2a94e', gem: '#ff6a3c', wood: '#8d5f3e' }
const SILVER = '#dcdcf0'
const mage = robed(PURPLE, (g) => {
  form(g, [-8, -14, 6, -16, 13, -4, 14, 16, 18, 34, 12, 48, 8, 38, 2, 44, -2, 30, -8, 12], SILVER, '#8b8bbd')
  stroke(g, [4, -8, 7, 12, 10, 34], '#a4a4cf', 2); stroke(g, [-2, -6, 0, 14, 3, 32], '#a4a4cf', 2); stroke(g, [9, -4, 11, 14, 14, 30], '#ffffff', 2)
}, (g) => {
  face(g)
  form(g, [-19, -18, -18, -34, 0, -38, 16, -32, 17, -14, 14, 2, 10, 10, 8, -6, 5, -22, -2, -29, -7, -22, -11, -29, -15, -14, -17, -4], SILVER, '#a7a7d0', 3.6)
  // The hat, and its tip that has seen better days
  form(g, [-14, -34, -9, -50, 0, -66, 12, -74, 24, -70, 29, -60, 20, -64, 13, -60, 15, -46, 17, -31, 0, -37], PURPLE.main, PURPLE.dark)
  stroke(g, [-7, -46, 1, -60, 11, -68], '#a383e4', 2.6); stroke(g, [12, -58, 8, -54, 13, -50], PURPLE.dark, 2)
  form(g, [-30, -26, -22, -35, 0, -42, 20, -37, 31, -25, 18, -31, 0, -35, -18, -31], '#7a56c4', PURPLE.dark)
  stroke(g, [-13, -39, 0, -44.5, 15, -39.5], PURPLE.trim, 5); plate(g, [-8, -47, -3, -48, -2, -40, -7, -39], '#ffe39a', '#c8842e', 2.4)
}, eyes('#e8583a', '#8c86b4'), crystal(PURPLE))

const WHITE: Robed = { main: '#f4f1fb', dark: '#a9a5cf', trim: '#e05a72', gem: '#5fe39a', wood: '#d6b36a' }
const cleric = robed(WHITE, (g) => {
  form(g, [-10, -16, 6, -20, 14, -8, 15, 12, 18, 26, 8, 30, 0, 24, -8, 26], WHITE.main, '#8f8bbd')
  stroke(g, [14, 22, 7, 26, 0, 20], WHITE.trim, 2.6); stroke(g, [4, -10, 8, 6, 9, 18], '#b9b5da', 2)
}, (g) => {
  face(g)
  form(g, [-18, -16, -19, -30, -8, -38, 6, -37, 14, -28, 14, -10, 10, 4, 8, -10, 5, -21, 0, -27, -4, -21, -9, -28, -13, -20], '#f0c052', '#c07f34', 3.6)
  stroke(g, [-13, -30, -5, -34, 3, -32], '#ffe49c', 2.2)
  form(g, [-17, -30, -13, -40, 0, -46, 14, -42, 22, -30, 23, -14, 20, 2, 12, 5, 12, -10, 13, -24, 6, -34, -6, -36], WHITE.main, '#b4b0d6')
  stroke(g, [-14, -33, -5, -38, 7, -36, 15, -24, 14.5, -8, 14, 3], WHITE.trim, 3); stroke(g, [-7, -42, 3, -43, 12, -39], '#ffffff', 2.4)
  plate(g, [-10, -40, -5, -34, -9, -28, -14, -33], '#c8ffe0', WHITE.gem, 3)
}, eyes('#3fae78', '#a8742e'), ring(WHITE))

export const heroRigs = { knight, mage: { ...mage, top: 72 }, cleric }
