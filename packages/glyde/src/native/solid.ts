import { FFIType } from 'bun:ffi'
import { MESH_STRIDE, type Mesh, type Picture } from '../space/mesh'
import { SHADOW, SOLID_STRIDE, SPACE_SIZE, type Solids } from '../space/solids'
import SOLID from '../space/wgsl.ts?hlsl'
import { blob } from './d3d11'
import { ascii, P, Struct, u32, u64, VOID, type Com } from './ffi'

const RGBA8 = 28, FLOAT = 41, FLOAT2 = 16, BYTE4 = 30, FLOAT3 = 6, FLOAT4 = 2, R32 = 39 /* typeless */, DEPTH = 40, INDEX = 42
const VERTEX_BUFFER = 1, INDEX_BUFFER = 2, CONSTANT_BUFFER = 4, SHADER_RESOURCE = 8, RENDER_TARGET = 32, DEPTH_STENCIL = 64
const SAMPLES = 4

/** The same as in the browser: what the sun sees, and then the picture. */
export class SolidRenderer {
  private meshes = new Map<number, { corners: Com; triangles: Com; version: number; used: number }>()
  private pictures = new Map<number, { texture: Com; view: Com; used: number }>()
  private plain: Com
  private frame = 0
  private space: Com
  private things: Com | null = null
  private room = 0
  private joints: { buffer: Com; view: Com; room: number } | null = null
  private shadow: { target: Com; view: Com }
  private shade: Com
  private show: Com
  private pixel: Com
  private holes: Com
  private layout: Com
  private depth: Com
  private bothSides: Com
  private front: Com
  private targets: { width: number; height: number; color: Com; target: Com; depth: Com; depthView: Com } | null = null

  constructor(private device: Com, private context: Com, compile: (code: string, entry: string, kind: string) => Com) {
    const vertex = (entry: string) => { const code = compile(SOLID, entry, 'vs_5_0'), bytes = blob(code); return { bytes, shader: device.make('A vertex shader', 12, [P, u64, P], bytes, bytes.length, null) } }
    const show = vertex('solid_vertex')
    this.show = show.shader
    this.shade = vertex('shade_vertex').shader
    const pixel = (entry: string) => { const bytes = blob(compile(SOLID, entry, 'ps_5_0')); return device.make('A pixel shader', 15, [P, u64, P], bytes, bytes.length, null) }
    this.pixel = pixel('solid_fragment')
    this.holes = pixel('shade_fragment')
    const name = ascii('LOC')
    const fields = [
      [0, 0, FLOAT3], [0, 3, FLOAT3], [0, 6, RGBA8], [1, 0, FLOAT4], [1, 4, FLOAT4], [1, 8, FLOAT4], [1, 12, RGBA8], [1, 13, FLOAT2],
      [0, 7, FLOAT2], [0, 9, BYTE4], [0, 10, RGBA8], [0, 11, FLOAT],
    ]
    const elements = new Struct(32 * fields.length)
    fields.forEach(([slot, word, format], i) => elements.ptr(i * 32, name).u32(i * 32 + 8, i, format, slot, word * 4, slot, slot))
    this.layout = device.make('The vertex layout', 11, [P, u32, P, u64], elements.bytes, fields.length, show.bytes, show.bytes.length)
    this.depth = device.make('A depth state', 21, [P], new Struct(52).u32(0, 1, 1, 4 /* less or equal */).bytes)
    // Solid, which sides to leave out, and cut off at the near and far end.
    const raster = (cull: number) => device.make('A rasterizer state', 22, [P], new Struct(40).u32(0, 3, cull).u32(24, 1, 0, 1).bytes)
    this.bothSides = raster(1)
    this.front = raster(3)
    this.plain = this.wear([{ width: 1, height: 1, pixels: new Uint8ClampedArray(4).fill(255) }]).view
    this.space = this.buffer(SPACE_SIZE * 4, CONSTANT_BUFFER)
    const picture = this.texture(SHADOW, SHADOW, R32, 1, DEPTH_STENCIL | SHADER_RESOURCE)
    this.shadow = {
      target: device.make('A depth target', 10, [P, P], picture.ptr, new Struct(24).u32(0, DEPTH, 3 /* 2D */).bytes),
      view: device.make('A texture view', 7, [P, P], picture.ptr, new Struct(24).u32(0, FLOAT, 4 /* 2D */, 0, 1).bytes),
    }
  }

  private wear(levels: Picture['levels']) {
    const [{ width, height }] = levels, data = new Struct(16 * levels.length)
    levels.forEach((l, i) => data.ptr(i * 16, l.pixels).u32(i * 16 + 8, l.width * 4, 0))
    const texture = this.device.make('A texture', 5, [P, P], new Struct(44).u32(0, width, height, levels.length, 1, RGBA8, 1, 0, 0, SHADER_RESOURCE).bytes, data.bytes)
    return { texture, view: this.device.make('A texture view', 7, [P, P], texture.ptr, null), used: 0 }
  }
  private picture(p: Picture | null): Com {
    if (!p) return this.plain
    let made = this.pictures.get(p.id)
    if (!made) this.pictures.set(p.id, (made = this.wear(p.levels)))
    made.used = this.frame
    return made.view
  }
  private buffer(bytes: number, use: number, data: NodeJS.TypedArray | null = null): Com {
    return this.device.make('A buffer', 3, [P, P], new Struct(24).u32(0, bytes, 0, use).bytes, data && new Struct(16).ptr(0, data).bytes)
  }
  private texture(width: number, height: number, format: number, samples: number, use: number): Com {
    return this.device.make('A texture', 5, [P, P], new Struct(44).u32(0, width, height, 1, 1, format, samples, 0, 0, use).bytes, null)
  }
  private mesh(m: Mesh) {
    let made = this.meshes.get(m.id)
    if (made && made.version !== m.version) { made.corners.release(); made.triangles.release(); made = undefined }
    if (!made) this.meshes.set(m.id, (made = { corners: this.buffer(m.corners.byteLength, VERTEX_BUFFER, m.corners), triangles: this.buffer(m.triangles.byteLength, INDEX_BUFFER, m.triangles), version: m.version, used: 0 }))
    made.used = this.frame
    return made
  }
  private resize(width: number, height: number) {
    const old = this.targets
    if (old?.width === width && old.height === height) return old
    if (old) for (const c of [old.target, old.color, old.depthView, old.depth]) c.release()
    const color = this.texture(width, height, RGBA8, SAMPLES, RENDER_TARGET), depth = this.texture(width, height, DEPTH, SAMPLES, DEPTH_STENCIL)
    return (this.targets = {
      width, height, color, depth, target: this.device.make('A render target', 9, [P, P], color.ptr, null), depthView: this.device.make('A depth target', 10, [P, P], depth.ptr, null),
    })
  }

