import { platform } from '../platform'

/** Gives a number from 0 to 1, with each call another one. */
export interface Random { (): number; /** With the same one, `random(seed)` gives the same numbers again. */ readonly seed: number }

/**
 * Chance that can be repeated: `const dice = random()`, and then `dice()`. The same `seed` gives the same numbers, for replays and
 * maps that everybody shares. Without one, each run of the game is different, and each run of a test the same.
 */
export function random(seed = platform(true) ? Math.floor(Math.random() * 2 ** 31) : 1): Random {
  let chance = seed
  return Object.assign(() => {
    let t = (chance = (chance + 0x6d2b79f5) | 0)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }, { seed })
}
