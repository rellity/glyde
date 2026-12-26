// Close-ups: the heroes for the cut-ins, and everybody for the turn order.

import { alpha, Canvas, type Pen, type Sheet } from 'glyde'
import { curve, form, INK, oval, patch, plate, stroke, tone, type Hex } from './brush'
import { beastRigs } from './beasts'
import type { Kind } from './data'
import { foeRigs } from './foes'
import { GOLD, heroRigs, SKIN, STEEL } from './heroes'
import type { Rig } from './puppet'

export const rigs: Record<Kind['look'], Rig> = { ...heroRigs, ...foeRigs }
export const beasts = beastRigs

/** One eye of a face that looks to the left. `w` is half its width, the inner corner is on the side of `s`. */
function eye(g: Pen, x: number, y: number, w: number, s: number, iris: Hex, brow: Hex): void {
  const white = curve([x - w, y + 1, x - w * 0.5, y - 9, x + w * 0.4, y - 10, x + w, y - 1, x + w * 0.5, y + 8, x - w * 0.5, y + 8])
  g.polygon(white, '#ffffff', { to: '#dcd8ec' })
  g.mask((g) => g.polygon(white, '#ffffff'), (g) => {
    oval(g, x - w * 0.22, y - 0.5, w * 0.62, 10, INK); oval(g, x - w * 0.22, y, w * 0.52, 8.6, tone(iris, -0.5), tone(iris, 0.35))
    oval(g, x - w * 0.24, y - 0.5, w * 0.24, 4.4, INK); oval(g, x - w * 0.5, y - 4.6, w * 0.2, 2.8, '#ffffff'); oval(g, x + w * 0.1, y + 4.6, w * 0.12, 1.5, alpha('#ffffff', 0.8))
    patch(g, [x - w, y - 11, x + w, y - 12, x + w, y - 6, x - w, y - 5], alpha('#3a2a5c', 0.35))
  })
  stroke(g, [x - w - 1.5, y + 1, x - w * 0.5, y - 9.6, x + w * 0.45, y - 10.8, x + w + 3, y - 2], INK, 4.2); stroke(g, [x - w * 0.5, y + 8.6, x, y + 9.6, x + w * 0.6, y + 8], tone('#a86a50', -0.2), 1.8)
  // Brows down towards the nose: this is the moment it counts.
  stroke(g, s > 0 ? [x - w, y - 21, x, y - 19.5, x + w + 1, y - 15] : [x - w - 2, y - 14.5, x, y - 20.5, x + w + 3, y - 21.5], INK, 7); stroke(g, s > 0 ? [x - w, y - 21, x, y - 19.5, x + w + 1, y - 15] : [x - w - 2, y - 14.5, x, y - 20.5, x + w + 3, y - 21.5], brow, 4)
}
/** About 90 wide around 0, 0, looking to the left. */
function bare(g: Pen, iris: Hex, brow: Hex, mouth: (g: Pen) => void): void {
  form(g, [-8, 26, 22, 20, 26, 62, 34, 74, -14, 74, -8, 60], tone(SKIN, -0.16), '#a86a5c', 5)
  form(g, [-6, -50, -34, -40, -45, -14, -43, 2, -45, 10, -37, 32, -24, 46, -14, 49, 2, 42, 24, 24, 38, 2, 40, -26, 24, -46], SKIN, '#e2a481', 5)
  patch(g, [38, -20, 36, 4, 22, 24, 2, 40, -12, 46, 4, 30, 18, 8, 22, -20], alpha('#b5645a', 0.32))
  form(g, [32, -8, 42, -14, 46, -4, 40, 12, 32, 12], SKIN, '#d0906f', 4); stroke(g, [36, -4, 41, -6, 39, 5], '#b06c50', 2)
  patch(g, [-40, 14, -32, 11, -26, 15, -32, 20, -39, 19], alpha('#f07a6a', 0.4)); patch(g, [0, 14, 10, 11, 18, 14, 10, 20, 2, 19], alpha('#f07a6a', 0.34))
  eye(g, -30.5, -3, 9, 1, iris, brow); eye(g, 7, -3, 13.5, -1, iris, brow)
  stroke(g, [-22, 2, -25.5, 13, -20, 15], '#b06c50', 2.6); patch(g, [-23, 0, -20, 0, -21, 10, -24, 10], alpha('#ffffff', 0.4))
  mouth(g)
}
const strands = (g: Pen, lines: number[][], fill: Hex, width = 3): void => { for (const l of lines) stroke(g, l, fill, width) }

