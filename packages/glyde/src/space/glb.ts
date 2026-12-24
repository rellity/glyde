// Reads .glb files, the kind of model that Blender and most others can write. After the official
// description: https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html
// In such a file y is up and z is the front. Here x is the front, y is to the right, and the third number is up.

import { MESH_STRIDE } from './mesh'
import { Skeleton, type Channel } from './skeleton'

interface Texture { index: number; texCoord?: number; extensions?: { KHR_texture_transform?: { offset?: number[]; rotation?: number; scale?: number[]; texCoord?: number } } }
interface Json {
  extensionsRequired?: string[]
  buffers?: { byteLength: number; uri?: string }[]
  bufferViews?: { byteOffset?: number; byteLength: number; byteStride?: number }[]
  accessors?: {
    bufferView?: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean
    sparse?: { count: number; indices: { bufferView: number; byteOffset?: number; componentType: number }; values: { bufferView: number; byteOffset?: number } }
  }[]
  images?: { bufferView?: number; uri?: string; mimeType?: string }[]
  samplers?: { magFilter?: number }[]
  textures?: { source?: number; sampler?: number; extensions?: { EXT_texture_webp?: { source: number } } }[]
  materials?: {
    pbrMetallicRoughness?: { baseColorFactor?: number[]; baseColorTexture?: Texture }
    emissiveFactor?: number[]; emissiveTexture?: Texture; alphaMode?: string; alphaCutoff?: number; doubleSided?: boolean
    extensions?: { KHR_materials_emissive_strength?: { emissiveStrength?: number } }
  }[]
  meshes?: { primitives: { attributes: Record<string, number>; indices?: number; material?: number; mode?: number }[] }[]
  nodes?: { name?: string; children?: number[]; mesh?: number; skin?: number; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }[]
  skins?: { joints: number[]; inverseBindMatrices?: number }[]
  scenes?: { nodes?: number[] }[]
  scene?: number
  animations?: { name?: string; channels: { sampler: number; target: { node?: number; path: string } }[]; samplers: { input: number; output: number; interpolation?: string }[] }[]
}

/** Which picture a part of a mesh wears, and what its see-through places mean. */
export interface Skin { image: number; /** Below this it is not there, and above it is solid. 0 for half solid ones, -1 when nothing is see-through. */ cut: number; crisp: boolean }
export interface GlbPart { first: number; count: number; skin: Skin | null; both: boolean; holes: boolean }
export interface Glb {
  corners: Float32Array<ArrayBuffer>
  triangles: Uint32Array<ArrayBuffer>
  parts: GlbPart[]
  /** The bytes of its pictures, as PNG or JPEG. */
  images: Uint8Array<ArrayBuffer>[]
  skeleton: Skeleton | null
  clips: { name: string; seconds: number; channels: Channel[] }[]
  /** From its feet to its head, in its own size. */
  height: number
  /** From 0, 0, 0 to the corner that is farthest away. */
  radius: number
}

const KNOWN = ['KHR_materials_emissive_strength', 'KHR_texture_transform', 'KHR_mesh_quantization', 'KHR_materials_unlit', 'EXT_texture_webp', 'KHR_materials_specular', 'KHR_materials_ior']
const SIZES: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
const BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }

/** The two halves of a file: what is in it, and its numbers. */
export function openGlb(bytes: Uint8Array): { json: Json; data: Uint8Array } {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.length < 20 || v.getUint32(0, true) !== 0x46546c67) throw new Error('This is not a .glb file.')
  if (v.getUint32(4, true) !== 2) throw new Error('Only version 2 of this format is known.')
  let json: Json | null = null, data = new Uint8Array(0)
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = v.getUint32(at, true), kind = v.getUint32(at + 4, true)
    if (at + 8 + size > bytes.length) throw new Error('It is damaged: the end is missing.')
    const part = bytes.subarray(at + 8, at + 8 + size) as Uint8Array<ArrayBuffer>
    if (kind === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(part)) as Json
    else if (kind === 0x004e4942 && !data.length) data = part
    at += 8 + size
  }
  if (!json) throw new Error('It is damaged: the description is missing.')
  return { json, data }
}

