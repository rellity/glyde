// Writes .glb files with joints and animations, from the simple shapes of the engine.
// x is the front, y is to the right and the third number is up, as in the game.

import { Mesh } from 'glyde'
import { MESH_STRIDE } from '../../packages/glyde/src/space/mesh'
import { packGlb } from '../../packages/glyde/src/tool/glb'

type Place = readonly [x: number, y: number, up: number]
export interface Joint { at: Place; parent?: string }
/** How a joint is turned: like `rotation`, `tilt` and `roll`, and moved from where it rests. */
export interface Turn { turn?: number; tilt?: number; roll?: number; move?: Place }
export interface Clip { seconds: number; /** From 0 to 1. The last moment is the first of a clip that repeats. */ pose(t: number): Record<string, Turn> }
/** Which joints a corner follows, and how much. */
export type Follow = string | ((at: Place) => Record<string, number>)

/** One unit of the game is this many meters, so that others can open the file too. */
const METER = 1 / 30
const KEYS = 24
const axes = ([x, y, up]: Place, k = 1) => [-y * k || 0, up * k, x * k]

type Quaternion = [number, number, number, number]
const about = (axis: number, angle: number): Quaternion => { const q: Quaternion = [0, 0, 0, Math.cos(angle / 2)]; q[axis] = Math.sin(angle / 2); return q }
const times = ([a, b, c, d]: Quaternion, [e, f, g, h]: Quaternion): Quaternion => [d * e + a * h + b * g - c * f, d * f - a * g + b * h + c * e, d * g + a * f - b * e + c * h, d * h - a * e - b * f - c * g]

