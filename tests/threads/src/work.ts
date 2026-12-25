import { background } from 'glyde'

export const slow = background((ms: number, from: Float32Array) => {
  const end = performance.now() + ms
  while (performance.now() < end) { /* busy */ }
  return { twice: from.map((v) => v * 2), page: typeof document !== 'undefined' }
})
export const wrong = background((name: string): number => { throw new RangeError(`no ${name}`) })
export const later = background(async (n: number) => { await new Promise((r) => setTimeout(r, 20)); return n + 1 })
