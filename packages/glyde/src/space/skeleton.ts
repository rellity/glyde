// How the joints of a model move. Numbers in here are those of the file, with y up, until `rows`.

import type { Playing } from '../components'

/** One property of one node over time. */
export interface Channel { node: number; path: 0 | 1 | 2; times: Float32Array; values: Float32Array; /** 0 straight from key to key, 1 in steps, 2 along a curve. */ how: number }

/** Where all joints are at one moment. */
export interface Pose {
  /** Three rows of a matrix for each joint: from a corner of the mesh to where it is now. */
  rows: Float32Array<ArrayBuffer>
  /** Three rows for each node. */
  worlds: Float32Array
}

const START = [0, 3, 7], WIDTH = [3, 4, 3]

export class Skeleton {
  private joints: { node: number; bind: Float32Array | null }[] = []
  /** Set by how large the model should be. */
  scale = 1
  private now: Float32Array
  private other: Float32Array
  private still: Float32Array | null = null

  constructor(private parents: number[], private rest: Float32Array, readonly names: string[]) {
    this.now = rest.slice()
    this.other = rest.slice()
  }
  get count(): number { return this.joints.length }
  addJoint(node: number, bind: ArrayLike<number> | null): void { this.joints.push({ node, bind: bind && Float32Array.from(bind) }) }

  /** Where a node is at rest. */
  world(node: number): Float32Array { return this.resting().subarray(node * 12, node * 12 + 12) }
  private resting(): Float32Array {
    if (!this.still) this.place(this.rest, (this.still = new Float32Array(this.parents.length * 12)))
    return this.still
  }

  /** All that play, one over the other: each covers the ones before it by its `much`. */
  pose(playing: readonly Playing[], out?: Pose): Pose {
    const { parents, joints, now, other, rest, scale } = this
    out ??= { rows: new Float32Array(joints.length * 12), worlds: new Float32Array(parents.length * 12) }
    now.set(rest)
    let first = true
    for (const { clip, time, much } of playing) {
      if (!('channels' in clip) || !clip.channels) continue
      const { seconds, loop } = clip, at = !seconds ? 0 : loop ? ((time % seconds) + seconds) % seconds : Math.min(Math.max(0, time), seconds)
      if (first) { play(clip.channels, at, now); first = false; continue }
      other.set(rest)
      play(clip.channels, at, other)
      blend(now, other, much)
    }
    const { rows, worlds } = out
    this.place(now, worlds)
    joints.forEach(({ node, bind }, i) => {
      const w = node * 12, o = i * 12
      for (let r = 0; r < 3; r++) {
        // The axes of the file become those of the map: its z, minus its x, and its y.
        const from = w + (r === 0 ? 8 : r === 1 ? 0 : 4), k = r === 1 ? -scale : scale
        const a = worlds[from] * k, b = worlds[from + 1] * k, c = worlds[from + 2] * k, d = worlds[from + 3] * k, to = o + r * 4
        if (!bind) { rows[to] = a; rows[to + 1] = b; rows[to + 2] = c; rows[to + 3] = d; continue }
        for (let q = 0; q < 4; q++) rows[to + q] = a * bind[q] + b * bind[4 + q] + c * bind[8 + q]
        rows[to + 3] += d
      }
    })
    return out
  }

