// Small functions for games and shaders. In a shader, `tool/shader.ts` replaces
// them with the same thing for the GPU, so a change here needs one there too.

export const clamp = (x: number, low = 0, high = 1): number => Math.min(Math.max(x, low), high)
/** From `a` to `b`, as `t` goes from 0 to 1. For colors there is `mix`. */
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
/** The part after the decimal point. Never negative. */
export const fract = (x: number): number => x - Math.floor(x)
/** 0 at `from`, 1 at `to`, with a soft start and end. `from` may be the larger one. */
export function smoothstep(from: number, to: number, x: number): number {
  const t = clamp((x - from) / (to - from))
  return t * t * (3 - 2 * t)
}

/** A random number from 0 to 1 that is always the same for the same whole numbers. */
export function hash(x: number, y = 0): number {
  let h = Math.imul(Math.floor(x), 0x27d4eb2d) ^ Math.imul(Math.floor(y), 0x165667b1)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  h ^= h >>> 15
  return (h >>> 8) / 0x1000000
}

/** Soft randomness from 0 to 1, with bumps about one unit wide. */
export function noise(x: number, y = 0): number {
  const u = smoothstep(0, 1, fract(x)), v = smoothstep(0, 1, fract(y))
  return lerp(lerp(hash(x, y), hash(x + 1, y), u), lerp(hash(x, y + 1), hash(x + 1, y + 1), u), v)
}