export function readGlb(bytes: Uint8Array): Glb {
  const { json, data } = openGlb(bytes)
  const strange = json.extensionsRequired?.filter((e) => !KNOWN.includes(e)) ?? []
  if (strange.length) throw new Error(`It needs ${strange.join(' and ')}, which is not known here. ${strange.some((e) => /draco|meshopt/i.test(e)) ? 'Export it without compression.' : 'Export it without that.'}`)
  if (json.buffers?.some((b) => b.uri)) throw new Error('A part of it is in another file. Export it as one .glb file.')
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)

  const number = (at: number, kind: number): number =>
    kind === 5126 ? view.getFloat32(at, true) : kind === 5125 ? view.getUint32(at, true) : kind === 5123 ? view.getUint16(at, true) : kind === 5122 ? view.getInt16(at, true) : kind === 5121 ? view.getUint8(at) : view.getInt8(at)
  /** A list of the file, as plain numbers. */
  const list = (index: number): { n: number; count: number; values: Float64Array } => {
    const a = json.accessors?.[index]
    if (!a) throw new Error('It is damaged: a list is missing.')
    const n = SIZES[a.type], size = BYTES[a.componentType], values = new Float64Array(a.count * n)
    const most = a.normalized ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[a.componentType] ?? 1 : 1
    const start = (view: number, more = 0) => (json.bufferViews![view].byteOffset ?? 0) + more
    const get = (at: number) => (a.normalized ? Math.max(-1, number(at, a.componentType) / most) : number(at, a.componentType))
    if (a.bufferView !== undefined) {
      const from = start(a.bufferView, a.byteOffset), step = json.bufferViews![a.bufferView].byteStride ?? size * n
      if (from + step * (a.count - 1) + size * n > data.length) throw new Error('It is damaged: a list is too short.')
      for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) values[i * n + k] = get(from + i * step + k * size)
    }
    if (a.sparse) {
      const { count, indices, values: v } = a.sparse, where = start(indices.bufferView, indices.byteOffset), what = start(v.bufferView, v.byteOffset)
      for (let i = 0; i < count; i++) {
        const to = number(where + i * BYTES[indices.componentType], indices.componentType)
        for (let k = 0; k < n; k++) values[to * n + k] = get(what + (i * n + k) * size)
      }
    }
    return { n, count: a.count, values }
  }

  // The nodes that can be seen, with parents before their children.
  const nodes = json.nodes ?? [], order: number[] = [], parents: number[] = [], place = new Map<number, number>()
  const visit = (node: number, parent: number) => {
    if (place.has(node) || !nodes[node]) return
    const me = order.push(node) - 1
    place.set(node, me)
    parents.push(parent)
    for (const c of nodes[node].children ?? []) visit(c, me)
  }
  const roots = json.scenes?.[json.scene ?? 0]?.nodes ?? nodes.map((_, i) => i).filter((i) => !nodes.some((n) => n.children?.includes(i)))
  for (const r of roots) visit(r, -1)

  const rest = new Float32Array(order.length * 10)
  order.forEach((node, i) => rest.set(trs(nodes[node]), i * 10))
  const skeleton = new Skeleton(parents, rest, order.map((n, i) => nodes[n].name ?? `node ${i}`))
  const clips = (json.animations ?? []).map((a, i) => {
    const channels = a.channels.flatMap(({ sampler, target }): Channel[] => {
      const node = place.get(target.node ?? -1), path = ['translation', 'rotation', 'scale'].indexOf(target.path)
      if (node === undefined || path < 0) return []
      const { input, output, interpolation = 'LINEAR' } = a.samplers[sampler]
      return [{ node, path: path as 0 | 1 | 2, times: Float32Array.from(list(input).values), values: Float32Array.from(list(output).values), how: interpolation === 'STEP' ? 1 : interpolation === 'CUBICSPLINE' ? 2 : 0 }]
    })
    return { name: a.name || `clip ${i + 1}`, seconds: Math.max(0, ...channels.map((c) => c.times.at(-1) ?? 0)), channels }
  }).filter((c) => c.channels.length)
  const moves = clips.length > 0 || order.some((n) => nodes[n].mesh !== undefined && nodes[n].skin !== undefined)

  // Every mesh of the file becomes one, so that a model is one thing to draw.
  const joints = new Map<string, number>()
  const joint = (node: number, bind: ArrayLike<number> | null) => {
    const key = `${node}:${bind ? Array.from(bind).join() : ''}`
    let found = joints.get(key)
    if (found === undefined) {
      joints.set(key, (found = joints.size))
      skeleton.addJoint(node, bind)
    }
    return found
  }
  interface Piece { skin: Skin | null; both: boolean; holes: boolean; corners: number[]; triangles: number[]; /** Colors, joints and weights, as words. */ words: number[] }
  const pieces = new Map<string, Piece>()

  order.forEach((index, me) => {
    const node = nodes[index]
    if (node.mesh === undefined) return
    const bind = node.skin === undefined ? null : json.skins![node.skin]
    const inverse = bind?.inverseBindMatrices === undefined ? null : list(bind.inverseBindMatrices).values
    const map = bind ? bind.joints.map((j, i) => joint(place.get(j) ?? 0, inverse && rows(inverse.subarray(i * 16, i * 16 + 16)))) : [moves ? joint(me, null) : 0]
    // Without anything that moves, the place of the node is in its corners already.
    const world = moves ? null : skeleton.world(me)
    const mirrored = !bind && determinant(skeleton.world(me)) < 0
    for (const p of json.meshes![node.mesh].primitives) {
      const mode = p.mode ?? 4
      if (mode < 4 || p.attributes.POSITION === undefined) continue
      const at = list(p.attributes.POSITION)
      let order = p.indices === undefined ? Array.from({ length: at.count }, (_, i) => i) : Array.from(list(p.indices).values)
      if (mode === 5) order = order.slice(2).flatMap((_, i) => (i % 2 ? [order[i + 1], order[i], order[i + 2]] : [order[i], order[i + 1], order[i + 2]]))
      if (mode === 6) order = order.slice(2).flatMap((_, i) => [order[0], order[i + 1], order[i + 2]])
      const optional = (name: string) => (p.attributes[name] === undefined ? null : list(p.attributes[name]))
      const m = json.materials?.[p.material ?? -1] ?? {}, base = m.pbrMetallicRoughness ?? {}
      const shines = (m.emissiveFactor ?? [0, 0, 0]).map((c) => c * (m.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1))
      // Some paint only what shines. With both pictures, the one of what shines is left out.
      const texture = base.baseColorTexture ?? (shines.some(Boolean) ? m.emissiveTexture : undefined)
      const glow = m.emissiveTexture && base.baseColorTexture ? 0 : Math.max(...shines)
      let tint = base.baseColorFactor ?? [1, 1, 1, 1]
      if (glow > 0 && (texture === m.emissiveTexture && texture || glow > Math.max(...tint.slice(0, 3)))) tint = [...shines.map((c) => c / glow), tint[3]]
      const t = texture && json.textures?.[texture.index], image = t && (t.extensions?.EXT_texture_webp?.source ?? t.source)
      const solid = m.alphaMode ?? 'OPAQUE'
      const skin: Skin | null = image === undefined ? null : { image, cut: solid === 'OPAQUE' ? -1 : solid === 'MASK' ? m.alphaCutoff ?? 0.5 : 0, crisp: json.samplers?.[t!.sampler ?? -1]?.magFilter === 9728 }
      if (solid === 'OPAQUE') tint = [...tint.slice(0, 3), 1]
      const both = m.doubleSided === true, holes = solid !== 'OPAQUE'
      const key = `${skin?.image},${skin?.cut},${skin?.crisp},${both},${holes}`
      let piece = pieces.get(key)
      if (!piece) pieces.set(key, (piece = { skin, both, holes, corners: [], triangles: [], words: [] }))

      let normals = optional('NORMAL')?.values ?? null
      const flat = !normals
      if (!normals) {
        // Then every triangle is flat, and has corners of its own.
        normals = new Float64Array(order.length * 3)
        for (let i = 0; i + 2 < order.length; i += 3) {
          const [a, b, c] = [0, 1, 2].map((k) => at.values.subarray(order[i + k] * 3, order[i + k] * 3 + 3))
          const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
          const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
          for (let k = 0; k < 3; k++) normals.set(n, (i + k) * 3)
        }
      }
      const change = texture?.extensions?.KHR_texture_transform
      const uv = optional(`TEXCOORD_${change?.texCoord ?? texture?.texCoord ?? 0}`), colors = optional('COLOR_0'), who = optional('JOINTS_0'), much = optional('WEIGHTS_0')
      const [su, sv] = change?.scale ?? [1, 1], [ou, ov] = change?.offset ?? [0, 0], cr = Math.cos(change?.rotation ?? 0), sr = Math.sin(change?.rotation ?? 0)
      const first = piece.corners.length / MESH_STRIDE
      const turned = world && upright(world)
      for (let i = 0; i < (flat ? order.length : at.count); i++) {
        const from = flat ? order[i] : i, normal = normals.subarray(i * 3, i * 3 + 3)
        let c: number[] = Array.from(at.values.subarray(from * 3, from * 3 + 3)), n: number[] = Array.from(normal)
        if (world) {
          c = axes([0, 4, 8].map((r) => world[r] * c[0] + world[r + 1] * c[1] + world[r + 2] * c[2] + world[r + 3]))
          n = axes([0, 3, 6].map((r) => turned![r] * n[0] + turned![r + 1] * n[1] + turned![r + 2] * n[2]))
        }
        const long = Math.hypot(...n) || 1
        const shade = [0, 1, 2, 3].map((k) => (tint[k] ?? 1) * (colors && k < colors.n ? colors.values[from * colors.n + k] : 1))
        // Colors of the file count light, and those here are like the ones of pictures.
        const [r, g, b] = shade.map((v) => Math.round(Math.min(1, Math.max(0, v)) ** (1 / 2.2) * 255))
        const u = (uv?.values[from * 2] ?? 0) * su, v = (uv?.values[from * 2 + 1] ?? 0) * sv
        let j = [map[0], 0, 0, 0], w = [255, 0, 0, 0]
        if (bind && who && much) {
          const got = [0, 1, 2, 3].map((k) => much.values[from * 4 + k]), sum = got.reduce((a, b) => a + b, 0) || 1
          j = [0, 1, 2, 3].map((k) => (got[k] > 0 ? map[who.values[from * 4 + k]] ?? 0 : 0))
          w = got.map((v) => Math.round(v / sum * 255))
          // Rounded they have to be a whole again, or the corner would move.
          w[w.indexOf(Math.max(...w))] += 255 - w.reduce((a, b) => a + b, 0)
        }
        piece.corners.push(c[0], c[1], c[2], n[0] / long, n[1] / long, n[2] / long, 0, u * cr + v * sr + ou, -u * sr + v * cr + ov, 0, 0, glow)
        piece.words.push(bits(r, g, b, holes ? Math.round(Math.min(1, Math.max(0, shade[3])) * 255) : 255), bits(j[0], j[1], j[2], j[3]), bits(w[0], w[1], w[2], w[3]))
      }
      // The other hand: what goes around one way in the file goes around the other way here.
      for (let i = 0; i + 2 < order.length; i += 3) {
        const [a, b, c] = flat ? [i, i + 1, i + 2] : [order[i], order[i + 1], order[i + 2]]
        if (mirrored) piece.triangles.push(first + a, first + b, first + c)
        else piece.triangles.push(first + a, first + c, first + b)
      }
    }
  })
  if (joints.size > 256) throw new Error(`It has ${joints.size} joints, and 256 is the most.`)

  const all = [...pieces.values()].filter((p) => p.triangles.length)
  if (!all.length) throw new Error('There is no mesh in it.')
  const corners = new Float32Array(all.reduce((n, p) => n + p.corners.length, 0)), out = new Uint32Array(corners.buffer)
  const triangles = new Uint32Array(all.reduce((n, p) => n + p.triangles.length, 0))
  let c = 0, t = 0
  const parts = all.map((p): GlbPart => {
    const first = t, before = c / MESH_STRIDE
    for (let i = 0; i < p.corners.length; i++) corners[c + i] = p.corners[i]
    // As words, because a number can lose bits of a color.
    for (let i = 0; i * MESH_STRIDE < p.corners.length; i++) for (const [k, o] of [[0, 6], [1, 9], [2, 10]]) out[c + i * MESH_STRIDE + o] = p.words[i * 3 + k]
    for (const i of p.triangles) triangles[t++] = before + i
    c += p.corners.length
    return { first, count: p.triangles.length, skin: p.skin, both: p.both, holes: p.holes }
  })
  let low = Infinity, high = -Infinity, radius = 0
  const pose = moves ? skeleton.pose([]) : null
  for (let i = 0; i < corners.length; i += MESH_STRIDE) {
    const [x, y, up] = pose ? bent(corners, out, i, pose.rows) : corners.subarray(i, i + 3)
    low = Math.min(low, up); high = Math.max(high, up); radius = Math.max(radius, Math.hypot(x, y, up))
  }
  const images = (json.images ?? []).map((i) => {
    const v = json.bufferViews?.[i.bufferView ?? -1]
    if (!v) throw new Error('One of its pictures is in another file. Export it as one .glb file.')
    return data.slice(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)
  })
  return { corners, triangles, parts, images, skeleton: moves ? skeleton : null, clips, height: high - low, radius }
}

