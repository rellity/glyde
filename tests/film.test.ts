import { expect, test } from 'bun:test'
import { colors } from '../packages/glyde/src/native/film'

test('the colors of films', () => {
  // Two by two pixels of one color each: how bright, then blue and red.
  const one = (large: boolean, y: number, u: number, v: number) => {
    const to = new Uint32Array(9)
    // An odd size, with a row and a column that has no partner.
    colors(large)(Uint8Array.from([...Array(16).fill(y), ...Array.from({ length: 8 }, (_, i) => (i % 2 ? v : u))]), 4, 4, to, 3, 3)
    expect(new Set(to).size).toBe(1)
    return [to[0] & 255, to[0] >> 8 & 255, to[0] >> 16 & 255]
  }
  const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThanOrEqual(2))
  for (const large of [false, true]) { near(one(large, 16, 128, 128), [0, 0, 0]); near(one(large, 235, 128, 128), [255, 255, 255]); near(one(large, 126, 128, 128), [128, 128, 128]) }
  near(one(false, 81, 90, 240), [255, 0, 0]); near(one(true, 63, 102, 240), [255, 0, 0])
  near(one(false, 145, 54, 34), [0, 255, 0]); near(one(true, 173, 42, 26), [0, 255, 0])
  near(one(false, 41, 240, 110), [0, 0, 255]); near(one(true, 32, 240, 118), [0, 0, 255])
  // Nothing falls out of the table.
  for (const y of [0, 255]) for (const u of [0, 255]) for (const v of [0, 255]) for (const large of [true, false]) one(large, y, u, v).forEach((c) => expect(c >= 0 && c <= 255).toBe(true))
})
