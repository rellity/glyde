import { hash, Mesh, mix, noise, smoothstep } from 'glyde'

/** From the middle to where the hills close it off. */
export const REACH = 1500
export const LAKE = { x: -560, y: 420, radius: 260 }
/** The five lanterns. The hero starts at 0, 170, in front of the cabin. */
export const POSTS = [{ x: 330, y: 380 }, { x: -300, y: 760 }, { x: -930, y: 120 }, { x: -260, y: -820 }, { x: 860, y: -420 }]

/** The hills. The game itself never needs this: it counts on a flat map, and the view puts everything on the ground. */
export function height(x: number, y: number): number {
  const far = Math.hypot(x, y)
  let h = noise(x / 420 + 7, y / 420 + 3) * 210 - 60 + noise(x / 140, y / 140) * 34
  h += smoothstep(REACH * 0.82, REACH * 1.35, far) * 520
  h *= smoothstep(150, 460, far)                            // flat around the cabin
  const lake = smoothstep(LAKE.radius, LAKE.radius + 190, Math.hypot(x - LAKE.x, y - LAKE.y))
  return h * lake - 22 * (1 - lake)
}

export const ground = Mesh.ground({
  left: -2300, top: -2300, right: 2300, bottom: 2300, cell: 32, height,
  color: (x, y) => {
    const lake = Math.hypot(x - LAKE.x, y - LAKE.y) + noise(x / 60, y / 60) * 30 - 15
    if (lake < LAKE.radius) return mix('#5f86b4', '#9cc0dc', noise(x / 90 + 4, y / 90))
    return mix('#c3cfe6', '#eef3fc', noise(x / 110, y / 110) * 0.7 + hash(x, y) * 0.3)
  },
})

/** Where trees and rocks stand: thicker in some places, and never in the way of something that matters. */
export function* scattered(count: number, seed: number): Generator<{ x: number; y: number; pick: number }> {
  for (let i = 0, tries = 0; i < count && tries < count * 20; tries++) {
    const x = (hash(tries, seed) - 0.5) * 2 * (REACH + 250), y = (hash(tries, seed + 1) - 0.5) * 2 * (REACH + 250)
    if (Math.hypot(x, y) < 290 || Math.hypot(x - LAKE.x, y - LAKE.y) < LAKE.radius + 40 || POSTS.some((p) => Math.hypot(x - p.x, y - p.y) < 95)) continue
    if (noise(x / 260 + 20, y / 260) + smoothstep(REACH - 200, REACH, Math.hypot(x, y)) * 0.6 < 0.42) continue
    i++
    yield { x, y, pick: hash(tries, seed + 2) }
  }
}
