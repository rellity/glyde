// Shapes with depth. x and y are those of the map, and the third number is up.

import { color, type ColorInput } from '../core/color'
import type { Skeleton } from './skeleton'

/** Words for each corner: place, direction, color, place in the picture, four joints, how much each of them counts, and how much it shines. */
export const MESH_STRIDE = 12

let pictures = 0
/** What a mesh from a file wears. */
export class Picture {
  readonly id = ++pictures
  /** Itself, and then always half as large. Only one for pixel art, which is never blended. */
  readonly levels: { width: number; height: number; pixels: Uint8ClampedArray<ArrayBuffer> }[]
  constructor(width: number, height: number, pixels: Uint8ClampedArray<ArrayBuffer>, crisp: boolean) {
    this.levels = [{ width, height, pixels }]
    while (!crisp && Math.max(width, height) > 1) {
      const from = this.levels.at(-1)!, w = Math.max(1, width >> 1), h = Math.max(1, height >> 1), out = new Uint8ClampedArray(w * h * 4)
      const right = width > 1 ? 4 : 0, below = height > 1 ? width * 4 : 0
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const a = (y * 2 * width * (below ? 1 : 0) + x * 2 * (right ? 1 : 0)) * 4, o = (y * w + x) * 4, p = from.pixels
        for (let k = 0; k < 4; k++) out[o + k] = (p[a + k] + p[a + right + k] + p[a + below + k] + p[a + right + below + k]) / 4
      }
      this.levels.push({ width: w, height: h, pixels: out })
      width = w; height = h
    }
  }
}
/** Some triangles of a mesh that are drawn together. */
export interface MeshPart {
  first: number
  count: number
  picture: Picture | null
  /** Seen from behind too. */
  both: boolean
  /** One can see through some of it. */
  holes: boolean
}

export interface MeshOptions {
  /** How many sides something round has. Up to 8 they stay flat, for a carved look. */
  sides?: number
}
export interface GroundOptions {
  left: number; top: number; right: number; bottom: number
  /** Side of one square. Smaller ones follow the hills better. */
  cell?: number
  height?: (x: number, y: number) => number
  color: ColorInput | ((x: number, y: number, height: number) => ColorInput)
}
type Point = readonly [x: number, y: number, up: number]

let ids = 0

/**
 * A shape with depth, for `Model`. Make it from simple ones: each stands on 0, 0 and has its size and color.
 * `move`, `turn`, `scale` and `paint` give a new mesh, and `Mesh.join` makes many into one, which is much faster to draw.
 */
export class Mesh {
  readonly id = ++ids
  /** From 0, 0, 0 to the corner that is farthest away. */
  radius = 0
  /** Of a model that can move. */
  skeleton: Skeleton | null = null
  private file = false
  constructor(public corners: Float32Array<ArrayBuffer>, public triangles: Uint32Array<ArrayBuffer>, public parts: MeshPart[] = [{ first: 0, count: triangles.length, picture: null, both: false, holes: seeThrough(corners) }]) {
    let far = 0
    for (let i = 0; i < corners.length; i += MESH_STRIDE) far = Math.max(far, corners[i] ** 2 + corners[i + 1] ** 2 + corners[i + 2] ** 2)
    this.radius = Math.sqrt(far)
  }
  /** For a file, which comes later. */
  static empty(): Mesh { const m = new Mesh(new Float32Array(0), new Uint32Array(0)); m.file = true; return m }
  fill(corners: Float32Array<ArrayBuffer>, triangles: Uint32Array<ArrayBuffer>, parts: MeshPart[], skeleton: Skeleton | null, radius: number): void {
    Object.assign(this, { corners, triangles, parts, skeleton, radius })
  }
  /** Counts up when the corners changed after they were made. */
  version = 0
  /** For `tall` of a file. A skeleton does it for its corners. */
  resize(k: number): void {
    this.radius *= k
    if (this.skeleton) { this.skeleton.scale *= k; return }
    for (let i = 0; i < this.corners.length; i += MESH_STRIDE) for (let n = 0; n < 3; n++) this.corners[i + n] *= k
    this.version++
  }