const knight = (g: Pen): void => {
  form(g, [18, 44, 60, 56, 88, 84, 96, 130, 20, 130], '#c23a44', '#6e1f3c', 5); strands(g, [[44, 60, 62, 84, 68, 128], [62, 64, 80, 90, 86, 128]], '#8a2640')
  form(g, [6, -66, 34, -58, 54, -32, 56, 2, 46, 34, 34, 22, 26, 34, 20, -20], '#7a4426', '#48221c', 5)
  form(g, [-30, 58, -52, 70, -78, 92, -84, 130, 74, 130, 70, 92, 44, 68, 30, 58, 0, 74], STEEL, '#6a7a9a', 5)
  patch(g, [-50, 76, -34, 68, -30, 82, -52, 110, -66, 112], alpha('#ffffff', 0.7)); stroke(g, [0, 78, -4, 128], '#5c6b8a', 3)
  form(g, [30, 66, 52, 62, 78, 76, 90, 104, 78, 116, 40, 104], tone(STEEL, 0.2), '#8293b0', 5); stroke(g, [36, 100, 60, 108, 84, 102], GOLD, 5); stroke(g, [44, 72, 62, 74, 78, 88], '#ffffff', 4)
  bare(g, '#4c8fe8', '#6b3823', (g) => { stroke(g, [-32, 28, -22, 27, -8, 30], '#7a3434', 3.4); stroke(g, [-24, 34, -16, 34.5], alpha('#7a3434', 0.5), 2) })
  form(g, [-20, 58, -6, 66, 26, 54, 34, 62, 4, 80, -26, 70], '#4676d2', '#274387', 4.4)
  form(g, [-46, -14, -53, -38, -44, -60, -26, -68, -30, -80, -8, -76, 8, -88, 18, -74, 40, -78, 42, -62, 60, -56, 52, -42, 64, -26, 50, -22, 50, -4, 42, -14, 34, -30, 20, -38, 16, -22, 6, -36, -6, -40, -12, -24, -20, -38, -30, -36, -36, -22, -40, -34], '#a2602f', '#5e3020', 5)
  strands(g, [[-44, -44, -28, -58, -6, -62], [2, -66, 22, -64, 38, -50], [30, -56, 46, -44, 50, -32], [-20, -48, -4, -54, 12, -50]], '#d99a56', 4)
  form(g, [-50, -38, -30, -47, 6, -49, 40, -40, 52, -30, 51, -23, 38, -31, 6, -39, -28, -37, -48, -29], '#e0444e', '#97283c', 4)
  stroke(g, [22, 12, 30, 24], '#c4705e', 3.4)
}
const mage = (g: Pen): void => {
  const main = '#6b48b4', dark = '#33215f', hair = '#e4e4f6'
  form(g, [4, -40, 40, -40, 58, -4, 62, 40, 78, 84, 70, 126, 54, 104, 44, 128, 30, 90, 22, 30], '#c9c9ea', '#7a7ab0', 5)
  form(g, [-30, 60, -54, 74, -78, 98, -84, 130, 70, 130, 62, 94, 42, 70, 26, 58, 0, 76], main, dark, 5)
  strands(g, [[-52, 82, -62, 104, -64, 128], [40, 78, 50, 102, 52, 128]], '#4a3088'); stroke(g, [-34, 66, -14, 88, 0, 128], '#f2a94e', 5); stroke(g, [34, 66, 12, 90, 2, 128], '#f2a94e', 5)
  bare(g, '#ff6a48', '#a4a0cc', (g) => { form(g, [-34, 29, -24, 27, -6, 28, -14, 36, -26, 36], '#6e2234', '#c25060', 3); patch(g, [-31, 29, -9, 29, -13, 31.5, -28, 31.5], '#ffffff') })
  plate(g, [-4, 82, 6, 92, -4, 106, -14, 92], '#ffb090', '#ff5a34', 4)
  form(g, [-44, -36, -30, -52, 10, -56, 42, -44, 52, -10, 52, 30, 62, 70, 48, 90, 46, 60, 36, 72, 38, 30, 34, -8, 22, -32, 14, -12, 2, -34, -10, -16, -18, -36, -30, -20, -36, 4, -40, 34, -48, 14, -50, -14], hair, '#9d9dcc', 5)
  strands(g, [[-40, -28, -43, -4, -42, 18], [30, -36, 42, -8, 44, 24], [44, -20, 48, 20, 52, 60]], '#ffffff', 3.6); strands(g, [[24, -34, 38, -6, 40, 40, 44, 66], [0, -44, 10, -34, 14, -20]], '#9292c6', 2.6)
  form(g, [-40, -54, -30, -86, -6, -114, 26, -128, 62, -124, 76, -100, 56, -110, 38, -102, 46, -78, 48, -48, 0, -62], main, dark, 5)
  strands(g, [[-22, -84, -2, -106, 26, -119]], '#a98aec', 5); strands(g, [[34, -98, 22, -88, 36, -78], [40, -72, 26, -68]], '#412a7c')
  form(g, [-84, -28, -66, -50, -30, -66, 10, -68, 50, -60, 80, -42, 92, -22, 60, -36, 14, -46, -30, -44, -62, -32], '#7f5bca', dark, 5); stroke(g, [-66, -44, -30, -58, 10, -60, 46, -54], '#b598f0', 3.4)
  stroke(g, [-37, -63, 0, -73, 47, -62], INK, 15); stroke(g, [-37, -63, 0, -73, 47, -62], '#f2a94e', 10); plate(g, [-30, -82, -10, -86, -8, -64, -28, -60], '#ffe7a8', '#c8842e', 4); plate(g, [-24, -77, -15, -79, -14, -69, -23, -67], main, dark, 0)
}
const cleric = (g: Pen): void => {
  const main = '#f6f3fc', dark = '#a29ecb', trim = '#e05a72'
  form(g, [-6, -76, 34, -70, 60, -40, 66, 0, 64, 40, 78, 80, 40, 80, 20, 20], '#d2cee8', '#7e7ab0', 5)
  form(g, [-30, 60, -56, 72, -80, 96, -86, 130, 78, 130, 72, 92, 48, 66, 28, 58, 0, 76], main, dark, 5)
  strands(g, [[-56, 84, -64, 104, -66, 128], [44, 76, 56, 100, 58, 128]], '#bcb8dc'); stroke(g, [-36, 68, -20, 86, 0, 92, 24, 84, 40, 68], trim, 5.4)
  form(g, [24, -30, 44, -20, 50, 20, 44, 62, 32, 78, 30, 50, 34, 10], '#dfa53e', '#a0662c', 5)
  bare(g, '#38b878', '#b8823a', (g) => { stroke(g, [-32, 27, -22, 31, -7, 27], '#8a3c40', 3.4) })
  g.circle(-2, 98, 11, INK); g.circle(-2, 98, 8.6, GOLD, { to: '#a87a2c' }); g.circle(-2, 98, 5, '#c8ffe0', { to: '#3fc884' })
  form(g, [-48, -20, -46, -44, -26, -60, 8, -62, 36, -48, 46, -20, 46, 14, 40, 46, 34, 20, 34, -6, 20, -30, 8, -42, 2, -26, -12, -42, -18, -26, -28, -40, -36, -18, -40, 10, -47, 2], '#f4c95c', '#c2822f', 5)
  strands(g, [[-42, -30, -30, -48, -8, -54], [10, -52, 30, -40, 38, -18], [40, -10, 41, 14, 39, 30]], '#ffeeb0', 4); strands(g, [[-6, -50, 2, -42, 3, -32], [26, -34, 37, -8]], '#b87a2c', 2.6)
  form(g, [-50, -32, -48, -62, -26, -84, 8, -92, 44, -80, 66, -48, 72, -6, 66, 44, 56, 66, 48, 40, 50, 0, 44, -34, 22, -58, -8, -66, -34, -54], main, dark, 5)
  stroke(g, [-47, -37, -32, -58, -8, -69, 24, -61, 47, -35, 53, 0, 51, 40, 56, 60], trim, 6); strands(g, [[-36, -70, -8, -82, 26, -78], [48, -60, 60, -34, 64, 0]], '#ffffff', 4); strands(g, [[54, -40, 60, -4, 58, 36]], '#bcb8dc', 2.6)
  plate(g, [-22, -80, -12, -68, -20, -54, -31, -66], '#d8ffe8', '#3fc884', 4.4)
}

