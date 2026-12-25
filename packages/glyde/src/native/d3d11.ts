// Direct3D 11, called directly. It draws the same quads with the same shader as
// the web version, translated to HLSL when the game is built.

import { channels, type Color } from '../core/color'
import { Atlas } from '../gpu/atlas'
import { Canvas } from '../gpu/canvas'
import { BLENDS, cover, PROGRAM, settled, STRIDE, type Mixing, type Quads } from '../gpu/quads'
import type { Lens } from '../gpu/lens'
import { Shader } from '../gpu/shader'
import type { Sheet } from '../gpu/sheet'
import type { Drawer, Pixels, View } from '../platform'
import { ascii, check, Com, fromSlot, library, P, ptr, Struct, toArrayBuffer, u32, u64, i32, VOID, WindowsError, type Pointer } from './ffi'
import { GdiInk } from './gdi'

const RGBA8 = 28
const ZERO = 1, ONE = 2, SCREEN = 4 /* one minus source color */, REST = 6 /* one minus source alpha */, BELOW = 9 /* what is there */, ADD = 1
/** What each way of blending takes of the new color, and what it leaves of the old one, and then the same for alpha. */
const FACTORS: Record<Mixing, [number, number, number, number]> = {
  normal: [ONE, REST, ONE, REST], multiply: [BELOW, REST, ZERO, ONE], screen: [ONE, SCREEN, ONE, REST], erase: [ZERO, REST, ZERO, REST],
}
/** The entry of each program, by its number. */
const ENTRIES = [['gl_vertex', 'gl_fragment'], ['gl_vertex', 'gl_piece'], ['gl_bend', 'gl_mesh']] as const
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
  private layout!: Com
  private programs = new Map<number, { vertex: Com; pixel: Com }>()
  private images = new Map<number, { texture: Com; view: Com; version: number }>()
  /** Those that were on screen before. Their pictures are here, and not in the ones above. */
  private canvases = new Map<Canvas, Picture>()
  private masks: (Picture | undefined)[] = []
  private blends: Com[] = []
  private last: Parameters<Drawer['draw']> | null = null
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
    for (const c of this.canvases.keys()) c.lost()
    this.canvases.clear()
    this.masks = []
    this.atlasTexture = null
    this.pictures = []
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
    this.blends = BLENDS.map((mode) => {
      const [from, to, alpha, rest] = FACTORS[mode]
      return device.make('A blend state', 20, [P], new Struct(264).u32(8, 1, from, to, ADD, alpha, rest, ADD, 15).bytes)
    })
    const raster = new Struct(40).u32(0, 3, 1).u32(24, 1) // solid, both sides
    context.call(43, [P], VOID, device.make('A rasterizer state', 22, [P], raster.bytes).ptr)
    context.call(24, [u32], VOID, 5) // triangle strip
  }

  private compile(code: string, entry: string, target: string): Com {
    const out = new BigUint64Array(2)
    const source = ascii(code)
    const result = this.compiler.D3DCompile(source, source.length - 1, null, null, null, ascii(entry), ascii(target), 1 << 15, 0, ptr(out), ptr(out, 8))
    if (result < 0) {
      const error = out[1] ? new TextDecoder().decode(blob(fromSlot(out, 1))) : `0x${(result >>> 0).toString(16)}`
      throw new Error(`[glyde] Shader error: ${error}`)
    }
    return fromSlot(out)
  }

  private program(shader: Shader, program: number = PROGRAM.quads, masked = false) {
    const id = (shader.id * 3 + program) * 2 + (masked ? 1 : 0)
    let p = this.programs.get(id)
    if (p) return p
    const { device } = this
    const code = shader.code('hlsl')
    const vs = this.compile(code, ENTRIES[program][0], 'vs_5_0')
    const ps = this.compile(code, ENTRIES[program][1] + (masked ? '_masked' : ''), 'ps_5_0')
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
    this.programs.set(id, p)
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
    if (sheet instanceof Canvas) { const on = this.canvases.get(sheet); if (on) return on.view }
    const id = sheet?.pixels ? sheet.id : 0, version = id ? sheet!.version : 0
    let known = this.images.get(id)
    if (!known) {
      known = { version, ...(id ? this.texture(sheet!.width, sheet!.height, sheet!.pixels) : this.texture(1, 1, new Uint8ClampedArray(4))) }
      this.images.set(id, known)
    } else if (known.version !== version) {
      known.version = version
      this.context.call(48, [P, u32, P, P, u32, u32], VOID, known.texture.ptr, 0, null, sheet!.pixels, sheet!.width * 4, 0)
    }
    return known.view
  }

  private targetView(): void {
    // IID_ID3D11Texture2D
    const id = new Uint8Array([0xf2, 0xaa, 0x15, 0x6f, 0x08, 0xd2, 0x89, 0x4e, 0x9a, 0xb4, 0x48, 0x95, 0x35, 0xd3, 0x4f, 0x9c])
    const back = this.swap.make('The back buffer', 9, [u32, P], 0, id)
    this.target = this.device.make('The render target', 9, [P, P], back.ptr, null)
    back.release()
  }

  resize(width: number, height: number): void {
    if (width === this.width && height === this.height) return
    this.width = width
    this.height = height
    if (!this.ok) return
    this.context.call(33, [u32, P, P], VOID, 0, null, null)
    this.target?.release()
    this.target = null
    for (const p of [...this.pictures.splice(0), ...this.masks.splice(0)]) this.drop(p)
    this.swap.do('Resizing', 13, [u32, u32, u32, u32, u32], 0, width, height, 0, 0)
    this.targetView()
  }

  private drop(p: Picture | undefined): void { p?.target.release(); p?.view.release(); p?.texture.release() }
  private picture(width: number, height: number): Picture {
    const made = this.texture(width, height, null, SHADER_RESOURCE | RENDER_TARGET)
    return { width, height, ...made, target: this.device.make('A render target', 9, [P, P], made.texture.ptr, null) }
  }
  /** Something to draw on, that is used again for the next frame. */
  private offscreen(i: number, width: number, height: number, list = this.pictures): Picture {
    const old = list[i]
    if (old?.width === width && old.height === height) return old
    this.drop(old)
    return (list[i] = this.picture(width, height))
  }

  /** Everything that is new on canvases. See the same in web/renderer.ts. */
  private news(lists: { quads: Quads }[]): { on: Picture; quads: Quads; ground: Color | null }[] {
    const out: { on: Picture; quads: Quads; ground: Color | null }[] = [], busy = new Set<Canvas>()
    const visit = (canvas: Canvas) => {
      if (busy.has(canvas) || canvas.freed) return
      busy.add(canvas)
      let on = this.canvases.get(canvas)
      if (!on) this.canvases.set(canvas, (on = this.picture(canvas.width, canvas.height)))
      const news = canvas.take()
      if (!news) return
      const quads = settled(news.quads, this.atlas)
      if (!quads) { this.atlas.full = true; canvas.putBack(news); return }
      within(quads)
      out.push({ on, quads, ground: news.ground })
    }
    const within = (quads: Quads) => {
      for (const b of quads.batches) if (b.sheet instanceof Canvas) visit(b.sheet)
      for (const m of quads.masks) within(m.quads)
    }
    for (const l of lists) within(l.quads)
    for (const [canvas, on] of this.canvases) {
      if (!canvas.freed) visit(canvas)
      else { this.drop(on); this.canvases.delete(canvas) }
    }
    return out
  }

  draw(...args: Parameters<Drawer['draw']>): void {
    if (!this.ok) return
    this.last = args
    this.render(this.target!, this.width, this.height, ...args)
    // Waits for the screen, which sets the pace of the game.
    const code = this.swap.call(8, [u32, u32], i32, 1, 0)
    if (code < 0) this.lost(code)
  }

  private render(front: Com, width: number, height: number, ...[lists, background, time, filter, lens, dpr]: Parameters<Drawer['draw']>): void {
    const { context } = this
    const news = this.news(lists)
    this.uploadAtlas()
    const [r, g, b] = channels(background), ground = [r / 255, g / 255, b / 255, 1]
    let size: readonly [number, number] = [width, height]
    // The back buffer has to be set again after every present.
    const begin = (target: Com, to: readonly [number, number] = [width, height], clear: readonly number[] | null = ground) => {
      size = to
      context.call(44, [u32, P], VOID, 1, new Float32Array([0, 0, to[0], to[1], 0, 1]))
      context.call(33, [u32, P, P], VOID, 1, new BigUint64Array([BigInt(target.ptr)]), null)
      if (clear) context.call(50, [P, P], VOID, target.ptr, new Float32Array(clear))
    }
    const screen = filter && this.offscreen(0, width, height)
    let next = 0
    /** `through` has the masks of the list, or one for all of it. */
    const show = ({ quads, view }: { quads: Quads; view: View }, picture?: Com, through: readonly Com[] | Com = []) => {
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
        const mask = through instanceof Com ? through : through[batch.mask]
        const { vertex, pixel } = this.program(batch.program === PROGRAM.quads && batch.shader ? batch.shader : this.plain, batch.program, mask !== undefined)
        context.call(11, [P, P, u32], VOID, vertex.ptr, null, 0)
        context.call(9, [P, P, u32], VOID, pixel.ptr, null, 0)
        context.call(35, [P, P, u32], VOID, this.blends[BLENDS.indexOf(batch.blend)].ptr, null, 0xffffffff)
        context.call(8, [u32, u32, P], VOID, 0, 3, new BigUint64Array([BigInt((picture ?? this.image(batch.sheet)).ptr), BigInt(this.atlasTexture!.view.ptr), BigInt(mask?.ptr ?? 0)]))
        context.call(21, [u32, u32, u32, u32], VOID, 4, batch.count, 0, batch.start)
      }
    }
    let used = 0
    /** Draws the masks of a list, each on a picture of its own. Those that are around others come first. */
    const masksOf = ({ quads, view }: { quads: Quads; view: View }, size: readonly [number, number] = [width, height]): Com[] => {
      const done: Com[] = []
      for (const { quads: shape, inside } of quads.masks) {
        const on = this.offscreen(used++, size[0], size[1], this.masks)
        begin(on.target, size, [0, 0, 0, 0])
        show({ quads: shape, view }, undefined, inside < 0 ? [] : done[inside])
        done.push(on.view)
      }
      return done
    }
    const flat = { scale: 1, x: 0, y: 0 }
    for (const { on, quads, ground } of news) {
      const size = [on.width, on.height] as const, list = { quads, view: flat }
      const masks = masksOf(list, size)
      const [r, g, b, a] = channels(ground ?? 0)
      begin(on.target, size, ground === null ? null : [r / 255 * a, g / 255 * a, b / 255 * a, a])
      show(list, undefined, masks)
    }
    const masks = lists.map((l) => masksOf(l))
    if (lens) {
      const { sizes, passes, last } = lens.plan(width, height, dpr)
      const pictures = sizes.map(([w, h], i) => this.offscreen(i + 1, w, h))
      begin(pictures[0].target)
      show(lists[0], undefined, masks[0])
      for (const p of passes) {
        begin(pictures[p.to].target, sizes[p.to])
        show({ quads: p.quads, view: flat }, pictures[p.from].view)
      }
      begin(screen?.target ?? front)
      for (const p of last) show({ quads: p.quads, view: flat }, pictures[p.from].view)
      lists.slice(1).forEach((l, i) => show(l, undefined, masks[i + 1]))
    } else {
      begin(screen?.target ?? front)
      lists.forEach((l, i) => show(l, undefined, masks[i]))
    }
    if (screen) {
      begin(front)
      show(cover(width, height, filter), screen.view)
    }
  }

  async read(canvas: Canvas | null): Promise<Pixels> {
    if (!this.ok || !this.last) throw new Error('There is no picture yet')
    const { device, context } = this
    let from: Picture
    if (canvas) {
      // With what is still waiting to be drawn on it.
      const nowhere = this.picture(1, 1)
      this.render(nowhere.target, 1, 1, [cover(canvas.width, canvas.height, null, canvas)], 0, 0, null, null, 1)
      this.drop(nowhere)
      from = this.canvases.get(canvas)!
    } else {
      from = this.picture(this.width, this.height)
      this.render(from.target, from.width, from.height, ...this.last)
    }
    const { width, height } = from, READ = 0x20000, STAGING = 3
    const copy = device.make('A copy', 5, [P, P], new Struct(44).u32(0, width, height, 1, 1, RGBA8, 1, 0, STAGING, 0, READ).bytes, null)
    context.call(47, [P, P], VOID, copy.ptr, from.texture.ptr)
    if (!canvas) this.drop(from)
    const mapped = new BigUint64Array(2)
    check('Reading the picture', context.call(14, [P, u32, u32, u32, P], i32, copy.ptr, 0, 1, 0, mapped))
    const row = Number(mapped[1] & 0xffffffffn), bytes = new Uint8Array(toArrayBuffer(Number(mapped[0]) as Pointer, 0, row * height))
    const pixels = new Uint8ClampedArray(width * height * 4)
    for (let y = 0; y < height; y++) pixels.set(bytes.subarray(y * row, y * row + width * 4), y * width * 4)
    context.call(15, [P, u32], VOID, copy.ptr, 0)
    copy.release()
    return { width, height, pixels }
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

const blob = (b: Com): Uint8Array =>
  new Uint8Array(toArrayBuffer(b.call(3, [], P) as Pointer, 0, Number(b.call(4, [], u64))))