/** Where a corner is when its joints are there. */
export function bent(corners: Float32Array, words: Uint32Array, i: number, rows: Float32Array): [number, number, number] {
  const at: [number, number, number] = [0, 0, 0], joints = words[i + 9], weights = words[i + 10]
  for (let k = 0; k < 4; k++) {
    const w = (weights >>> k * 8 & 255) / 255, o = (joints >>> k * 8 & 255) * 12
    if (w) for (let r = 0; r < 3; r++) at[r] += w * (rows[o + r * 4] * corners[i] + rows[o + r * 4 + 1] * corners[i + 1] + rows[o + r * 4 + 2] * corners[i + 2] + rows[o + r * 4 + 3])
  }
  return at
}

const bits = (a: number, b: number, c: number, d: number) => (a | b << 8 | c << 16 | d << 24) >>> 0
const axes = ([x, y, z]: number[]) => [z, -x, y]
/** A matrix of the file goes down its columns, and here along its rows. The last one is always 0, 0, 0, 1. */
const rows = (m: ArrayLike<number>) => Float32Array.from({ length: 12 }, (_, i) => m[(i % 4) * 4 + (i >> 2)])
const determinant = (m: ArrayLike<number>) => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8])
/** What turns directions of a surface, which is not the same when something is stretched. */
function upright(m: ArrayLike<number>): number[] {
  const s = Math.sign(determinant(m)) || 1, a = (r: number, c: number) => m[r * 4 + c]
  return Array.from({ length: 9 }, (_, i) => {
    const r = i / 3 | 0, c = i % 3, [r1, r2, c1, c2] = [(r + 1) % 3, (r + 2) % 3, (c + 1) % 3, (c + 2) % 3]
    return s * (a(r1, c1) * a(r2, c2) - a(r1, c2) * a(r2, c1))
  })
}