  /** `texture` receives the picture. The caller sets its own state again after this. */
  draw(solids: Solids, texture: Com, width: number, height: number): void {
    const { context } = this, targets = this.resize(width, height)
    this.frame++
    if (!this.things || this.room < solids.things.byteLength) {
      this.things?.release()
      this.room = solids.things.byteLength
      this.things = this.buffer(this.room, VERTEX_BUFFER)
    }
    const update = [P, u32, P, P, u32, u32]
    context.call(48, update, VOID, this.things.ptr, 0, new Uint32Array([0, 0, 0, solids.count * SOLID_STRIDE * 4, 1, 1]), solids.things, 0, 0)
    context.call(48, update, VOID, this.space.ptr, 0, null, solids.space, 0, 0)
    if (!this.joints || this.joints.room < solids.joints.byteLength) {
      this.joints?.view.release()
      this.joints?.buffer.release()
      const room = solids.joints.byteLength
      // Bytes that a shader can read anywhere, 0x20, seen as words.
      const buffer = this.device.make('A buffer', 3, [P, P], new Struct(24).u32(0, room, 0, SHADER_RESOURCE, 0, 0x20).bytes, null)
      this.joints = { buffer, room, view: this.device.make('A buffer view', 7, [P, P], buffer.ptr, new Struct(24).u32(0, R32, 11, 0, room / 4, 1).bytes) }
    }
    if (solids.jointCount) context.call(48, update, VOID, this.joints.buffer.ptr, 0, new Uint32Array([0, 0, 0, solids.jointCount * 48, 1, 1]), solids.joints, 0, 0)
    const list = (c: Com) => new BigUint64Array([BigInt(c.ptr)])
    context.call(7, [u32, u32, P], VOID, 0, 1, list(this.space))
    context.call(16, [u32, u32, P], VOID, 0, 1, list(this.space))
    context.call(25, [u32, u32, P], VOID, 1, 1, list(this.joints.view))
    context.call(17, [P], VOID, this.layout.ptr)
    context.call(24, [u32], VOID, 4) // triangle list
    context.call(36, [P, u32], VOID, this.depth.ptr, 0)
    const all = (shade: boolean, size: readonly [number, number], color: Com | null, depth: Com) => {
      context.call(44, [u32, P], VOID, 1, new Float32Array([0, 0, ...size, 0, 1]))
      context.call(8, [u32, u32, P], VOID, 3, 1, shade ? new BigUint64Array(1) : list(this.shadow.view))
      context.call(33, [u32, P, P], VOID, color ? 1 : 0, color && list(color), depth.ptr)
      if (!shade) context.call(8, [u32, u32, P], VOID, 3, 1, list(this.shadow.view))
      context.call(53, [P, u32, FFIType.f32, FFIType.u8], VOID, depth.ptr, 1, 1, 0)
      context.call(11, [P, P, u32], VOID, (shade ? this.shade : this.show).ptr, null, 0)
      for (const { mesh, start, count, casts } of solids.batches) {
        if (shade && !casts) continue
        const { corners, triangles } = this.mesh(mesh)
        context.call(18, [u32, u32, P, P, P], VOID, 0, 2, new BigUint64Array([BigInt(corners.ptr), BigInt(this.things!.ptr)]), new Uint32Array([MESH_STRIDE * 4, SOLID_STRIDE * 4]), new Uint32Array(2))
        context.call(19, [P, u32, u32], VOID, triangles.ptr, INDEX, 0)
        for (const { first, count: corners, picture, both, holes } of mesh.parts) {
          context.call(43, [P], VOID, (shade || both ? this.bothSides : this.front).ptr)
          context.call(9, [P, P, u32], VOID, shade ? (holes ? this.holes.ptr : null) : this.pixel.ptr, null, 0)
          if (!shade || holes) context.call(8, [u32, u32, P], VOID, 2, 1, list(this.picture(picture)))
          context.call(20, [u32, u32, u32, FFIType.i32, u32], VOID, corners, count, first, 0, start)
        }
      }
    }
    all(true, [SHADOW, SHADOW], null, this.shadow.target)
    all(false, [width, height], targets.target, targets.depthView)
    context.call(33, [u32, P, P], VOID, 0, null, null)
    context.call(57, [P, u32, P, u32, u32], VOID, texture.ptr, 0, targets.color.ptr, 0, RGBA8)
    context.call(36, [P, u32], VOID, null, 0)
    for (const [id, m] of this.meshes) if (this.frame - m.used > 600) { m.corners.release(); m.triangles.release(); this.meshes.delete(id) }
    for (const [id, p] of this.pictures) if (this.frame - p.used > 600) { p.view.release(); p.texture.release(); this.pictures.delete(id) }
  }
}
