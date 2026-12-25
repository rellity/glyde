import { channels, type Color } from '../core/color'
import { app } from './app'
import { Atlas } from '../gpu/atlas'
import { Canvas } from '../gpu/canvas'
import { BLENDS, cover, PROGRAM, settled, STRIDE, type Mixing, type Quads } from '../gpu/quads'
import type { Lens } from '../gpu/lens'
import type { Shader } from '../gpu/shader'
import type { Sheet } from '../gpu/sheet'
import { PLAIN, WGSL } from '../gpu/wgsl'
import type { Drawer, Pixels, View } from '../platform'
import { CanvasInk } from './text'

interface Picture { texture: GPUTexture; view: GPUTextureView; bind: GPUBindGroup }
interface Layer { uniform: GPUBuffer; bind: GPUBindGroup | null; quads: GPUBuffer | null }

export class WebGPUMissing extends Error {}
/** The entry of each program, by its number. */
const ENTRIES = [['gl_vertex', 'gl_fragment'], ['gl_vertex', 'gl_piece'], ['gl_bend', 'gl_mesh']] as const
/** What each way of blending takes of the new color, and what it leaves of the old one. All colors are premultiplied. */
const FACTORS: Record<Mixing, [GPUBlendFactor, GPUBlendFactor]> = {
  normal: ['one', 'one-minus-src-alpha'], multiply: ['dst', 'one-minus-src-alpha'], screen: ['one', 'one-minus-src'], erase: ['zero', 'one-minus-src-alpha'],
}
const ALPHA: Record<Mixing, [GPUBlendFactor, GPUBlendFactor]> = { ...FACTORS, multiply: ['zero', 'one'], screen: ['one', 'one-minus-src-alpha'] }

/** An app shows its page with a part of Android that players can update by themselves. */
const missing = () => (app
  ? `This game needs WebGPU, which this device does not have. It may work after an update of "Android System WebView" and "Chrome" (now ${navigator.userAgent.match(/Chrome\/[\d.]+/)?.[0] ?? 'unknown'}, ${'gpu' in navigator ? 'no graphics card found' : 'WebGPU is off'})`
  : 'This browser or device does not support WebGPU')

export class Renderer implements Drawer {
  readonly atlas = new Atlas(new CanvasInk())
  /** Resolves when the GPU is ready, again after it was lost. */
  ready: Promise<void>
  ok = false
  maxSize = 8192
  device!: GPUDevice
  onRestore = () => {}
  private context: GPUCanvasContext
  private format!: GPUTextureFormat
  private texture: GPUTexture | null = null
  private layout!: GPUBindGroupLayout
  private imageLayout!: GPUBindGroupLayout
  private images = new Map<number, { bind: GPUBindGroup; texture: GPUTexture; version: number }>()
  /** Those that were on screen before. Their pictures are here, and not in the ones above. */
  private canvases = new Map<Canvas, Picture>()
  private modules = new Map<number, GPUShaderModule>()
  private pipelines = new Map<number, GPURenderPipeline>()
  private layers: Layer[] = []
  /** The picture before a filter comes first, and then those of a lens. */
  private pictures: Picture[] = []
  private masks: Picture[] = []
  private last: Parameters<Drawer['draw']> | null = null
  private disposed = false

  constructor(readonly canvas: HTMLCanvasElement) {
    this.context = canvas.getContext('webgpu') as GPUCanvasContext
    this.ready = this.start()
  }