/** Place, turn and size of a node. */
function trs(n: NonNullable<Json['nodes']>[number]): number[] {
  if (!n.matrix) return [...(n.translation ?? [0, 0, 0]), ...(n.rotation ?? [0, 0, 0, 1]), ...(n.scale ?? [1, 1, 1])]
  const m = rows(n.matrix), size = [0, 1, 2].map((c) => Math.hypot(m[c], m[4 + c], m[8 + c]) || 1)
  if (determinant(m) < 0) size[0] *= -1
  const e = (r: number, c: number) => m[r * 4 + c] / size[c]
  const trace = e(0, 0) + e(1, 1) + e(2, 2)
  let q: number[]
  if (trace > 0) { const s = Math.sqrt(trace + 1) * 2; q = [(e(2, 1) - e(1, 2)) / s, (e(0, 2) - e(2, 0)) / s, (e(1, 0) - e(0, 1)) / s, s / 4] }
  else {
    const i = e(0, 0) > e(1, 1) && e(0, 0) > e(2, 2) ? 0 : e(1, 1) > e(2, 2) ? 1 : 2, j = (i + 1) % 3, k = (i + 2) % 3
    const s = Math.sqrt(1 + e(i, i) - e(j, j) - e(k, k)) * 2
    q = [0, 0, 0, (e(k, j) - e(j, k)) / s]
    q[i] = s / 4; q[j] = (e(j, i) + e(i, j)) / s; q[k] = (e(k, i) + e(i, k)) / s
  }
  return [m[3], m[7], m[11], ...q, ...size]
}
