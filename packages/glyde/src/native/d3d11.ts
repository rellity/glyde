// Direct3D 11, called directly. It draws the same quads with the same shader as
// the web version, translated to HLSL when the game is built.

import { channels, type Color } from '../core/color'
import { Atlas } from '../gpu/atlas'
import { cover, STRIDE, type Quads } from '../gpu/quads'
import type { Lens } from '../gpu/lens'
import { Shader } from '../gpu/shader'
import type { Sheet } from '../gpu/sheet'
import type { Drawer, View } from '../platform'
import type { Solids } from '../space/solids'
import { SolidRenderer } from './solid'
import { ascii, check, Com, fromSlot, library, P, ptr, Struct, toArrayBuffer, u32, u64, i32, VOID, WindowsError, type Pointer } from './ffi'
import { GdiInk } from './gdi'

const RGBA8 = 28
const ONE = 2, REST = 6 /* one minus source alpha */, ADD = 1
const DYNAMIC = 0, VERTEX_BUFFER = 1, CONSTANT_BUFFER = 4, SHADER_RESOURCE = 8, RENDER_TARGET = 32

interface Picture { width: number; height: number; texture: Com; view: Com; target: Com }

export class Direct3D implements Drawer {
  readonly atlas = new Atlas(new GdiInk())
  readonly maxSize = 16_384
  ok = false
  onRestore = () => {}
  /** Whether Windows gave us the graphics card, or draws on the processor. */
  software = false
  private device!: Com
  private context!: Com
  private swap!: Com
  private target: Com | null = null
  private back: Com | null = null
  private solid: SolidRenderer | null = null
  private raster!: Com
  private layout!: Com
  private programs = new Map<number, { vertex: Com; pixel: Com }>()
  private images = new Map<number, Com>()
  private atlasTexture: { size: number; texture: Com; view: Com } | null = null
  private layers: { uniform: Com; quads: Com | null; size: number }[] = []
  /** The picture before a filter comes first, and then those of a lens. */
  private pictures: (Picture | undefined)[] = []
  private width = 1
  private height = 1
  private compiler = library('d3dcompiler_47.dll', { D3DCompile: [[P, u64, P, P, P, P, P, u32, u32, P, P], i32] })
  private d3d = library('d3d11.dll', { D3D11CreateDeviceAndSwapChain: [[P, u32, P, u32, P, u32, u32, P, P, P, P, P], i32] })

  constructor(private window: Pointer, private plain: Shader) {}

  start(): void {
    const describe = new Struct(72)
      .u32(0, this.width, this.height, 0, 0, RGBA8, 0, 0)
      .u32(28, 1, 0, 0x20 /* render target output */, 2)
      .ptr(48, this.window)
      .u32(56, 1, 4 /* flip discard */, 0)
    const out = new BigUint64Array(3)
    let code = -1
    // Without a usable graphics card, let Windows draw on the processor.
    for (const driver of [1, 5]) {
      code = this.d3d.D3D11CreateDeviceAndSwapChain(null, driver, null, 0, null, 0, 7, describe.bytes, ptr(out), ptr(out, 8), null, ptr(out, 16))
      this.software = driver === 5
      if (code >= 0) break
    }
    check('Starting Direct3D 11', code)
    this.swap = fromSlot(out, 0)
    this.device = fromSlot(out, 1)
    this.context = fromSlot(out, 2)
    this.programs.clear()
    this.images.clear()
    this.atlasTexture = null
    this.pictures = []
    this.solid = null
    this.layers = []
    this.atlas.reset()
    this.state()
    // Now, rather than in the middle of the game when each is first seen.
    for (const s of Shader.all) this.program(s)
    this.targetView()
    this.ok = true
  }

  /** Settings that never change. */
  private state(): void {
    const { device, context } = this
    const blend = new Struct(264).u32(8, 1, ONE, REST, ADD, ONE, REST, ADD, 15) // premultiplied alpha
    context.call(35, [P, P, u32], VOID, device.make('A blend state', 20, [P], blend.bytes).ptr, null, 0xffffffff)
    const raster = new Struct(40).u32(0, 3, 1).u32(24, 1) // solid, both sides
    this.raster = device.make('A rasterizer state', 22, [P], raster.bytes)
    context.call(43, [P], VOID, this.raster.ptr)
    context.call(24, [u32], VOID, 5) // triangle strip
  }

  compile(code: string, entry: string, target: string): Com {
    const out = new BigUint64Array(2)
    const source = ascii(code)
    const result = this.compiler.D3DCompile(source, source.length - 1, null, null, null, ascii(entry), ascii(target), 1 << 15, 0, ptr(out), ptr(out, 8))
    if (result < 0) {
      const error = out[1] ? new TextDecoder().decode(blob(fromSlot(out, 1))) : `0x${(result >>> 0).toString(16)}`
      throw new Error(`[glyde] Shader error: ${error}`)
    }
    return fromSlot(out)
  }

