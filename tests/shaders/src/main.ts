// Shaders that use every feature, next to what the same functions give on the processor.
import { alpha, blue, box, clamp, color, fract, green, hash, hsl, lerp, mix, noise, red, rgb, row, Scene, shader, smoothstep, type Window, type Game, type Paint } from 'glyde'
import { checker, DARK, speck, tone, wobble } from './helpers'

const list = [
  shader(({ x, y }) => rgb(x * 255, y * 255, 128)),
  shader(({ x, y }) => hsl(x * 720 - 200, 0.8, y)),
  shader((p) => (checker(p.px / 8, p.py / 8) ? tone(p.x) : DARK)),
  shader(({ x, y }) => tone(noise(x * 8 - 4, y * 8 - 4))),
  shader(({ px, py }) => tone(speck(px / 4, py / 4) * 0.5 + hash(px / 8) * 0.5)),
  shader(({ x, y, color }) => alpha(mix(color, '#fff', smoothstep(0.9, 0.1, y)), 0.25 + x * 0.75)),
  shader(function ({ x, y }) {
    // Loops, changes, and functions inside that see the variables around them.
    let sum = 0
    const scale = 3
    const add = (n: number) => { const at = (k: number) => k * scale * x; return Math.cos(at(n)) / n }
    for (let i = 1; i < 6; i++) {
      if (i === 3) continue
      sum += add(i)
    }
    let k = 0
    while (true) { k++; sum -= 0.01; if (k >= 10 || sum < -1) break }
    { const sum = 2; k = sum }
    return tone(clamp(sum * 0.3 + 0.4 + y * 0.1 * k))
  }),
  shader(({ x, y }) => {
    const u = x * 4 - 2, v = y * 4 - 2
    if (y < 0.25) return rgb(((u ** 3) + 8) * 16, (u ** 2) * 60, (-3.7 % 2) * -100)
    else if (y < 0.5) return rgb(fract(u) * 255, Math.round(u) * 50 + 100, Math.trunc(u) * 50 + 100)
    else if (y < 0.75) return rgb(Math.atan2(v, u) * 40 + 126, Math.max(u, v, 0) * 100, Math.min(u, v, 1) * 50 + 100)
    return rgb(Math.sign(u) * 100 + 100, lerp(200, 20, x), Math.log10(x + 1) * 255 + wobble(x))
  }),
  shader(({ width, height, px, py, opacity }) => rgb(px / width * 255, py / height * 255, opacity * 200)),
  shader(({ x, y }) => { const c = hsl(x * 360, 1, y); return rgb(green(c), blue(c), red(c)) }),
  shader(({ x, value }) => rgb(x * 255, value * 100 + 90, 0)),
]

/** What the shader gives for a pixel, as red, green, blue and alpha. */
const expected = (i: number, px: number, py: number): number[] => {
  const p: Paint = { x: (px + 0.5) / 64, y: (py + 0.5) / 64, px: px + 0.5, py: py + 0.5, width: 64, height: 64, time: 0, color: '#c03060', opacity: 1, value: 0, screen: () => 0 }
  const c = color(list[i].paint({ ...p, color: '#ffffff' }))
  return [c & 255, (c >>> 8) & 255, (c >>> 16) & 255, (c >>> 24) / 255]
}
/** Turns the picture around, and swaps two colors. */
const turned = shader(({ x, y, screen }) => {
  const at = (u: number) => screen(u, 1 - y)
  return rgb(green(at(1 - x)), red(at(1 - x)), blue(at(1 - x)))
})
Object.assign(globalThis, { shaderCount: list.length, expected, turned })

class Look extends Scene {
  background = '#000' as const
  ui() { return row({}, list.map((fill) => box({ width: 64, height: 64, fill }))) }
}
export default class Main implements Window { main(game: Game) { game.go(Look) } }
