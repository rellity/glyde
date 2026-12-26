import { alpha, clamp, fract, hash, mix, noise, shader, smoothstep } from 'glyde'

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

/** Light that is gone at the edge. */
export const glow = shader(({ x, y, color, opacity }) => {
  const left = clamp(1 - Math.hypot(x - 0.5, y - 0.5) * 2)
  return alpha(color, left * left * opacity)
})

const HORIZON = 0.46
const ridge = (x: number, seed: number) =>
  (noise(x * 7 + seed, seed) - 0.5) * 1.3 + (noise(x * 19 + seed, 3) - 0.5) * 0.5 + (noise(x * 47 + seed, 7) - 0.5) * 0.16
const mist = (x: number, y: number) => noise(x, y) * 0.6 + noise(x * 2.3 + 5, y * 2.3) * 0.4

/** Dusk, too much work for every frame, so `Backdrop` keeps it: sky, a low moon, three mountain ranges and a plain with an old road. `x` counts from the middle, as wide as the sky is high. */
export const sky = shader((p) => {
  const x = (p.x - 0.5) * p.width / p.height, y = p.y
  if (y > HORIZON + ridge(x * 0.8, 40) * 0.012) {
    const depth = clamp((y - HORIZON) / (1 - HORIZON)), far = 1 / (depth + 0.09)
    const u = x * far, v = far * 3
    let c = mix('#4a4a66', '#3c5a4c', smoothstep(0, 0.28, depth))
    c = mix(c, '#24382f', smoothstep(0.35, 1, depth) * 0.7)
    // Grass in tufts, and dry patches
    c = mix(c, '#6d8a58', smoothstep(0.5, 0.75, mist(u * 1.6, v * 1.5)) * 0.4)
    c = mix(c, '#1d2f33', smoothstep(0.52, 0.8, mist(u * 2.4 + 20, v * 2.2)) * 0.35)
    c = mix(c, '#9ab06e', smoothstep(0.72, 0.9, noise(u * 26, v * 9)) * 0.22 * smoothstep(0.05, 0.3, depth))
    // The road, and its stones
    const edge = Math.abs(u - 0.1 + Math.sin(v * 0.6) * 0.16) - 0.62 + (noise(u * 7, v * 5) - 0.5) * 0.34
    const road = smoothstep(0.1, -0.1, edge)
    const stone = noise(u * 9, v * 6)
    c = mix(c, mix(mix('#574f63', '#8a7a78', stone), '#3d3a50', smoothstep(0.42, 0.3, stone) * 0.7), road * 0.62)
    c = mix(c, '#e08a86', smoothstep(0.16, 0, depth) * 0.34)
    // On tall screens plain ground follows below.
    return mix(c, '#2b4238', smoothstep(0.72, 0.98, depth))
  }
  // Night in the hollows between the ranges
  const near = HORIZON - 0.018 + ridge(x * 1.5, 9) * 0.05
  if (y > near) return mix(mix('#33234f', '#5e3c66', smoothstep(near, HORIZON + 0.02, y)), '#8a5a7c', smoothstep(0.006, 0, y - near) * 0.5)
  const middle = HORIZON - 0.075 + ridge(x, 23) * 0.085
  if (y > middle) return mix(mix('#4a3163', '#8c5273', smoothstep(middle, HORIZON - 0.01, y)), '#c98a94', smoothstep(0.006, 0, y - middle) * 0.45)
  const back = HORIZON - 0.12 + ridge(x * 0.7, 389) * 0.11
  if (y > back) return mix(mix('#6f4a7c', '#b86a7c', smoothstep(back, HORIZON - 0.04, y)), '#f0b4a4', smoothstep(0.005, 0, y - back) * 0.4)

  const moon = Math.hypot(x - 0.27, y - 0.338)
  let c = mix(mix('#121233', '#4a2f6e', smoothstep(0, 0.24, y)), '#d9687a', smoothstep(0.18, HORIZON - 0.05, y))
  c = mix(c, '#ffb98c', smoothstep(0.3, HORIZON, y) * 0.5)
  if (moon < 0.052) return mix(mix('#fff4d8', '#f6cfa8', smoothstep(0.36, 0.7, mist(x * 60, y * 60)) * 0.7), '#e9a08c', smoothstep(0.036, 0.052, moon) * 0.4)
  const cloud = smoothstep(0.5, 0.78, mist(x * 2.2, y * 13)) * smoothstep(0.08, 0.24, y)
  c = mix(c, mix('#7a4a86', '#ffc0a0', smoothstep(0.2, 0.42, y)), cloud * 0.55)
  return mix(c, '#ffe2c4', clamp(1 - moon * 4.2) ** 2 * 0.55)
})
