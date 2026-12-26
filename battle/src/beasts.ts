// The two that come when they are called. They face left.

import { alpha, type Pen } from 'glyde'
import { form, INK, oval, patch, plate, stroke, tone } from './brush'
import type { Rig } from './puppet'

const ICE = '#a6e0f8', FROST = '#eefcff', COLD = '#3f74b8'
const leg = (shade: number, hind: boolean) => (g: Pen): void => {
  form(g, hind ? [-10, -10, 10, -12, 14, 4, 8, 18, 9, 32, 5, 50, -3, 50, 0, 32, -4, 18, -10, 6] : [-8, -8, 8, -8, 8, 8, 4, 24, 3, 50, -5, 50, -5, 24, -9, 8], tone(ICE, shade), tone(COLD, shade))
  form(g, [-5, 34, 5, 33, 7, 40, 5, 46, -7, 46, -8, 40], FROST, '#b4dcf2', 3); plate(g, [-7, 47, 5, 47, 6, 56, -9, 56], '#2f4f8f', '#1f2f66', 3)
}
const antler = (g: Pen, s: number): void => {
  for (const p of [[0, 0, 8, -18, 6, -38, 14, -58], [7, -22, -8, -34, -12, -48], [6, -38, 22, -46, 28, -60], [9, -14, 24, -22, 32, -34]]) { stroke(g, p, '#2b4f8c', 8 * s); stroke(g, p, s > 0.9 ? '#ffffff' : '#c4e8fa', 4.4 * s) }
}
const stag: Rig = {
  reach: 84, unit: 0.86, size: 170, top: 170, wide: 0,
  parts: [
    { name: 'tail', on: 'body', at: [40, -8], draw: (g) => plate(g, [-4, 6, 6, -10, 26, -20, 20, -8, 30, -4, 18, 4, 20, 14, 4, 12], FROST, '#8fcdee') },
    { name: 'legB1', on: 'body', at: [-24, 8], draw: leg(-0.25, false) }, { name: 'legB2', on: 'body', at: [36, 4], draw: leg(-0.25, true) },
    { name: 'body', at: [0, -66], draw: (g) => {
      form(g, [-40, -10, -28, -22, 0, -20, 24, -26, 42, -18, 48, 0, 38, 14, 12, 14, -12, 20, -34, 16, -42, 4], ICE, COLD)
      patch(g, [-26, -17, 0, -15, 24, -21, 38, -14, 20, -10, -6, -6, -28, -6], alpha('#ffffff', 0.7))
      for (const [x, y] of [[12, -4], [22, 2], [30, -6], [4, 4], [18, 8]]) plate(g, [x, y - 3, x + 2.4, y, x, y + 3, x - 2.4, y], '#ffffff', FROST, 0)
    } },
    { name: 'legF2', on: 'body', at: [28, 6], draw: leg(0, true) }, { name: 'legF1', on: 'body', at: [-32, 8], draw: leg(0, false) },
    { name: 'neck', on: 'body', at: [-32, -8], draw: (g) => {
      form(g, [-12, 18, -20, 0, -22, -22, -14, -44, 2, -44, 8, -26, 18, -6, 14, 14, 0, 26], ICE, '#5f9fd4')
      // A mane of rime
      plate(g, [-22, -14, -28, 2, -20, 2, -22, 18, -12, 14, -10, 32, -2, 20, 6, 30, 8, 14, 16, 12, 8, -2, 0, -20], '#ffffff', '#a9dcf4', 3.6); stroke(g, [-14, -6, -14, 8], '#9fd0ee', 2); stroke(g, [-4, -4, -3, 14], '#9fd0ee', 2)
    } },
    { name: 'head', on: 'neck', at: [-6, -42], draw: (g) => {
      g.at({ x: 2, y: -14, scale: 0.92 }, (g) => antler(g, 0.86)); form(g, [6, -10, 20, -20, 26, -14, 16, -4], ICE, COLD, 3.6)
      form(g, [10, 8, 12, -8, 2, -17, -12, -14, -24, -4, -38, 4, -40, 12, -30, 16, -14, 14, 0, 14], FROST, '#7fbfe6')
      patch(g, [-39, 7, -32, 4, -29, 10, -34, 15, -39, 12], '#4a7cb8'); stroke(g, [-34, 13, -24, 11], '#4a7cb8', 2)
      g.at({ x: -5, y: -15 }, (g) => antler(g, 1))
    } },
    { name: 'eyes', on: 'head', at: [-10, -3], eyes: 'open', draw: (g) => { oval(g, 0, 0, 3.4, 4, '#153a7a', '#3fb8ff', 2); oval(g, -1, -1.6, 1.2, 1.2, '#ffffff') } },
    { name: 'lids', on: 'head', at: [-10, -3], eyes: 'shut', draw: (g) => stroke(g, [-4, 0, 0, 2, 4, 0], '#153a7a', 2.6) },
  ],
  lights: [{ on: 'head', x: -10, y: -3, radius: 14, color: '#7fdcff' }, { on: 'body', x: 0, y: 0, radius: 82, color: '#4fa8ff' }, { on: 'head', x: 0, y: -44, radius: 60, color: '#bfeeff', pose: 'strike' }],
  poses: { ready: { body: 0.2, neck: 0.12, legF1: 0.6, legB1: 0.9, y: 4 }, strike: { body: 0.05, neck: -0.62, head: -0.3, legF1: 0.5, legB1: 0.8, legF2: -0.5, legB2: -0.35, x: -14 } },
  live: (t) => ({ neck: Math.sin(t * 1.8) * 0.04, head: Math.sin(t * 1.8 + 1) * 0.04, tail: Math.sin(t * 5) * 0.12, y: Math.sin(t * 1.8) * 0.8 }),
}