  private async start(): Promise<void> {
    const adapter = this.context && (await navigator.gpu?.requestAdapter())
    if (!adapter) throw new WebGPUMissing(missing())
    const device = (this.device = await adapter.requestDevice())
    device.onuncapturederror = (e) => console.error('[glyde] GPU error:', e.error.message)
    this.format = navigator.gpu.getPreferredCanvasFormat()
    this.maxSize = device.limits.maxTextureDimension2D
    this.context.configure({ device, format: this.format, alphaMode: 'opaque' })
    this.layout = device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: {} },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: {} },
    ] })
    this.imageLayout = device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} },
    ] })
    this.images.clear()
    this.pipelines.clear()
    this.modules.clear()
    for (const c of this.canvases.keys()) c.lost()
    this.canvases.clear()
    this.masks = []
    this.layers = []
    this.texture = null
    this.pictures = []
    this.atlas.reset()
    this.ok = true
    void device.lost.then((info) => {
      this.ok = false
      if (this.disposed) return
      console.warn('[glyde] The GPU was lost, starting it again.', info.message)
      this.ready = this.start().then(() => this.onRestore())
    })
  }

  private module(shader: Shader | null): GPUShaderModule {
    const id = shader?.id ?? 0
    let module = this.modules.get(id)
    if (module) return module
    module = this.device.createShaderModule({ code: WGSL + (shader?.code('wgsl') ?? PLAIN) })
    void module.getCompilationInfo().then(({ messages }) => {
      for (const m of messages) if (m.type === 'error') console.error(`[glyde] Shader error: ${m.message}`)
    })
    this.modules.set(id, module)
    return module
  }
  private pipeline(shader: Shader | null, program: number, blend: Mixing, masked: boolean): GPURenderPipeline {
    // Only plain quads can have a shader of their own.
    if (program !== PROGRAM.quads) shader = null
    const id = ((shader?.id ?? 0) * 3 + program) * 8 + BLENDS.indexOf(blend) * 2 + (masked ? 1 : 0)
    let p = this.pipelines.get(id)
    if (p) return p
    const { device } = this, module = this.module(shader), [vertex, fragment] = ENTRIES[program]
    const f = (shaderLocation: number, offset: number, format: GPUVertexFormat) => ({ shaderLocation, offset: offset * 4, format })
    const [color, alpha] = [FACTORS[blend], ALPHA[blend]].map(([srcFactor, dstFactor]) => ({ srcFactor, dstFactor }))
    p = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: masked ? [this.layout, this.imageLayout, this.imageLayout] : [this.layout, this.imageLayout] }),
      vertex: { module, entryPoint: vertex, buffers: [{ arrayStride: STRIDE * 4, stepMode: 'instance', attributes: [
        f(0, 0, 'float32x4'), f(1, 4, 'float32x4'), f(2, 8, 'float32x4'), f(3, 12, 'float32x4'),
        f(4, 16, 'unorm8x4'), f(5, 17, 'unorm8x4'), f(6, 18, 'unorm8x4'), f(7, 19, 'float32x2'),
      ] }] },
      fragment: { module, entryPoint: masked ? `${fragment}_masked` : fragment, targets: [{ format: this.format, blend: { color, alpha } }] },
      primitive: { topology: 'triangle-strip' },
    })
    this.pipelines.set(id, p)
    return p
  }

  /** Bind group for a sheet, or an empty one for quads without a picture. */
  private image(sheet: Sheet | null): GPUBindGroup {
    if (sheet instanceof Canvas) { const on = this.canvases.get(sheet); if (on) return on.bind }
    const pixels = sheet?.pixels ?? null, source = (sheet?.source ?? null) as HTMLVideoElement | null, own = pixels || source
    const id = own ? sheet!.id : 0, version = own ? sheet!.version : 0
    let known = this.images.get(id)
    const { device } = this
    const size = own ? [sheet!.width, sheet!.height] : [1, 1]
    if (known?.version === version) return known.bind
    if (Math.max(...size) > this.maxSize) throw new Error(`${sheet!.url || 'A picture'} is larger than this GPU allows (${this.maxSize}px)`)
    if (!known) {
      const texture = device.createTexture({ size, format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | (source ? GPUTextureUsage.RENDER_ATTACHMENT : 0) })
      known = { texture, version, bind: device.createBindGroup({ layout: this.imageLayout, entries: [{ binding: 0, resource: texture.createView() }] }) }
      this.images.set(id, known)
    }
    known.version = version
    if (pixels) device.queue.writeTexture({ texture: known.texture }, pixels, { bytesPerRow: size[0] * 4 }, size)
    // In between two places of a film there can be no picture. Then the last one stays.
    else if (source && source.readyState >= 2) device.queue.copyExternalImageToTexture({ source }, { texture: known.texture, premultipliedAlpha: true }, size)
    return known.bind
  }

  private upload(): void {
    const { device, atlas } = this
    if (!this.texture || this.texture.width !== atlas.size) {
      this.texture?.destroy()
      this.texture = device.createTexture({
        size: [atlas.size, atlas.size], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      })
      for (const l of this.layers) l.bind = null
    }
    const dirty = atlas.takeDirty()
    if (dirty) {
      device.queue.writeTexture(
        { texture: this.texture, origin: [0, dirty.top] }, dirty.pixels, { bytesPerRow: atlas.size * 4 }, [atlas.size, dirty.rows])
    }
  }

  private picture(width: number, height: number): Picture {
    const { device } = this
    const texture = device.createTexture({ size: [width, height], format: this.format, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC })
    const view = texture.createView()
    return { texture, view, bind: device.createBindGroup({ layout: this.imageLayout, entries: [{ binding: 0, resource: view }] }) }
  }
  /** Something to draw on, that is used again for the next frame. */
  private offscreen(i: number, width: number, height: number, list = this.pictures): Picture {
    const old = list[i]
    if (old?.texture.width === width && old.texture.height === height) return old
    old?.texture.destroy()
    return (list[i] = this.picture(width, height))
  }

  /** Everything that is new on canvases: those in this picture, and those that were in an earlier one. A canvas comes after those that are drawn on it. */
  private news(lists: { quads: Quads }[]): { on: Picture; quads: Quads; ground: Color | null }[] {
    const out: { on: Picture; quads: Quads; ground: Color | null }[] = [], busy = new Set<Canvas>()
    const visit = (canvas: Canvas) => {
      if (busy.has(canvas) || canvas.freed) return
      busy.add(canvas)
      let on = this.canvases.get(canvas)
      if (!on) {
        if (Math.max(canvas.width, canvas.height) > this.maxSize) throw new Error(`A canvas is larger than this GPU allows (${this.maxSize}px)`)
        this.canvases.set(canvas, (on = this.picture(canvas.width, canvas.height)))
      }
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
      else { on.texture.destroy(); this.canvases.delete(canvas) }
    }
    return out
  }

  draw(...args: Parameters<Drawer['draw']>): void {
    if (!this.ok) return
    this.last = args
    this.render(this.context.getCurrentTexture().createView(), this.canvas.width, this.canvas.height, ...args)
  }

  private render(front: GPUTextureView, width: number, height: number, ...[lists, background, time, filter, lens, dpr]: Parameters<Drawer['draw']>): void {
    const { device } = this
    const news = this.news(lists)
    this.upload()
    const [r, g, b] = channels(background)
    const encoder = device.createCommandEncoder()
    const start = (view: GPUTextureView, clearValue: GPUColor | null) => encoder.beginRenderPass({ colorAttachments: [
      clearValue ? { view, loadOp: 'clear', storeOp: 'store', clearValue } : { view, loadOp: 'load', storeOp: 'store' },
    ] })
    const ground = [r / 255, g / 255, b / 255, 1]
    const begin = (view: GPUTextureView) => start(view, ground)
    const screen = filter && this.offscreen(0, width, height)
    let pass: GPURenderPassEncoder
    /** Each has its own numbers and quads, because all are written before anything is drawn. */
    let next = 0
    /** `through` has the masks of the list, or one for all of it. */
    const show = ({ quads, view }: { quads: Quads; view: View }, picture?: GPUBindGroup, size: readonly [number, number] = [width, height], through: readonly GPUBindGroup[] | GPUBindGroup = []) => {
      const i = next++
      const layer = (this.layers[i] ??= {
        uniform: device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), bind: null, quads: null,
      })
      layer.bind ??= device.createBindGroup({ layout: this.layout, entries: [
        { binding: 0, resource: { buffer: layer.uniform } }, { binding: 1, resource: this.texture!.createView() },
      ] })
      if (!quads.count) return
      const bytes = quads.count * STRIDE * 4
      if (!layer.quads || layer.quads.size < bytes) {
        layer.quads?.destroy()
        layer.quads = device.createBuffer({ size: quads.floats.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST })
      }
      device.queue.writeBuffer(layer.quads, 0, quads.floats, 0, quads.count * STRIDE)
      device.queue.writeBuffer(layer.uniform, 0, new Float32Array([size[0], size[1], view.x, view.y, view.scale, time, 0, 0]))
      pass.setBindGroup(0, layer.bind)
      pass.setVertexBuffer(0, layer.quads)
      for (const batch of quads.batches) {
        const mask = Array.isArray(through) ? (through as readonly GPUBindGroup[])[batch.mask] : (through as GPUBindGroup)
        pass.setPipeline(this.pipeline(batch.shader, batch.program, batch.blend, mask !== undefined))
        pass.setBindGroup(1, picture ?? this.image(batch.sheet))
        if (mask) pass.setBindGroup(2, mask)
        pass.draw(4, batch.count, 0, batch.start)
      }
    }
    let used = 0
    /** Draws the masks of a list, each on a picture of its own. Those that are around others come first. */
    const masksOf = ({ quads, view }: { quads: Quads; view: View }, size: readonly [number, number] = [width, height]): GPUBindGroup[] => {
      const done: GPUBindGroup[] = []
      for (const { quads: shape, inside } of quads.masks) {
        const on = this.offscreen(used++, size[0], size[1], this.masks)
        pass = start(on.view, [0, 0, 0, 0])
        show({ quads: shape, view }, undefined, size, inside < 0 ? [] : done[inside])
        pass.end()
        done.push(on.bind)
      }
      return done
    }
    const flat = { scale: 1, x: 0, y: 0 }
    for (const { on, quads, ground } of news) {
      const size = [on.texture.width, on.texture.height] as const, list = { quads, view: flat }
      const masks = masksOf(list, size)
      const [r, g, b, a] = channels(ground ?? 0)
      pass = start(on.view, ground === null ? null : [r / 255 * a, g / 255 * a, b / 255 * a, a])
      show(list, undefined, size, masks)
      pass.end()
    }
    const masks = lists.map((l) => masksOf(l))
    if (lens) {
      const { sizes, passes, last } = lens.plan(width, height, dpr)
      const pictures = sizes.map(([w, h], i) => this.offscreen(i + 1, w, h))
      pass = begin(pictures[0].view)
      show(lists[0], undefined, undefined, masks[0])
      pass.end()
      for (const p of passes) {
        pass = begin(pictures[p.to].view)
        show({ quads: p.quads, view: flat }, pictures[p.from].bind, sizes[p.to])
        pass.end()
      }
      pass = begin(screen?.view ?? front)
      for (const p of last) show({ quads: p.quads, view: flat }, pictures[p.from].bind)
      lists.slice(1).forEach((l, i) => show(l, undefined, undefined, masks[i + 1]))
    } else {
      pass = begin(screen?.view ?? front)
      lists.forEach((l, i) => show(l, undefined, undefined, masks[i]))
    }
    if (screen) {
      pass.end()
      pass = begin(front)
      show(cover(width, height, filter), screen.bind)
    }
    pass.end()
    device.queue.submit([encoder.finish()])
  }

  async read(canvas: Canvas | null): Promise<Pixels> {
    if (!this.ok || !this.last) throw new Error('There is no picture yet')
    const { device } = this
    let from: GPUTexture
    if (canvas) {
      // With what is still waiting to be drawn on it.
      const see = cover(canvas.width, canvas.height, null, canvas)
      const nowhere = this.picture(1, 1)
      this.render(nowhere.view, 1, 1, [see], 0, 0, null, null, 1)
      nowhere.texture.destroy()
      from = this.canvases.get(canvas)!.texture
    } else {
      from = this.picture(this.canvas.width, this.canvas.height).texture
      this.render(from.createView(), from.width, from.height, ...this.last)
    }
    const { width, height } = from, row = Math.ceil(width * 4 / 256) * 256
    const buffer = device.createBuffer({ size: row * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ })
    const encoder = device.createCommandEncoder()
    encoder.copyTextureToBuffer({ texture: from }, { buffer, bytesPerRow: row }, [width, height])
    device.queue.submit([encoder.finish()])
    if (!canvas) from.destroy()
    await buffer.mapAsync(GPUMapMode.READ)
    const bytes = new Uint8Array(buffer.getMappedRange()), pixels = new Uint8ClampedArray(width * height * 4)
    for (let y = 0; y < height; y++) pixels.set(bytes.subarray(y * row, y * row + width * 4), y * width * 4)
    buffer.destroy()
    if (this.format === 'bgra8unorm') for (let i = 0; i < pixels.length; i += 4) { const b = pixels[i]; pixels[i] = pixels[i + 2]; pixels[i + 2] = b }
    return { width, height, pixels }
  }

  dispose(): void {
    this.disposed = true
    if (this.ok) this.device.destroy()
  }
}
