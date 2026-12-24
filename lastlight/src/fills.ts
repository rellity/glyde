// The sea and everything in it is drawn as if it was cut into wood: the more
// light there is, the wider the cuts.

import { alpha, blue, clamp, fract, green, hash, mix, noise, red, rgb, shader, smoothstep } from 'glyde'
import { REACH } from './rules'

const TAU = Math.PI * 2
/** Side of the square that the sea covers. */
export const SEA = 3000

/** One number for the shader: the width of the beam in thousandths, and its direction after the point. */
export const beamValue = (angle: number, width: number) => Math.round(width * 1000) + fract(angle / TAU) * 0.9999

/** How dark a cut is, for a pattern `at` that repeats every 1. */
const cut = (at: number, wide: number) => smoothstep(wide, wide - 0.16, fract(at)) * smoothstep(0, 0.12, fract(at))

/** `color` is the light on the water, `opacity` how brightly the lamp burns, and `value` the beam. */
export const sea = shader(({ x, y, time, color, opacity, value }) => {
  const u = (x - 0.5) * SEA, v = (y - 0.5) * SEA
  const far = Math.hypot(u, v)
  const wide = Math.floor(value) / 1000
  let aside = Math.atan2(v, u) - fract(value) * TAU
  aside -= TAU * Math.round(aside / TAU)
  const beam = smoothstep(wide, wide * 0.8, Math.abs(aside)) * smoothstep(REACH + 40, REACH - 160, far) * (1 - far / REACH * 0.35)
  const light = Math.max(beam, smoothstep(190, 50, far) * 0.55) * opacity

  const swell = noise(u / 120 + time * 0.12, v / 38 - time * 0.16)
  const lines = v / 13 + swell * 2.6 + time * 0.1
  const dark = mix('#04100f', '#0e2a28', cut(lines, 0.3) * (0.45 + swell * 0.55))
  return mix(mix(dark, '#17524c', light), color, cut(lines, 0.2 + light * 0.75) * clamp(light * 1.3))
})

/** The rock of the lighthouse. */
export const rock = shader(({ x, y, color }) => {
  const u = x * 2 - 1, v = y * 2 - 1
  const far = Math.hypot(u, v)
  const edge = 0.78 + (noise(u * 3 + 9, v * 3) - 0.5) * 0.4
  const shade = mix(color, '#0a1a18', cut(far * 7 + noise(u * 4, v * 4) * 1.5, 0.55) * 0.75)
  return alpha(shade, smoothstep(edge, edge - 0.03, far))
})

/** A shade: `value` is a number of its own, and after the point how much it burns. */
export const shade = shader(({ x, y, time, color, opacity, value }) => {
  const u = x * 2 - 1, v = y * 2 - 1
  const far = Math.hypot(u, v)
  const own = Math.floor(value) * 7.3, burn = fract(value)
  const nx = u / (far + 0.001), ny = v / (far + 0.001)
  const edge = 0.62 + (noise(nx * 2.4 + own, ny * 2.4 + time * 1.4) - 0.5) * 0.62
  const rim = smoothstep(edge - 0.1 - burn * 0.5, edge, far)
  return alpha(mix(color, mix('#1d4a45', '#ffb52e', clamp(burn * 3)), rim * (0.55 + burn * 0.45)), smoothstep(edge, edge - 0.05, far) * opacity)
})

/** A ring that grows: `value` goes from 0 to 1. */
export const ring = shader(({ x, y, color, value }) => {
  const u = x * 2 - 1, v = y * 2 - 1
  const far = Math.hypot(u, v) + 0.001
  // Noise around a circle, so that the rays have no seam.
  const rays = noise(u / far * 7, v / far * 7) * 0.14
  return alpha(color, smoothstep(value - 0.25, value, far + rays) * smoothstep(value + 0.02, value, far + rays) * (1 - value ** 3))
})

/** An old television, for the whole picture. It bends only a little, so that buttons stay where they are pressed. */
export const crt = shader(({ x, y, px, py, width, height, time, screen }) => {
  const cx = x * 2 - 1, cy = y * 2 - 1
  const u = x + cx * cy * cy * 0.009, bent = y + cy * cx * cx * 0.012
  // Switched on, the picture opens from a line in the middle.
  const open = 0.004 + smoothstep(0.1, 0.5, time) * 0.996
  const v = (bent - 0.5) / open + 0.5

  // The rounded glass.
  const round = Math.min(width, height) * 0.045
  const out = Math.hypot(Math.max(0, Math.abs(u - 0.5) * width - width / 2 + round), Math.max(0, Math.abs(bent - 0.5) * height - height / 2 + round))
  const glass = smoothstep(round, round - 2.5, out) * smoothstep(0.502, 0.5, Math.abs(v - 0.5))

  // One line of the television, in whole pixels so that the lines are even.
  const line = Math.max(3, Math.round(height / 250))
  const w = line / width, h = line / height
  // The three beams do not quite meet.
  const apart = w * (0.22 + cx * cx * 0.3)
  const own = 0.76
  let r = red(screen(u + apart, v)) * own, g = green(screen(u, v)) * own, b = blue(screen(u - apart, v)) * own
  // Bright parts glow into what is around them. It adds up to 1, so that colors stay what they are.
  for (let i = 0; i < 4; i++) {
    const near = screen(u + (i % 2 === 0 ? -1.7 : 1.7) * w, v + (i < 2 ? -1.7 : 1.7) * h)
    r += red(near) * 0.06
    g += green(near) * 0.06
    b += blue(near) * 0.06
  }

  const bright = clamp((r + g + b) / 620)
  const lines = 1 - (0.5 - 0.5 * Math.cos((py / line) * TAU)) * (0.5 - bright * 0.25)
  // Stripes of red, green and blue phosphor.
  const stripe = Math.floor((px * 3) / line) % 3
  const band = 1 + smoothstep(0.12, 0, Math.abs(fract(y * 0.8 - time * 0.09) - 0.5)) * 0.05
  const grain = (hash(px / line * 1.5, py / line + Math.floor(time * 24) * 311) - 0.5) * 9
  const dim = (1 - (cx * cx + cy * cy) ** 2 * 0.11) * glass * lines * band * 1.16
  return rgb(
    (r * (stripe === 0 ? 1.1 : 0.9) + grain + 3) * dim,
    (g * (stripe === 1 ? 1.1 : 0.9) + grain + 4) * dim,
    (b * (stripe === 2 ? 1.1 : 0.9) + grain + 5) * dim)
})
