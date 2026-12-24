import { alpha, clamp, fract, hash, mix, shader, smoothstep } from 'glyde'

const ring = (d: number, r: number, width: number) => smoothstep(width, 0, Math.abs(d - r))
const TAU = Math.PI * 2

/** A turning summoning circle, transparent between its lines. */
export const circle = shader(({ x, y, time, color, opacity }) => {
  const u = x * 2 - 1, v = y * 2 - 1
  const d = Math.hypot(u, v)
  const angle = Math.atan2(v, u)
  let light = ring(d, 0.94, 0.03) + ring(d, 0.8, 0.02) + ring(d, 0.42, 0.02)
  if (d > 0.83 && d < 0.91 && fract((angle + time * 0.7) * 12 / TAU) > 0.5) light += 0.8
  // Two triangles, turning against the ring.
  for (let i = 0; i < 2; i++) {
    const corner = fract((angle - time * 0.5 + i * Math.PI) / TAU * 3) * TAU / 3 - TAU / 6
    if (d < 0.8) light += ring(Math.cos(corner) * d, 0.4, 0.02)
  }
  light = clamp(light) + smoothstep(0.95, 0, d) * 0.25
  return alpha(mix(color, '#ffffff', light * 0.5), light * opacity)
})

/** Speed lines rushing past, in the shape's own color. */
export const speed = shader(({ x, y, time, color, opacity }) => {
  const lane = Math.floor(y * 26)
  const rush = fract(x * 1.2 + time * (1.6 + hash(lane) * 2.6) + hash(lane + 7))
  const line = hash(lane + 3) > 0.35 ? smoothstep(0.55, 1, rush) : 0
  const middle = 1 - Math.abs(y - 0.5) * 2
  return alpha(mix(mix('#000000', color, 0.35 + 0.65 * middle), '#ffffff', line * 0.75), opacity)
})

const HORIZON = 0.46
const ridge = (x: number, seed: number) =>
  Math.sin(x * 5 + seed) * 0.5 + Math.sin(x * 13 + seed * 2.3) * 0.25 + Math.sin(x * 29 + seed * 5.1) * 0.1

/** Dusk: sky, stars, a moon, two mountain ranges and the ground. */
export const sky = shader((p) => {
  // Large blocks, to sit with the pixel art.
  const column = Math.floor(p.x * 320), line = Math.floor(p.y * 180)
  const x = column / 320, y = line / 180
  if (y > HORIZON + 0.03) {
    const depth = (y - HORIZON) / (1 - HORIZON)
    const tile = hash((x - 0.5) / (depth + 0.35) * 14, 6 / (depth + 0.25))
    return mix(mix('#2b333d', '#425745', depth), '#ffffff', tile * 0.045)
  }
  if (y > HORIZON - 0.02 + ridge(x * 1.4, 4) * 0.04) return '#291c40'
  if (y > HORIZON - 0.1 + ridge(x, 1) * 0.06) return '#452b54'

  const moon = Math.hypot(x * 1.78 - 1.35, y - 0.13)
  if (moon < 0.05) return '#ffebc7'
  let c = mix('#121233', '#b8546b', clamp(y / HORIZON) ** 1.8)
  if (y < HORIZON * 0.7 && hash(column, line) > 0.995) {
    const twinkle = Math.sin(p.time * 2 + hash(line, column) * 40) * 0.5 + 0.5
    c = mix(c, '#ffffff', 0.7 * twinkle)
  }
  return mix(c, '#ffdcc8', clamp(1 - moon * 5) * 0.25)
})
