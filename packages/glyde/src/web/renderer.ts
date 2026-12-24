import { channels, type Color } from '../core/color'
import { Atlas } from '../gpu/atlas'
import { cover, STRIDE, type Quads } from '../gpu/quads'
import type { Lens } from '../gpu/lens'
import type { Shader } from '../gpu/shader'
import type { Sheet } from '../gpu/sheet'
import { PLAIN, WGSL } from '../gpu/wgsl'
import type { Drawer, View } from '../platform'
import type { Solids } from '../space/solids'
import { SolidRenderer } from './solid'
import { CanvasInk } from './text'


interface Picture { texture: GPUTexture; view: GPUTextureView; bind: GPUBindGroup }
interface Layer { uniform: GPUBuffer; bind: GPUBindGroup | null; quads: GPUBuffer | null }

export class WebGPUMissing extends Error {}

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
  private images = new Map<number, GPUBindGroup>()
  private pipelines = new Map<number, GPURenderPipeline>()
  private layers: Layer[] = []
  /** The picture before a filter comes first, and then those of a lens. */
  private pictures: Picture[] = []
  private solid: SolidRenderer | null = null
  private disposed = false

  constructor(readonly canvas: HTMLCanvasElement) {
    this.context = canvas.getContext('webgpu') as GPUCanvasContext
    this.ready = this.start()
  }

  private async start(): Promise<void> {
    const adapter = this.context && (await navigator.gpu?.requestAdapter())
    if (!adapter) throw new WebGPUMissing('This browser or device does not support WebGPU')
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
    this.layers = []
    this.texture = null
    this.pictures = []
    this.solid = null
    this.atlas.reset()
    this.ok = true
    void device.lost.then((info) => {
      this.ok = false
      if (this.disposed) return
      console.warn('[glyde] The GPU was lost, starting it again.', info.message)
      this.ready = this.start().then(() => this.onRestore())
    })
  }

  private pipeline(shader: Shader | null): GPURenderPipeline {
    const id = shader?.id ?? 0
    let p = this.pipelines.get(id)
    if (p) return p
    const { device } = this
    const module = device.createShaderModule({ code: WGSL + (shader?.code('wgsl') ?? PLAIN) })
    void module.getCompilationInfo().then(({ messages }) => {
      for (const m of messages) if (m.type === 'error') console.error(`[glyde] Shader error: ${m.message}`)
    })
    const f = (shaderLocation: number, offset: number, format: GPUVertexFormat) => ({ shaderLocation, offset: offset * 4, format })
    const blend: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }
    p = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [this.layout, this.imageLayout] }),
      vertex: { module, entryPoint: 'gl_vertex', buffers: [{ arrayStride: STRIDE * 4, stepMode: 'instance', attributes: [
        f(0, 0, 'float32x4'), f(1, 4, 'float32x4'), f(2, 8, 'float32x4'), f(3, 12, 'float32x4'),
        f(4, 16, 'unorm8x4'), f(5, 17, 'unorm8x4'), f(6, 18, 'unorm8x4'), f(7, 19, 'float32x2'),
      ] }] },
      fragment: { module, entryPoint: 'gl_fragment', targets: [{ format: this.format, blend: { color: blend, alpha: blend } }] },
      primitive: { topology: 'triangle-strip' },
    })
    this.pipelines.set(id, p)
    return p
  }

  /** The image as a texture, or one empty pixel when there is none. */
  private image(sheet: Sheet | null): GPUBindGroup {
    const pixels = sheet?.pixels ?? null
    const id = pixels ? sheet!.id : 0
    let bind = this.images.get(id)
    if (bind) return bind
    const { device } = this
    const size = pixels ? [sheet!.width, sheet!.height] : [1, 1]
    if (Math.max(...size) > this.maxSize) throw new Error(`${sheet!.url} is larger than this GPU allows (${this.maxSize}px)`)
    const texture = device.createTexture({ size, format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST })
    if (pixels) device.queue.writeTexture({ texture }, pixels, { bytesPerRow: size[0] * 4 }, size)
    bind = device.createBindGroup({ layout: this.imageLayout, entries: [
      { binding: 0, resource: texture.createView() },
    ] })
    this.images.set(id, bind)
    return bind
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

  /** Something to draw on. */
  private offscreen(i: number, width: number, height: number): Picture {
    const { device } = this, old = this.pictures[i]
    if (old?.texture.width === width && old.texture.height === height) return old
    old?.texture.destroy()
    const texture = device.createTexture({ size: [width, height], format: this.format, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT })
    const view = texture.createView()
    return (this.pictures[i] = { texture, view, bind: device.createBindGroup({ layout: this.imageLayout, entries: [{ binding: 0, resource: view }] }) })
  }

  draw(lists: { quads: Quads; view: View }[], background: Color, time: number, filter: Shader | null, lens: Lens | null, dpr: number, solids: Solids | null = null): void {
    if (!this.ok) return
    const { device, canvas } = this
    this.upload()
    const [r, g, b] = channels(background)
    const encoder = device.createCommandEncoder()
    const begin = (view: GPUTextureView, over = false) => encoder.beginRenderPass({ colorAttachments: [{
      view, loadOp: over ? 'load' : 'clear', storeOp: 'store', clearValue: [r / 255, g / 255, b / 255, 1],
    }] })
    const front = this.context.getCurrentTexture().createView()
    const { width, height } = canvas
    const screen = filter && this.offscreen(0, width, height)
    let pass: GPURenderPassEncoder
    /** Begins with the world, whose meshes need a depth of their own. */
    const world = (view: GPUTextureView) => {
      if (solids) (this.solid ??= new SolidRenderer(device, this.format)).draw(encoder, solids, view, width, height)
      return begin(view, solids !== null)
    }
    /** Each has its own numbers and quads, because all are written before anything is drawn. */
    let next = 0
    const show = ({ quads, view }: { quads: Quads; view: View }, picture?: GPUBindGroup, size: readonly [number, number] = [width, height]) => {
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
        pass.setPipeline(this.pipeline(batch.shader))
        pass.setBindGroup(1, picture ?? this.image(batch.sheet))
        pass.draw(4, batch.count, 0, batch.start)
      }
    }
    if (lens) {
      const { sizes, passes, last } = lens.plan(width, height, dpr), flat = { scale: 1, x: 0, y: 0 }
      const pictures = sizes.map(([w, h], i) => this.offscreen(i + 1, w, h))
      pass = world(pictures[0].view)
      show(lists[0])
      pass.end()
      for (const p of passes) {
        pass = begin(pictures[p.to].view)
        show({ quads: p.quads, view: flat }, pictures[p.from].bind, sizes[p.to])
        pass.end()
      }
      pass = begin(screen?.view ?? front)
      for (const p of last) show({ quads: p.quads, view: flat }, pictures[p.from].bind)
      for (const l of lists.slice(1)) show(l)
    } else {
      pass = world(screen?.view ?? front)
      for (const l of lists) show(l)
    }
    if (screen) {
      pass.end()
      pass = begin(front)
      show(cover(width, height, filter), screen.bind)
    }
    pass.end()
    device.queue.submit([encoder.finish()])
  }

  dispose(): void {
    this.disposed = true
    if (this.ok) this.device.destroy()
  }
}
