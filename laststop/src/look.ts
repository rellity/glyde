import { alpha, clamp, hash, mix, noise, shader, smoothstep } from 'glyde'

export const INK = '#15110f', DARK = '#211b18', PANEL = '#2c2420', RAISED = '#3d322b', LINE = '#57473b'
export const PAPER = '#eadcbc', DIM = '#b5a384', AMBER = '#f2a93b', RED = '#d6533a', GREEN = '#86b362', TEAL = '#6fb0a3'

/** Light that gets weaker towards the edge. */
export const pool = shader(({ x, y, color, opacity }) => {
  const far = Math.hypot(x - 0.5, y - 0.5) * 2
  return alpha(color, opacity * (1 - smoothstep(0, 1, far)))
})
/** Old tiles, some of them missing, with the damp of 23 years. `color` is what they were. */
export const tiles = shader(({ x, y, width, height, color, value }) => {
  const u = x * width / value, v = y * height / (value * 0.5)
  const row = Math.floor(v), shift = u + (row - Math.floor(row / 2) * 2) * 0.5
  const own = hash(Math.floor(shift), row)
  const fx = shift - Math.floor(shift), fy = v - row
  const gap = smoothstep(0, 0.05, fx) * smoothstep(1, 0.95, fx) * smoothstep(0, 0.1, fy) * smoothstep(1, 0.9, fy)
  const damp = noise(x * width / 90, y * height / 60)
  const face = mix(color, '#1a1613', clamp(own * 0.35 + damp * 0.5 - 0.1))
  const whole = own > 0.93 ? mix('#2a231f', face, 0.25) : mix(face, '#ffffff', smoothstep(0.75, 0.95, 1 - fy) * 0.1)
  return mix('#1a1512', whole, gap)
})
/** Planks. */
export const wood = shader(({ x, y, width, height, color }) => {
  const u = x * width, v = y * height
  const grain = noise(u / 60, v / 3.5) * 0.6 + noise(u / 14, v / 1.4) * 0.4
  return mix(color, '#1a120d', grain * 0.55)
})
/** Static, as on a screen without a picture, for dirt on glass and dust in the air. */
export const dust = shader(({ x, y, width, height, time, color, opacity }) => {
  const a = noise(x * width / 40 + time * 0.1, y * height / 40 - time * 0.06), b = noise(x * width / 13 - time * 0.15, y * height / 13)
  return alpha(color, opacity * smoothstep(0.45, 1, a * 0.7 + b * 0.4))
})