/** One unit of a close-up is this many pixels. */
const FINE = 3, W = 212, H = 260
const order = ['knight', 'mage', 'cleric'] as const, faces = { knight, mage, cleric }
const closeUps = (g: Pen): void => order.forEach((who, i) => g.at({ x: (i + 0.5) * W * FINE, y: 134 * FINE, scale: FINE }, faces[who]))
export const faceSheet = new Canvas(W * 3 * FINE, H * FINE, { frameWidth: W * FINE, frameHeight: H * FINE, restore: closeUps })
faceSheet.draw(closeUps)
/** How a close-up is cut: its size for a width of 1, and where its frame is. */
export const FACE = { tall: H / W, frame: (look: string): number => order.indexOf(look as 'knight') }

// The turn order shows them small, so they have pictures of that size: the large ones would flicker.
const TILE = 96
const small = new Map<string, Canvas>()
const looksAt: Record<string, [part: string[], x: number, y: number, scale: number]> = {
  slime: [['body', 'eyes'], 0, -30, 0.95], bat: [['wingB', 'body', 'wingF', 'eyes'], 0, -52, 1.15], golem: [['torso', 'head', 'eyes'], 12, -84, 1.15], wyrm: [['neck', 'jaw', 'head', 'eyes'], 0, 0, 0.92],
}
export function portrait({ look }: Kind): Sheet {
  let canvas = small.get(look)
  if (!canvas) {
    const draw = (g: Pen): void => {
      const hero = faces[look as 'knight']
      if (hero) return g.at({ x: 50, y: 52, scale: 0.62 }, hero)
      const [names, x, y, scale] = looksAt[look], { parts } = rigs[look]
      // Unturned, each part is where its joints add up to.
      const where = (name: string): [number, number] => { const p = parts.find((p) => p.name === name)!, [x, y] = p.on ? where(p.on) : [0, 0]; return [x + p.at[0], y + p.at[1]] }
      const [hx, hy] = look === 'wyrm' ? where('head') : [0, 0]
      g.at({ x: TILE / 2 - (x + hx + (look === 'wyrm' ? 12 : 0)) * scale, y: TILE / 2 - (y + hy) * scale, scale }, (g) => {
        for (const part of parts) if (names.includes(part.name)) { const [px, py] = where(part.name); g.at({ x: px, y: py }, part.draw) }
      })
    }
    canvas = new Canvas(TILE, TILE, { restore: draw })
    canvas.draw(draw)
    small.set(look, canvas)
  }
  return canvas
}