const NIGHT = '#6470d0', ABYSS = '#262560', LAMP = '#ffd86a'
const whale: Rig = {
  reach: 92, unit: 0.94, size: 170, top: 170, wide: 0,
  parts: [
    { name: 'tail', on: 'body', at: [54, 0], draw: (g) => {
      form(g, [-14, -20, 8, -12, 26, -14, 38, -34, 58, -44, 54, -24, 44, -10, 56, 4, 58, 20, 38, 12, 24, 2, 4, 12, -14, 20], NIGHT, ABYSS)
      stroke(g, [36, -28, 48, -36, 54, -38], '#a4aef4', 2.6); stroke(g, [30, -6, 42, -14], '#3a3c86', 2.4); stroke(g, [30, -4, 44, 8], '#3a3c86', 2.4)
    } },
    { name: 'finB', on: 'body', at: [-14, 24], draw: (g) => form(g, [-10, -6, 8, -6, 16, 12, 14, 32, 2, 24, -8, 8], '#3a3c86', '#1f1c4a') },
    { name: 'body', at: [0, -62], draw: (g) => {
      form(g, [-78, 8, -76, -14, -58, -34, -26, -42, 10, -38, 40, -24, 60, -14, 62, 10, 40, 24, 8, 36, -30, 40, -62, 32], NIGHT, ABYSS)
      patch(g, [-78, 10, -56, 13, -30, 14, -2, 18, 30, 22, 10, 34, -30, 38, -60, 31], '#fff0c4', '#c9a878')
      for (let i = 0; i < 6; i++) stroke(g, [-66 + i * 13, 16, -58 + i * 13, 24, -52 + i * 13, 34 - i], '#c39a66', 2.2)
      stroke(g, [-78, 9, -58, 12, -38, 11, -28, 6], INK, 3); patch(g, [-58, -28, -28, -36, 8, -32, 34, -20, 6, -24, -30, -28, -58, -20], alpha('#c4ccff', 0.55))
      // The sky on its back
      const stars = [[-22, -20], [-4, -26], [12, -14], [28, -10], [2, -8], [40, 0], [20, 4]]
      g.line([-22, -20, -4, -26, 12, -14, 28, -10, 40, 0], alpha('#ffe9a8', 0.5), { width: 1.4 }); g.line([12, -14, 2, -8, 20, 4], alpha('#ffe9a8', 0.5), { width: 1.4 })
      stars.forEach(([x, y], i) => { const r = 3 + i % 3; plate(g, [x, y - r, x + r * 0.3, y - r * 0.3, x + r, y, x + r * 0.3, y + r * 0.3, x, y + r, x - r * 0.3, y + r * 0.3, x - r, y, x - r * 0.3, y - r * 0.3], '#fff2c0', LAMP, 0) })
      patch(g, [-60, 2, -52, -1, -50, 4, -56, 7], alpha('#ff9ab0', 0.5))
    } },
    { name: 'eyes', on: 'body', at: [-56, -4], eyes: 'open', draw: (g) => { oval(g, 0, 0, 5, 5.6, '#ffffff', '#ffffff', 2.4); oval(g, -1.2, 0.4, 3.4, 4.4, INK, '#4a3fa8'); oval(g, -2.4, -1.6, 1.3, 1.3, '#ffffff'); stroke(g, [-7, -7, 0, -9, 7, -6], ABYSS, 2.6) } },
    { name: 'lids', on: 'body', at: [-56, -4], eyes: 'shut', draw: (g) => stroke(g, [-6, 0, 0, 3, 6, 0], INK, 3) },
    { name: 'rod', on: 'body', at: [-44, -36], draw: (g) => {
      stroke(g, [4, 4, -2, -20, -16, -34, -30, -34], INK, 8); stroke(g, [4, 4, -2, -20, -16, -34, -30, -34], '#8a90e4', 4.4); g.line([-30, -34, -30, -25], INK, { width: 3 })
      plate(g, [-38, -26, -22, -26, -20, -21, -40, -21], '#c9964a', '#8a5a34', 3.4); form(g, [-37, -20, -23, -20, -20, -10, -24, 0, -36, 0, -40, -10], '#fff8d8', LAMP, 3.6); plate(g, [-37, 0, -23, 0, -26, 5, -34, 5], '#c9964a', '#8a5a34', 3.4); g.line([-30, -20, -30, 0], '#d99a3a', { width: 1.8 })
    } },
    { name: 'finF', on: 'body', at: [-4, 24], draw: (g) => { form(g, [-14, -8, 10, -8, 26, 10, 34, 38, 24, 40, 6, 26, -10, 10], NIGHT, ABYSS); stroke(g, [-6, -2, 10, 10, 22, 28], '#a4aef4', 2.4) } },
  ],
  lights: [{ on: 'rod', x: -30, y: -10, radius: 52, color: LAMP }, { on: 'rod', x: -30, y: -10, radius: 90, color: '#fff2c0', pose: 'strike' }],
  poses: { ready: { body: 0.16, tail: 0.3, rod: 0.2, y: -8 }, strike: { body: -0.18, tail: -0.35, rod: -0.35, finF: -0.5, finB: -0.4, x: -14, y: 4 } },
  live: (t) => ({ body: Math.sin(t * 1.3) * 0.03, tail: Math.sin(t * 1.9) * 0.14, finF: Math.sin(t * 1.9 + 1) * 0.2, finB: Math.sin(t * 1.9 + 0.6) * 0.2, rod: Math.sin(t * 1.5) * 0.08, y: Math.sin(t * 1.3) * 5 - 10 }),
}
export const beastRigs = { stag, whale }