  /** A box: along x, along y, and how high. */
  static box(width: number, depth: number, height: number, fill: ColorInput = '#fff'): Mesh {
    const b = new Builder(fill), x = width / 2, y = depth / 2, h = height
    b.face([-x, -y, h], [x, -y, h], [x, y, h], [-x, y, h])
    b.face([-x, -y, 0], [-x, y, 0], [x, y, 0], [x, -y, 0])
    b.face([x, -y, 0], [x, y, 0], [x, y, h], [x, -y, h])
    b.face([-x, y, 0], [-x, -y, 0], [-x, -y, h], [-x, y, h])
    b.face([x, y, 0], [-x, y, 0], [-x, y, h], [x, y, h])
    b.face([-x, -y, 0], [x, -y, 0], [x, -y, h], [-x, -y, h])
    return b.done()
  }
  /** A tube with closed ends, or part of a cone when `top` is another radius. */
  static tube(radius: number, height: number, fill: ColorInput = '#fff', { sides = 12, top = radius }: MeshOptions & { top?: number } = {}): Mesh {
    const b = new Builder(fill), lean = (radius - top) / height
    const at = (i: number, r: number, h: number): Point => [Math.cos(i / sides * Math.PI * 2) * r, Math.sin(i / sides * Math.PI * 2) * r, h]
    const out = (i: number): Point => { const a = i / sides * Math.PI * 2; return [Math.cos(a), Math.sin(a), lean] }
    for (let i = 0; i < sides; i++) {
      const round = sides > 8 ? [out(i), out(i + 1), out(i + 1), out(i)] : undefined
      b.face(at(i, radius, 0), at(i + 1, radius, 0), at(i + 1, top, height), at(i, top, height), round)
      if (radius > 0) b.face([0, 0, 0], at(i + 1, radius, 0), at(i, radius, 0))
      if (top > 0) b.face([0, 0, height], at(i, top, height), at(i + 1, top, height))
    }
    return b.done()
  }
  static cone(radius: number, height: number, fill: ColorInput = '#fff', options: MeshOptions = {}): Mesh {
    return Mesh.tube(radius, height, fill, { ...options, top: 0 })
  }
  static ball(radius: number, fill: ColorInput = '#fff', { sides = 12 }: MeshOptions = {}): Mesh {
    const b = new Builder(fill), rings = Math.max(2, Math.round(sides / 2))
    const way = (i: number, r: number): Point => {
      const a = i / sides * Math.PI * 2, h = r / rings * Math.PI
      return [Math.cos(a) * Math.sin(h), Math.sin(a) * Math.sin(h), -Math.cos(h)]
    }
    const at = (p: Point): Point => [p[0] * radius, p[1] * radius, (p[2] + 1) * radius]
    for (let r = 0; r < rings; r++) for (let i = 0; i < sides; i++) {
      const p = [way(i, r), way(i + 1, r), way(i + 1, r + 1), way(i, r + 1)]
      b.face(at(p[0]), at(p[1]), at(p[2]), at(p[3]), sides > 8 ? p : undefined)
    }
    return b.done()
  }
  /** Land with hills. Give the same `height` to the `ground` of the view, and everything stands on it. */
  static ground({ left, top, right, bottom, cell = 32, height = () => 0, color: fill }: GroundOptions): Mesh {
    const columns = Math.ceil((right - left) / cell), rows = Math.ceil((bottom - top) / cell)
    const corners = new Float32Array((columns + 1) * (rows + 1) * MESH_STRIDE), words = new Uint32Array(corners.buffer)
    const triangles = new Uint32Array(columns * rows * 6)
    let o = 0
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= columns; c++, o += MESH_STRIDE) {
      const x = left + c * cell, y = top + r * cell, h = height(x, y), near = cell / 2
      const a = height(x - near, y) - height(x + near, y), b = height(x, y - near) - height(x, y + near), long = Math.hypot(a, b, cell)
      corners.set([x, y, h, a / long, b / long, cell / long], o)
      words[o + 6] = color(typeof fill === 'function' ? fill(x, y, h) : fill)
    }
    o = 0
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
      const i = r * (columns + 1) + c, j = i + columns + 1
      triangles.set([i, i + 1, j + 1, i, j + 1, j], o)
      o += 6
    }
    return new Mesh(corners, triangles)
  }

  static join(...meshes: Mesh[]): Mesh {
    const corners = new Float32Array(meshes.reduce((n, m) => n + m.corners.length, 0)), triangles = new Uint32Array(meshes.reduce((n, m) => n + m.triangles.length, 0))
    const parts: MeshPart[] = []
    let c = 0, t = 0
    for (const m of meshes) {
      m.own()
      for (const p of m.parts) {
        const last = parts.at(-1)
        if (last && last.picture === p.picture && last.both === p.both && last.holes === p.holes) last.count += p.count
        else parts.push({ ...p, first: t + p.first })
      }
      // As words, because a color read as a number can be NaN, and come out as another one.
      new Uint32Array(corners.buffer).set(new Uint32Array(m.corners.buffer), c)
      for (let i = 0; i < m.triangles.length; i++) triangles[t + i] = m.triangles[i] + c / MESH_STRIDE
      c += m.corners.length
      t += m.triangles.length
    }
    return new Mesh(corners, triangles, parts)
  }

  private own(): void { if (this.file) throw new Error('The mesh of a file cannot be changed or joined. Use tall(), the Transform, or children.') }
  private each(change: (corner: Float32Array, words: Uint32Array) => void, mirrored = false): Mesh {
    this.own()
    const corners = new Float32Array(this.corners.buffer.slice(0)), triangles = this.triangles.slice()
    for (let i = 0; i < corners.length; i += MESH_STRIDE) change(corners.subarray(i, i + MESH_STRIDE), new Uint32Array(corners.buffer, i * 4, MESH_STRIDE))
    // The front of a triangle is where its corners go around clockwise.
    if (mirrored) for (let i = 0; i < triangles.length; i += 3) { const a = triangles[i]; triangles[i] = triangles[i + 1]; triangles[i + 1] = a }
    return new Mesh(corners, triangles)
  }
  move(x: number, y: number, up = 0): Mesh { return this.each((c) => { c[0] += x; c[1] += y; c[2] += up }) }
  /** Around the 0, 0 it stands on: `rotation` as on the map, `tilt` lifts its front, which is +x, and `roll` leans to the side. */
  turn(rotation: number, tilt = 0, roll = 0): Mesh {
    const m = turned(new Float64Array(12), 0, 0, 0, rotation, tilt, roll, 1)
    return this.each((c) => {
      for (const o of [0, 3]) {
        const x = c[o], y = c[o + 1], h = c[o + 2]
        for (let k = 0; k < 3; k++) c[o + k] = m[k * 4] * x + m[k * 4 + 1] * y + m[k * 4 + 2] * h
      }
    })
  }
  scale(x: number, y = x, up = x): Mesh {
    return this.each((c) => {
      c[0] *= x; c[1] *= y; c[2] *= up
      const a = c[3] / x, b = c[4] / y, h = c[5] / up, long = Math.hypot(a, b, h) || 1
      c[3] = a / long; c[4] = b / long; c[5] = h / long
    }, x * y * up < 0)
  }
  paint(fill: ColorInput): Mesh { const word = color(fill); return this.each((_, words) => { words[6] = word }) }
}