  private program(shader: Shader) {
    let p = this.programs.get(shader.id)
    if (p) return p
    const { device } = this
    const code = shader.code('hlsl')
    const vs = this.compile(code, 'gl_vertex', 'vs_5_0')
    const ps = this.compile(code, 'gl_fragment', 'ps_5_0')
    const vsCode = blob(vs), psCode = blob(ps)
    p = {
      vertex: device.make('A vertex shader', 12, [P, u64, P], vsCode, vsCode.length, null),
      pixel: device.make('A pixel shader', 15, [P, u64, P], psCode, psCode.length, null),
    }
    if (!this.programs.size) {
      const name = ascii('LOC')
      const fields = [[0, 2], [4, 2], [8, 2], [12, 2], [16, RGBA8], [17, RGBA8], [18, RGBA8], [19, 16]]
      const elements = new Struct(32 * fields.length)
      fields.forEach(([word, format], i) => elements.ptr(i * 32, name).u32(i * 32 + 8, i, format, 0, word * 4, 1, 1))
      this.layout = device.make('The vertex layout', 11, [P, u32, P, u64], elements.bytes, fields.length, vsCode, vsCode.length)
      this.context.call(17, [P], VOID, this.layout.ptr)
    }
    vs.release()
    ps.release()
    this.programs.set(shader.id, p)
    return p
  }

  private buffer(bytes: number, use: number): Com {
    return this.device.make('A buffer', 3, [P, P], new Struct(24).u32(0, bytes, DYNAMIC, use).bytes, null)
  }

  private texture(width: number, height: number, pixels: Uint8ClampedArray | null, use = SHADER_RESOURCE): { texture: Com; view: Com } {
    const describe = new Struct(44).u32(0, width, height, 1, 1, RGBA8, 1, 0, DYNAMIC, use)
    const texture = this.device.make('A texture', 5, [P, P], describe.bytes, pixels && new Struct(16).ptr(0, pixels).u32(8, width * 4).bytes)
    return { texture, view: this.device.make('A texture view', 7, [P, P], texture.ptr, null) }
  }

  private image(sheet: Sheet | null): Com {
    const id = sheet?.pixels ? sheet.id : 0
    let view = this.images.get(id)
    if (!view) {
      view = (id ? this.texture(sheet!.width, sheet!.height, sheet!.pixels) : this.texture(1, 1, new Uint8ClampedArray(4))).view
      this.images.set(id, view)
    }
    return view
  }

  private targetView(): void {
    // IID_ID3D11Texture2D
    const id = new Uint8Array([0xf2, 0xaa, 0x15, 0x6f, 0x08, 0xd2, 0x89, 0x4e, 0x9a, 0xb4, 0x48, 0x95, 0x35, 0xd3, 0x4f, 0x9c])
    this.back = this.swap.make('The back buffer', 9, [u32, P], 0, id)
    this.target = this.device.make('The render target', 9, [P, P], this.back.ptr, null)
  }

  resize(width: number, height: number): void {
    if (width === this.width && height === this.height) return
    this.width = width
    this.height = height
    if (!this.ok) return
    this.context.call(33, [u32, P, P], VOID, 0, null, null)
    this.target?.release()
    this.target = null
    this.back?.release()
    this.back = null
    for (const p of this.pictures.splice(0)) this.drop(p)
    this.swap.do('Resizing', 13, [u32, u32, u32, u32, u32], 0, width, height, 0, 0)
    this.targetView()
  }

  private drop(p: Picture | undefined): void { p?.target.release(); p?.view.release(); p?.texture.release() }
  /** Something to draw on. */
  private offscreen(i: number, width: number, height: number): Picture {
    const old = this.pictures[i]
    if (old?.width === width && old.height === height) return old
    this.drop(old)
    const made = this.texture(width, height, null, SHADER_RESOURCE | RENDER_TARGET)
    return (this.pictures[i] = { width, height, ...made, target: this.device.make('A render target', 9, [P, P], made.texture.ptr, null) })
  }

