// Pictures bent into any shape: flags, water, a page that turns.

import { alpha, channels, color, type Color, type ColorInput } from './core/color'
import type { Quads } from './gpu/quads'
import type { Sheet } from './gpu/sheet'
import { triangles as cut } from './polygon'
import { Group, PAINT, type GroupOptions, type Painting, type Place } from './thing'

export interface MeshShape {
  /** x, y, x, y and so on. */
  points: readonly number[]
  /** The place of each point in the picture, also as x and y, from 0 to 1. Without it, the picture is as large as the points reach. */
  uv?: readonly number[] | null
  /** Three points each, by their number. Without it, the points go around a shape as in `polygon`. */
  triangles?: readonly number[] | null
  /** A color for each point, over the picture. Alone they make soft gradients. */
  colors?: readonly ColorInput[] | null
}

export interface MeshOptions extends GroupOptions { frame?: number; tint?: ColorInput; glow?: boolean }

/** A picture on triangles, seen from its place. Without a sheet, only the colors. All of it can change at any time, with new lists. `grid()` makes even ones. */
export class Mesh extends Group {
  points: readonly number[]
  uv: readonly number[] | null
  triangles: readonly number[] | null
  colors: readonly ColorInput[] | null
  frame: number
  tint: ColorInput
  glow: boolean
  constructor(public sheet: Sheet | null, { points, uv = null, triangles = null, colors = null }: MeshShape, options: MeshOptions = {}) {
    super(options)
    this.points = points; this.uv = uv; this.triangles = triangles; this.colors = colors
    this.frame = options.frame ?? 0; this.tint = options.tint ?? 0xffffffff; this.glow = options.glow ?? false
  }
  [PAINT]({ quads }: Painting, at: Place): void { drawShape(quads, this, this.sheet, this.frame, color(this.tint), this.glow, at) }
}

/** Triangles never change on their own, so their edges are looked up once. */
const known = new WeakMap<object, Uint8Array>()
/** For each triangle, which of its sides no other one has. Those are the edge of the whole, and get soft. */
function edges(list: readonly number[]): Uint8Array {
  let out = known.get(list)
  if (out) return out
  const count = new Map<number, number>()
  const key = (a: number, b: number) => Math.min(a, b) * 65536 + Math.max(a, b)
  const each = (f: (triangle: number, side: number, k: number) => void) => {
    for (let i = 0; i + 2 < list.length; i += 3) for (let s = 0; s < 3; s++) f(i / 3, s, key(list[i + s], list[i + (s + 1) % 3]))
  }
  each((_, __, k) => { count.set(k, (count.get(k) ?? 0) + 1) })
  out = new Uint8Array(list.length / 3)
  each((t, s, k) => { if (count.get(k) === 1) out![t] |= 1 << s })
  known.set(list, out)
  return out
}
const around = new WeakMap<object, readonly number[]>()

export function drawShape(quads: Quads, { points, uv, triangles, colors }: MeshShape, sheet: Sheet | null, frame: number, tint: Color, glow: boolean, at: Place): void {
  const n = points.length / 2
  if (n < 3 || (sheet && !sheet.width)) return
  let list = triangles
  if (!list) { list = around.get(points) ?? [...cut(points).corners]; around.set(points, list) }
  const soft = edges(list)
  const c = Math.cos(at.rotation) * at.scale, s = Math.sin(at.rotation) * at.scale
  const x = (i: number) => at.x + points[i * 2] * c - points[i * 2 + 1] * s, y = (i: number) => at.y + points[i * 2] * s + points[i * 2 + 1] * c
  const rect = sheet ? sheet.rect(frame) : NONE
  const [u0, v0, u1, v1] = rect
  let left = 0, top = 0, wide = 1, high = 1
  if (sheet && !uv) {
    let right = -Infinity, bottom = -Infinity
    left = top = Infinity
    for (let i = 0; i < n; i++) {
      left = Math.min(left, points[i * 2]); right = Math.max(right, points[i * 2])
      top = Math.min(top, points[i * 2 + 1]); bottom = Math.max(bottom, points[i * 2 + 1])
    }
    wide = right - left || 1; high = bottom - top || 1
  }
  const from = uv ?? points
  const u = (i: number) => u0 + (from[i * 2] - left) / wide * (u1 - u0), v = (i: number) => v0 + (from[i * 2 + 1] - top) / high * (v1 - v0)
  const [r, g, b, a] = channels(tint)
  const shade = (i: number): Color => {
    if (!colors) return tint
    const own = color(colors[i] ?? tint)
    if (tint === 0xffffffff) return own
    const p = channels(own)
    return alpha(((p[0] * r / 255) | ((p[1] * g / 255) << 8) | ((p[2] * b / 255) << 16)) >>> 0, p[3] * a)
  }
  for (let t = 0; t + 2 < list.length; t += 3) {
    const i = list[t], j = list[t + 1], k = list[t + 2]
    quads.bend(x(i), y(i), x(j), y(j), x(k), y(k), u(i), v(i), u(j), v(j), u(k), v(k), shade(i), shade(j), shade(k), soft[t / 3], glow, sheet, rect)
  }
}
const NONE = [0, 0, 1, 1] as [number, number, number, number]

const grids = new Map<string, { uv: number[]; triangles: number[] }>()
/**
 * An even net of `columns` by `rows` for a Mesh. `bend` says where a point of it is, by its place in the picture from 0 to 1:
 *
 *     Object.assign(flag, grid(12, 6, (u, v) => [u * 90, v * 50 + Math.sin(u * 6 - time * 4) * u * 6]))
 */
export function grid(columns: number, rows: number, bend: (u: number, v: number) => readonly [x: number, y: number]): { points: number[]; uv: readonly number[]; triangles: readonly number[] } {
  const key = `${columns} ${rows}`
  let net = grids.get(key)
  if (!net) {
    net = { uv: [], triangles: [] }
    for (let y = 0; y <= rows; y++) for (let x = 0; x <= columns; x++) net.uv.push(x / columns, y / rows)
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        const a = y * (columns + 1) + x, b = a + 1, c = a + columns + 1, d = c + 1
        net.triangles.push(a, b, d, a, d, c)
      }
    }
    grids.set(key, net)
  }
  const points: number[] = []
  for (let i = 0; i < net.uv.length; i += 2) points.push(...bend(net.uv[i], net.uv[i + 1]))
  return { points, uv: net.uv, triangles: net.triangles }
}