/** Writes three rows of a matrix: how something is turned, how large it is, and where. */
export function turned<T extends Float32Array | Float64Array>(m: T, x: number, y: number, up: number, rotation: number, tilt: number, roll: number, scale: number): T {
  const c = Math.cos(rotation), s = Math.sin(rotation), ct = Math.cos(tilt), st = Math.sin(tilt), cr = Math.cos(roll), sr = Math.sin(roll)
  m[0] = c * ct * scale; m[1] = (-s * cr - c * st * sr) * scale; m[2] = (-c * st * cr + s * sr) * scale; m[3] = x
  m[4] = s * ct * scale; m[5] = (c * cr - s * st * sr) * scale; m[6] = (-s * st * cr - c * sr) * scale; m[7] = y
  m[8] = st * scale; m[9] = ct * sr * scale; m[10] = ct * cr * scale; m[11] = up
  return m
}

/** Has any color some alpha? */
function seeThrough(corners: Float32Array<ArrayBuffer>): boolean {
  const words = new Uint32Array(corners.buffer)
  for (let i = 6; i < words.length; i += MESH_STRIDE) if (words[i] >>> 24 < 255) return true
  return false
}

class Builder {
  private numbers: number[] = []
  private triangles: number[] = []
  private word: number
  constructor(fill: ColorInput) { this.word = color(fill) }
  /** Three or four corners, clockwise when seen from outside with x to the right and y down. */
  face(a: Point, b: Point, c: Point, d?: Point, normals?: readonly Point[]): void {
    const points = d ? [a, b, c, d] : [a, b, c], first = this.numbers.length / 6
    // The middle of a ball has faces with two corners at the same place.
    const same = (p: Point, q: Point) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-6
    const [p, q, r] = d && same(a, b) ? [b, c, d] : [a, b, c]
    const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]]
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    points.forEach((at, i) => {
      const [x, y, h] = normals?.[i] ?? n, long = Math.hypot(x, y, h) || 1
      this.numbers.push(...at, x / long, y / long, h / long)
    })
    if (!d) this.triangles.push(first, first + 1, first + 2)
    else {
      if (!same(a, b)) this.triangles.push(first, first + 1, first + 2)
      if (!same(c, d)) this.triangles.push(first, first + 2, first + 3)
    }
  }
  done(): Mesh {
    const count = this.numbers.length / 6, corners = new Float32Array(count * MESH_STRIDE), words = new Uint32Array(corners.buffer)
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 6; k++) corners[i * MESH_STRIDE + k] = this.numbers[i * 6 + k]
      words[i * MESH_STRIDE + 6] = this.word
    }
    return new Mesh(corners, new Uint32Array(this.triangles))
  }
}
