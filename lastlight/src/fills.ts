// The sea and everything in it is drawn as if it was cut into wood: the more
// light there is, the wider the cuts.

import { alpha, clamp, fract, mix, noise, shader, smoothstep } from 'glyde'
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