  /** Three rows for something that a node holds: at its place, and turned as much as it is, compared to when it rests. */
  hold(name: string, { worlds }: Pose, m: Float64Array): boolean {
    const node = this.names.indexOf(name)
    if (node < 0) return false
    const { scale } = this, w = node * 12, rest = this.resting(), size = [0, 1, 2].map((c) => [worlds, rest].map((v) => Math.hypot(v[w + c], v[w + 4 + c], v[w + 8 + c]) || 1))
    const turn = (r: number, c: number) => { let sum = 0; for (let k = 0; k < 3; k++) sum += worlds[w + r * 4 + k] / size[k][0] * rest[w + c * 4 + k] / size[k][1]; return sum }
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) m[r * 4 + c] = turn(AXIS[r], AXIS[c]) * SIGN[r] * SIGN[c]
      m[r * 4 + 3] = worlds[w + AXIS[r] * 4 + 3] * SIGN[r] * scale
    }
    return true
  }

  /** From the place of each node in its parent to its place in the model. */
  private place(from: Float32Array, to: Float32Array): void {
    const { parents } = this
    for (let i = 0; i < parents.length; i++) {
      const o = i * 10, m = i * 12, p = parents[i] * 12
      const x = from[o + 3], y = from[o + 4], z = from[o + 5], w = from[o + 6], sx = from[o + 7], sy = from[o + 8], sz = from[o + 9]
      const a = (1 - 2 * (y * y + z * z)) * sx, b = 2 * (x * y - z * w) * sy, c = 2 * (x * z + y * w) * sz, d = from[o]
      const e = 2 * (x * y + z * w) * sx, f = (1 - 2 * (x * x + z * z)) * sy, g = 2 * (y * z - x * w) * sz, h = from[o + 1]
      const j = 2 * (x * z - y * w) * sx, k = 2 * (y * z + x * w) * sy, l = (1 - 2 * (x * x + y * y)) * sz, n = from[o + 2]
      if (p < 0) { to[m] = a; to[m + 1] = b; to[m + 2] = c; to[m + 3] = d; to[m + 4] = e; to[m + 5] = f; to[m + 6] = g; to[m + 7] = h; to[m + 8] = j; to[m + 9] = k; to[m + 10] = l; to[m + 11] = n; continue }
      for (let r = 0; r < 12; r += 4) {
        const u = to[p + r], v = to[p + r + 1], t = to[p + r + 2]
        to[m + r] = u * a + v * e + t * j; to[m + r + 1] = u * b + v * f + t * k; to[m + r + 2] = u * c + v * g + t * l; to[m + r + 3] = u * d + v * h + t * n + to[p + r + 3]
      }
    }
  }
}
const AXIS = [2, 0, 1], SIGN = [1, -1, 1]

function play(channels: readonly Channel[], time: number, out: Float32Array): void {
  for (const { node, path, times, values, how } of channels) {
    const n = WIDTH[path], to = node * 10 + START[path], last = times.length - 1, size = how === 2 ? n * 3 : n, mid = how === 2 ? n : 0
    let low = 0, high = last
    while (low < high) { const half = (low + high + 1) >> 1; if (times[half] <= time) low = half; else high = half - 1 }
    const a = low * size + mid
    const long = low < last ? times[low + 1] - times[low] : 0, k = long > 0 ? Math.max(0, (time - times[low]) / long) : 0
    if (!k || how === 1) { for (let i = 0; i < n; i++) out[to + i] = values[a + i]; continue }
    const b = a + size
    if (how === 2) {
      const k2 = k * k, k3 = k2 * k, p = 2 * k3 - 3 * k2 + 1, m = (k3 - 2 * k2 + k) * long, q = -2 * k3 + 3 * k2, l = (k3 - k2) * long
      for (let i = 0; i < n; i++) out[to + i] = p * values[a + i] + m * values[a + n + i] + q * values[b + i] + l * values[b - n + i]
      if (path === 1) whole(out, to)
    } else if (path === 1) between(values, a, values, b, k, out, to)
    else for (let i = 0; i < n; i++) out[to + i] = values[a + i] + (values[b + i] - values[a + i]) * k
  }
}

function blend(a: Float32Array, b: Float32Array, k: number): void {
  for (let o = 0; o < a.length; o += 10) {
    for (const i of MIXED) a[o + i] += (b[o + i] - a[o + i]) * k
    between(a, o + 3, b, o + 3, k, a, o + 3)
  }
}
const MIXED = [0, 1, 2, 7, 8, 9]

const whole = (q: Float32Array, o: number) => {
  const long = Math.hypot(q[o], q[o + 1], q[o + 2], q[o + 3]) || 1
  for (let i = 0; i < 4; i++) q[o + i] /= long
}
/** Turns evenly from one to the other, the short way around. */
function between(a: Float32Array, i: number, b: Float32Array, j: number, k: number, out: Float32Array, o: number): void {
  let dot = a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2] + a[i + 3] * b[j + 3]
  const s = dot < 0 ? -1 : 1
  dot = Math.min(1, dot * s)
  let u = 1 - k, v = k * s
  if (dot < 0.9995) { const angle = Math.acos(dot), sin = Math.sin(angle); u = Math.sin(u * angle) / sin; v = Math.sin(k * angle) / sin * s }
  for (let n = 0; n < 4; n++) out[o + n] = a[i + n] * u + b[j + n] * v
  whole(out, o)
}