  draw(lists: { quads: Quads; view: View }[], background: Color, time: number, filter: Shader | null, lens: Lens | null, dpr: number, solids: Solids | null = null): void {
    if (!this.ok) return
    const { context } = this
    this.uploadAtlas()
    const [r, g, b] = channels(background)
    // The back buffer has to be set again after every present.
    const { width, height } = this
    let size: readonly [number, number] = [width, height]
    const begin = (target: Com, to: readonly [number, number] = [width, height], over = false) => {
      size = to
      context.call(44, [u32, P], VOID, 1, new Float32Array([0, 0, to[0], to[1], 0, 1]))
      context.call(33, [u32, P, P], VOID, 1, new BigUint64Array([BigInt(target.ptr)]), null)
      if (!over) context.call(50, [P, P], VOID, target.ptr, new Float32Array([r / 255, g / 255, b / 255, 1]))
    }
    const screen = filter && this.offscreen(0, width, height)
    /** Begins with the world, whose meshes need a depth of their own. */
    const world = (texture: Com, target: Com) => {
      if (solids) {
        (this.solid ??= new SolidRenderer(this.device, context, (code, entry, kind) => this.compile(code, entry, kind))).draw(solids, texture, width, height)
        context.call(43, [P], VOID, this.raster.ptr)
        context.call(24, [u32], VOID, 5)
        context.call(17, [P], VOID, this.layout.ptr)
      }
      begin(target, undefined, solids !== null)
    }
    let next = 0
    const show = ({ quads, view }: { quads: Quads; view: View }, picture?: Com) => {
      const i = next++
      const layer = (this.layers[i] ??= { uniform: this.buffer(32, CONSTANT_BUFFER), quads: null, size: 0 })
      if (!quads.count) return
      const bytes = quads.count * STRIDE * 4
      if (!layer.quads || layer.size < bytes) {
        layer.quads?.release()
        layer.size = quads.floats.byteLength
        layer.quads = this.buffer(layer.size, VERTEX_BUFFER)
      }
      const update = [P, u32, P, P, u32, u32]
      context.call(48, update, VOID, layer.quads.ptr, 0, new Uint32Array([0, 0, 0, bytes, 1, 1]), quads.floats, 0, 0)
      context.call(48, update, VOID, layer.uniform.ptr, 0, null, new Float32Array([size[0], size[1], view.x, view.y, view.scale, time, 0, 0]), 0, 0)
      const uniform = new BigUint64Array([BigInt(layer.uniform.ptr)])
      context.call(7, [u32, u32, P], VOID, 0, 1, uniform)
      context.call(16, [u32, u32, P], VOID, 0, 1, uniform)
      context.call(18, [u32, u32, P, P, P], VOID, 0, 1, new BigUint64Array([BigInt(layer.quads.ptr)]), new Uint32Array([STRIDE * 4]), new Uint32Array(1))
      for (const batch of quads.batches) {
        const { vertex, pixel } = this.program(batch.shader ?? this.plain)
        context.call(11, [P, P, u32], VOID, vertex.ptr, null, 0)
        context.call(9, [P, P, u32], VOID, pixel.ptr, null, 0)
        context.call(8, [u32, u32, P], VOID, 0, 2, new BigUint64Array([BigInt((picture ?? this.image(batch.sheet)).ptr), BigInt(this.atlasTexture!.view.ptr)]))
        context.call(21, [u32, u32, u32, u32], VOID, 4, batch.count, 0, batch.start)
      }
    }
    if (lens) {
      const { sizes, passes, last } = lens.plan(width, height, dpr), flat = { scale: 1, x: 0, y: 0 }
      const pictures = sizes.map(([w, h], i) => this.offscreen(i + 1, w, h))
      world(pictures[0].texture, pictures[0].target)
      show(lists[0])
      for (const p of passes) {
        begin(pictures[p.to].target, sizes[p.to])
        show({ quads: p.quads, view: flat }, pictures[p.from].view)
      }
      begin(screen?.target ?? this.target!)
      for (const p of last) show({ quads: p.quads, view: flat }, pictures[p.from].view)
      for (const l of lists.slice(1)) show(l)
    } else {
      world(screen?.texture ?? this.back!, screen?.target ?? this.target!)
      for (const l of lists) show(l)
    }
    if (screen) {
      begin(this.target!)
      show(cover(width, height, filter), screen.view)
    }
    // Waits for the screen, which sets the pace of the game.
    const code = this.swap.call(8, [u32, u32], i32, 1, 0)
    if (code < 0) this.lost(code)
  }

  private uploadAtlas(): void {
    const { atlas } = this
    if (this.atlasTexture?.size !== atlas.size) {
      this.atlasTexture?.view.release()
      this.atlasTexture?.texture.release()
      this.atlasTexture = { size: atlas.size, ...this.texture(atlas.size, atlas.size, null) }
    }
    const dirty = atlas.takeDirty()
    if (!dirty) return
    const box = new Uint32Array([0, dirty.top, 0, atlas.size, dirty.top + dirty.rows, 1])
    this.context.call(48, [P, u32, P, P, u32, u32], VOID, this.atlasTexture!.texture.ptr, 0, box, dirty.pixels, atlas.size * 4, 0)
  }

  /** The driver was updated, crashed, or the card was removed. */
  private lost(code: number): void {
    if (code >>> 0 !== 0x887a0005 && code >>> 0 !== 0x887a0007) throw new WindowsError('Showing the picture', code)
    console.warn('[glyde] The GPU was lost, starting it again.')
    this.ok = false
    this.start()
    this.onRestore()
  }
}

export const blob = (b: Com): Uint8Array =>
  new Uint8Array(toArrayBuffer(b.call(3, [], P) as Pointer, 0, Number(b.call(4, [], u64))))