export function rig(joints: Record<string, Joint>, pieces: [Mesh, Follow][], clips: Record<string, Clip>): Uint8Array {
  const names = Object.keys(joints), chunks: Buffer[] = [], views: object[] = [], accessors: object[] = []
  let end = 0
  const add = (data: Float32Array | Uint8Array | Uint32Array, type: string, componentType: number, count: number, more = {}) => {
    const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength), full = Buffer.concat([b, Buffer.alloc(-b.length & 3)])
    chunks.push(full)
    views.push({ buffer: 0, byteOffset: end, byteLength: b.length })
    end += full.length
    return accessors.push({ bufferView: views.length - 1, componentType, count, type, ...more }) - 1
  }
  const at: number[] = [], normal: number[] = [], color: number[] = [], who: number[] = [], much: number[] = [], triangles: number[] = []
  for (const [mesh, follow] of pieces) {
    const { corners, triangles: t } = mesh, words = new Uint8Array(corners.buffer), first = at.length / 3
    for (let i = 0; i < corners.length; i += MESH_STRIDE) {
      const place: Place = [corners[i], corners[i + 1], corners[i + 2]]
      at.push(...axes(place, METER))
      normal.push(...axes([corners[i + 3], corners[i + 4], corners[i + 5]]))
      // The format counts light.
      for (let k = 0; k < 3; k++) color.push((words[(i + 6) * 4 + k] / 255) ** 2.2)
      const found = Object.entries(typeof follow === 'string' ? { [follow]: 1 } : follow(place)).filter(([, w]) => w > 0.001).slice(0, 4)
      const sum = found.reduce((n, [, w]) => n + w, 0)
      for (let k = 0; k < 4; k++) { who.push(found[k] ? names.indexOf(found[k][0]) : 0); much.push(found[k] ? found[k][1] / sum : 0) }
    }
    for (let i = 0; i < t.length; i += 3) triangles.push(first + t[i], first + t[i + 2], first + t[i + 1])
  }
  const count = at.length / 3, low = [0, 1, 2].map((k) => at.reduce((a, v, i) => (i % 3 === k ? Math.min(a, v) : a), Infinity)), high = [0, 1, 2].map((k) => at.reduce((a, v, i) => (i % 3 === k ? Math.max(a, v) : a), -Infinity))
  const float = (v: number[]) => Float32Array.from(v)
  const attributes = {
    POSITION: add(float(at), 'VEC3', 5126, count, { min: low.map(Math.fround), max: high.map(Math.fround) }), NORMAL: add(float(normal), 'VEC3', 5126, count), COLOR_0: add(float(color), 'VEC3', 5126, count),
    JOINTS_0: add(Uint8Array.from(who), 'VEC4', 5121, count), WEIGHTS_0: add(float(much), 'VEC4', 5126, count),
  }
  const indices = add(Uint32Array.from(triangles), 'SCALAR', 5125, triangles.length)
  const inverse = add(float(names.flatMap((n) => { const [x, y, z] = axes(joints[n].at, METER); return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1] })), 'MAT4', 5126, names.length)
  const rest = (n: string): Place => { const { at, parent } = joints[n], p = parent ? joints[parent].at : [0, 0, 0]; return [at[0] - p[0], at[1] - p[1], at[2] - p[2]] }
  const nodes = [
    ...names.map((name) => ({ name, translation: axes(rest(name), METER), children: names.flatMap((n, i) => (joints[n].parent === name ? [i] : [])) })).map((n) => (n.children.length ? n : { ...n, children: undefined })),
    { name: 'Mesh', mesh: 0, skin: 0 },
  ]
  const animations = Object.entries(clips).map(([name, { seconds, pose }]) => {
    const poses = Array.from({ length: KEYS + 1 }, (_, i) => pose(i / KEYS)), input = add(float(poses.map((_, i) => i / KEYS * seconds)), 'SCALAR', 5126, KEYS + 1, { min: [0], max: [Math.fround(seconds)] })
    const samplers: object[] = [], channels: object[] = []
    const track = (node: number, path: string, output: number) => { channels.push({ sampler: samplers.push({ input, output }) - 1, target: { node, path } }) }
    names.forEach((n, node) => {
      if (poses.some((p) => p[n]?.tilt || p[n]?.turn || p[n]?.roll)) {
        const q = poses.flatMap((p) => { const { turn = 0, tilt = 0, roll = 0 } = p[n] ?? {}; return times(times(about(1, -turn), about(0, -tilt)), about(2, -roll)) })
        track(node, 'rotation', add(float(q), 'VEC4', 5126, KEYS + 1))
      }
      if (poses.some((p) => p[n]?.move)) track(node, 'translation', add(float(poses.flatMap((p) => { const r = rest(n), m = p[n]?.move ?? [0, 0, 0]; return axes([r[0] + m[0], r[1] + m[1], r[2] + m[2]], METER) })), 'VEC3', 5126, KEYS + 1))
    })
    return { name, samplers, channels }
  })
  return packGlb({
    asset: { version: '2.0', generator: 'lanterns/tools/make.ts' }, scene: 0, scenes: [{ nodes: [...names.flatMap((n, i) => (joints[n].parent ? [] : [i])), names.length] }], nodes,
    meshes: [{ primitives: [{ attributes, indices, material: 0 }] }], materials: [{ pbrMetallicRoughness: { metallicFactor: 0 } }],
    skins: [{ joints: names.map((_, i) => i), inverseBindMatrices: inverse }], animations, accessors, bufferViews: views, buffers: [{ byteLength: end }],
  }, Buffer.concat(chunks))
}

/** A round limb through some rings, each with its place and radius. It bends where its joints meet. */
export function limb(rings: [at: Place, radius: number][], fill: `#${string}`, sides = 8): Mesh {
  return Mesh.join(...rings.slice(1).map(([b, r2], i) => {
    const [a, r1] = rings[i], [low, high] = a[2] <= b[2] ? [[a, r1], [b, r2]] as const : [[b, r2], [a, r1]] as const, h = Math.max(0.01, high[0][2] - low[0][2])
    const tube = Mesh.tube(low[1], h, fill, { sides, top: high[1] }).turn(Math.PI / sides)
    const { corners } = tube
    // Leaned over by moving its upper end, so that the rings stay flat and meet.
    for (let c = 0; c < corners.length; c += MESH_STRIDE) { const k = corners[c + 2] / h; corners[c] += low[0][0] + (high[0][0] - low[0][0]) * k; corners[c + 1] += low[0][1] + (high[0][1] - low[0][1]) * k; corners[c + 2] += low[0][2] }
    return new Mesh(corners, tube.triangles)
  }))
}
/** Moves from one joint over to the next around a height. */
export const over = (below: string, above: string, height: number, soft: number): Follow => ([, , up]) => { const k = Math.min(1, Math.max(0, (up - height) / soft / 2 + 0.5)), s = k * k * (3 - 2 * k); return { [below]: 1 - s, [above]: s } }
