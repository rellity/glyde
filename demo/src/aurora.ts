import { mix, shader } from 'glyde'

const wave = (x: number, y: number, t: number) => Math.sin(x * 3.1 + t) * 0.25 + Math.sin(y * 4.3 - t * 0.7 + x * 2) * 0.25 + 0.5

/** Slow bands of color. */
export const aurora = shader(({ x, y, time }) => {
  const a = wave(x * 1.7, y * 1.7, time * 0.6)
  const b = wave(y * 2.3 + 1, x * 2.3 + 1, time * 0.4)
  return mix(mix('#1a2161', '#338ca6', a), '#8c47b3', b * 0.8)
})
