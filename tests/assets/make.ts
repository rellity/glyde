// Draws the files for tests/assets.mjs: bun tests/assets/make.ts
import { writeAseprite } from '../aseprite'
import { writePng } from '../../packages/glyde/src/tool/aseprite'

const paint = (w: number, h: number, at: (x: number, y: number) => number[]) => Array.from({ length: w * h }, (_, i) => at(i % w, Math.floor(i / w))).flat()
const face = (x: number, y: number) => (Math.hypot(x - 7.5, y - 7.5) > 7.5 ? [0, 0, 0, 0] : [255, 170, 40, 255])
const eyes = (open: boolean) => (x: number, y: number) => ((x === 1 || x === 6) && (open ? y < 3 : y === 1) ? [30, 20, 40, 255] : [0, 0, 0, 0])
await Bun.write('tests/assets/src/face.aseprite', writeAseprite({
  width: 16, height: 16, layers: [{ name: 'face' }, { name: 'shade', opacity: 90 }, { name: 'eyes' }],
  frames: [true, false].map((open, i) => ({
    ms: open ? 1500 : 150,
    cels: [
      i ? { layer: 0, link: 0 } : { layer: 0, w: 16, h: 16, pixels: paint(16, 16, face) },
      { layer: 1, y: 10, w: 16, h: 6, pixels: paint(16, 6, (x, y) => (face(x, y + 10)[3] ? [120, 0, 60, 255] : [0, 0, 0, 0])) },
      { layer: 2, x: 4, y: 5, w: 8, h: 3, pixels: paint(8, 3, eyes(open)) },
    ],
  })),
  tags: [{ name: 'blink', from: 0, to: 1 }],
}))
const panel = (x: number, y: number) => {
  const edge = Math.min(x, y, 11 - x, 11 - y)
  if ((x === 0 || x === 11) && (y === 0 || y === 11)) return [0, 0, 0, 0]
  if (edge === 0) return [40, 24, 60, 255]
  if (edge === 1) return x + y < 11 ? [255, 214, 140, 255] : [170, 90, 60, 255]
  // Something in each corner, which must not stretch.
  if (edge === 3 && Math.abs(x - 5.5) === 2.5 && Math.abs(y - 5.5) === 2.5) return [255, 80, 60, 255]
  return [90, 52, 100, 255]
}
await Bun.write('tests/assets/src/panel.png', writePng(12, 12, new Uint8Array(paint(12, 12, panel))))
