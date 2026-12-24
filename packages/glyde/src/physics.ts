import { Body, Transform } from './components'
import type { Runner } from './ecs/world'

export interface Bounds { left: number; top: number; right: number; bottom: number }
export interface PhysicsOptions {
  gravity?: { x: number; y: number }
  /** More substeps make stacks stiffer and cost more. */
  substeps?: number
  /** Walls. A function is read every step, for example to follow the window size. */
  bounds?: Bounds | (() => Bounds)
}

/** How fast overlapping bodies may be pushed apart, so that spawning into a pile does not explode. */
const MAX_PUSH = 300

/**
 * Circle physics: move, push overlaps apart, then derive the velocity from how
 * far each body really moved. Many small substeps keep that stable.
 */
export class Physics implements Runner {
  readonly run: Runner['run']
  constructor(options: PhysicsOptions = {}) { this.run = solver(options) }
}

// Pairs of entities need random access, so this works on the arrays directly
// instead of being a System.
function solver(options: PhysicsOptions): Runner['run'] {
  const { gravity = { x: 0, y: 980 }, substeps = 4 } = options
  let px = new Float64Array(0), py = px // positions before the substep
  let cellX = new Int32Array(0), cellY = cellX, sorted = cellX
  let starts = new Int32Array(0)
  // Contacts of this substep: rows a and b (-1 = wall), normal from b to a, approach speed
  let ca: number[] = [], cb: number[] = [], cx: number[] = [], cy: number[] = [], cv: number[] = []

  return (world, dt) => {
    const { entities, count } = world.query([Transform, Body])
    if (!count) return
    const { x, y } = world.store(Transform)
    const { vx, vy, radius, mass, bounce } = world.store(Body)
    const bounds = typeof options.bounds === 'function' ? options.bounds() : options.bounds
    const h = dt / substeps
    if (px.length < count) {
      const n = count * 2
      px = new Float64Array(n); py = new Float64Array(n)
      cellX = new Int32Array(n); cellY = new Int32Array(n); sorted = new Int32Array(n)
      let buckets = 64
      while (buckets < n * 2) buckets *= 2
      starts = new Int32Array(buckets + 1)
    }
    const mask = starts.length - 2
    let largest = 0
    for (let k = 0; k < count; k++) largest = Math.max(largest, radius[entities[k]])
    const cell = Math.max(largest * 2, 1e-3)
    const bucket = (gx: number, gy: number) => (Math.imul(gx, 73856093) ^ Math.imul(gy, 19349663)) & mask

    const contact = (a: number, b: number, nx: number, ny: number) => {
      const speed = (vx[a] - (b < 0 ? 0 : vx[b])) * nx + (vy[a] - (b < 0 ? 0 : vy[b])) * ny
      ca.push(a); cb.push(b); cx.push(nx); cy.push(ny); cv.push(speed)
      return speed
    }
    const wall = (e: number, depth: number, nx: number, ny: number) => {
      if (depth <= 0) return
      contact(e, -1, nx, ny)
      x[e] += nx * depth
      y[e] += ny * depth
    }

    for (let s = 0; s < substeps; s++) {
      ca.length = cb.length = cx.length = cy.length = cv.length = 0
      starts.fill(0)
      for (let k = 0; k < count; k++) {
        const e = entities[k]
        px[k] = x[e]
        py[k] = y[e]
        if (mass[e] > 0) {
          vx[e] += gravity.x * h
          vy[e] += gravity.y * h
          x[e] += vx[e] * h
          y[e] += vy[e] * h
        }
        cellX[k] = Math.floor(x[e] / cell)
        cellY[k] = Math.floor(y[e] / cell)
        starts[bucket(cellX[k], cellY[k])]++
      }
      // Counting sort into buckets: bucket b holds sorted[starts[b] .. starts[b + 1]].
      for (let b = 1; b < starts.length; b++) starts[b] += starts[b - 1]
      for (let k = count - 1; k >= 0; k--) sorted[--starts[bucket(cellX[k], cellY[k])]] = k

      for (let k = 0; k < count; k++) {
        const a = entities[k]
        for (let gy = cellY[k] - 1; gy <= cellY[k] + 1; gy++) for (let gx = cellX[k] - 1; gx <= cellX[k] + 1; gx++) {
          const b0 = bucket(gx, gy)
          for (let q = starts[b0]; q < starts[b0 + 1]; q++) {
            const other = sorted[q]
            // Each pair once, and only from its real cell, because buckets are shared.
            if (other <= k || cellX[other] !== gx || cellY[other] !== gy) continue
            const b = entities[other]
            const dx = x[a] - x[b]
            const dy = y[a] - y[b]
            const reach = radius[a] + radius[b]
            const d2 = dx * dx + dy * dy
            if (d2 >= reach * reach) continue
            const wa = mass[a] > 0 ? 1 / mass[a] : 0
            const wb = mass[b] > 0 ? 1 / mass[b] : 0
            if (wa + wb === 0) continue
            const d = Math.sqrt(d2)
            const nx = d > 1e-9 ? dx / d : 0
            const ny = d > 1e-9 ? dy / d : 1
            const speed = contact(a, b, nx, ny)
            const push = Math.min(reach - d, (Math.max(0, -speed) + MAX_PUSH) * h) / (wa + wb)
            x[a] += nx * push * wa
            y[a] += ny * push * wa
            x[b] -= nx * push * wb
            y[b] -= ny * push * wb
          }
        }
      }

      if (bounds) {
        for (let k = 0; k < count; k++) {
          const e = entities[k]
          if (mass[e] <= 0) continue
          wall(e, bounds.left + radius[e] - x[e], 1, 0)
          wall(e, x[e] + radius[e] - bounds.right, -1, 0)
          wall(e, bounds.top + radius[e] - y[e], 0, 1)
          wall(e, y[e] + radius[e] - bounds.bottom, 0, -1)
        }
      }

      for (let k = 0; k < count; k++) {
        const e = entities[k]
        if (mass[e] <= 0) continue
        vx[e] = (x[e] - px[k]) / h
        vy[e] = (y[e] - py[k]) / h
      }

      // Bounce. Slow contacts do not, or resting piles would jitter.
      const rest = 4 * Math.hypot(gravity.x, gravity.y) * h + 1
      for (let c = 0; c < ca.length; c++) {
        if (cv[c] > -rest) continue
        const a = ca[c], b = cb[c], nx = cx[c], ny = cy[c]
        const wa = mass[a] > 0 ? 1 / mass[a] : 0
        const wb = b >= 0 && mass[b] > 0 ? 1 / mass[b] : 0
        const now = (vx[a] - (b < 0 ? 0 : vx[b])) * nx + (vy[a] - (b < 0 ? 0 : vy[b])) * ny
        const e = b < 0 ? bounce[a] : Math.max(bounce[a], bounce[b])
        const change = (-e * cv[c] - now) / (wa + wb)
        vx[a] += nx * change * wa
        vy[a] += ny * change * wa
        if (wb) {
          vx[b] -= nx * change * wb
          vy[b] -= ny * change * wb
        }
      }
    }
  }
}
