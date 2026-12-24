import type { Mesh, Picture } from '../space/mesh'
import { MESH_STRIDE } from '../space/mesh'
import { SHADOW, SOLID_STRIDE, SPACE_SIZE, type Solids } from '../space/solids'
import { SOLID } from '../space/wgsl'

const SAMPLES = 4

/** Draws meshes: what the sun sees, and then the picture. Made when a scene first needs it. */
export class SolidRenderer {
  private meshes = new Map<number, { corners: GPUBuffer; triangles: GPUBuffer; version: number; used: number }>()
  private pictures = new Map<number, { bind: GPUBindGroup; texture: GPUTexture; used: number }>()
  private frame = 0
  private space: GPUBuffer
  private things: GPUBuffer | null = null
  private shadow: GPUTextureView
  private joints: GPUBuffer | null = null
  private spaceBind: GPUBindGroup | null = null
  private spaceLayout: GPUBindGroupLayout
  private pictureLayout: GPUBindGroupLayout
  private plain: GPUBindGroup
  private shadowBind: GPUBindGroup
  /** For what is closed, and for what has holes. */
  private shade: GPURenderPipeline[]
  /** Only the front, and both sides. */
  private show: GPURenderPipeline[]
  private size = { width: 0, height: 0 }
  private targets: { color: GPUTexture; depth: GPUTexture; colorView: GPUTextureView; depthView: GPUTextureView } | null = null

  constructor(private device: GPUDevice, private format: GPUTextureFormat) {
    const module = device.createShaderModule({ code: SOLID })
    const f = (shaderLocation: number, word: number, format: GPUVertexFormat) => ({ shaderLocation, offset: word * 4, format })
    const buffers: GPUVertexBufferLayout[] = [
      { arrayStride: MESH_STRIDE * 4, attributes: [f(0, 0, 'float32x3'), f(1, 3, 'float32x3'), f(2, 6, 'unorm8x4'), f(8, 7, 'float32x2'), f(9, 9, 'uint8x4'), f(10, 10, 'unorm8x4'), f(11, 11, 'float32')] },
      { arrayStride: SOLID_STRIDE * 4, stepMode: 'instance', attributes: [f(3, 0, 'float32x4'), f(4, 4, 'float32x4'), f(5, 8, 'float32x4'), f(6, 12, 'unorm8x4'), f(7, 13, 'float32x2')] },
    ]
    const spaceLayout = this.spaceLayout = device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: {} }, { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
    ] })
    const pictureLayout = this.pictureLayout = device.createBindGroupLayout({ entries: [{ binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: {} }] })
    const shadowLayout = device.createBindGroupLayout({ entries: [{ binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } }] })
    const depthStencil: GPUDepthStencilState = { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less-equal' }
    this.shade = [false, true].map((holes) => device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: holes ? [spaceLayout, pictureLayout] : [spaceLayout] }),
      vertex: { module, entryPoint: 'shade_vertex', buffers }, ...(holes ? { fragment: { module, entryPoint: 'shade_fragment', targets: [] } } : {}), primitive: { topology: 'triangle-list' }, depthStencil,
    }))
    this.show = (['back', 'none'] as const).map((cullMode) => device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [spaceLayout, pictureLayout, shadowLayout] }),
      vertex: { module, entryPoint: 'solid_vertex', buffers },
      fragment: { module, entryPoint: 'solid_fragment', targets: [{ format }] },
      primitive: { topology: 'triangle-list', frontFace: 'cw', cullMode }, depthStencil, multisample: { count: SAMPLES },
    }))
    this.space = device.createBuffer({ size: SPACE_SIZE * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
    this.shadow = device.createTexture({ size: [SHADOW, SHADOW], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }).createView()
    this.plain = this.wear([{ width: 1, height: 1, pixels: new Uint8ClampedArray(4).fill(255) }]).bind
    this.shadowBind = device.createBindGroup({ layout: shadowLayout, entries: [{ binding: 3, resource: this.shadow }] })
  }

  private wear(levels: Picture['levels']) {
    const { device } = this, [{ width, height }] = levels
    const texture = device.createTexture({ size: [width, height], mipLevelCount: levels.length, format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST })
    levels.forEach((l, mipLevel) => device.queue.writeTexture({ texture, mipLevel }, l.pixels, { bytesPerRow: l.width * 4 }, [l.width, l.height]))
    return { texture, bind: device.createBindGroup({ layout: this.pictureLayout, entries: [{ binding: 2, resource: texture.createView() }] }), used: 0 }
  }
  private picture(p: Picture | null): GPUBindGroup {
    if (!p) return this.plain
    let made = this.pictures.get(p.id)
    if (!made) this.pictures.set(p.id, (made = this.wear(p.levels)))
    made.used = this.frame
    return made.bind
  }

  private mesh(m: Mesh) {
    let made = this.meshes.get(m.id)
    if (made && made.version !== m.version) { made.corners.destroy(); made.triangles.destroy(); made = undefined }
    if (!made) {
      const { device } = this
      const buffer = (data: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>, usage: number) => {
        const b = device.createBuffer({ size: data.byteLength, usage: usage | GPUBufferUsage.COPY_DST })
        device.queue.writeBuffer(b, 0, data)
        return b
      }
      this.meshes.set(m.id, (made = { corners: buffer(m.corners, GPUBufferUsage.VERTEX), triangles: buffer(m.triangles, GPUBufferUsage.INDEX), version: m.version, used: 0 }))
    }
    made.used = this.frame
    return made
  }

  private resize(width: number, height: number) {
    if (this.targets && this.size.width === width && this.size.height === height) return this.targets
    this.targets?.color.destroy()
    this.targets?.depth.destroy()
    this.size = { width, height }
    const make = (format: GPUTextureFormat) => this.device.createTexture({ size: [width, height], format, sampleCount: SAMPLES, usage: GPUTextureUsage.RENDER_ATTACHMENT })
    const color = make(this.format), depth = make('depth32float')
    return (this.targets = { color, depth, colorView: color.createView(), depthView: depth.createView() })
  }

  draw(encoder: GPUCommandEncoder, solids: Solids, view: GPUTextureView, width: number, height: number): void {
    const { device } = this, { colorView, depthView } = this.resize(width, height)
    this.frame++
    if (!this.things || this.things.size < solids.things.byteLength) {
      this.things?.destroy()
      this.things = device.createBuffer({ size: solids.things.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST })
    }
    device.queue.writeBuffer(this.things, 0, solids.things, 0, solids.count * SOLID_STRIDE)
    device.queue.writeBuffer(this.space, 0, solids.space)
    if (!this.joints || this.joints.size < solids.joints.byteLength) {
      this.joints?.destroy()
      this.joints = device.createBuffer({ size: solids.joints.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST })
      this.spaceBind = device.createBindGroup({ layout: this.spaceLayout, entries: [{ binding: 0, resource: { buffer: this.space } }, { binding: 1, resource: { buffer: this.joints } }] })
    }
    if (solids.jointCount) device.queue.writeBuffer(this.joints, 0, solids.joints, 0, solids.jointCount * 12)
    const all = (pass: GPURenderPassEncoder, shade: boolean) => {
      let pipeline: GPURenderPipeline | null = null
      pass.setBindGroup(0, this.spaceBind)
      if (!shade) pass.setBindGroup(2, this.shadowBind)
      pass.setVertexBuffer(1, this.things)
      for (const { mesh, start, count, casts } of solids.batches) {
        if (shade && !casts) continue
        const { corners, triangles } = this.mesh(mesh)
        pass.setVertexBuffer(0, corners)
        pass.setIndexBuffer(triangles, 'uint32')
        for (const part of mesh.parts) {
          const next = shade ? this.shade[+part.holes] : this.show[+part.both]
          if (next !== pipeline) pass.setPipeline((pipeline = next))
          if (!shade || part.holes) pass.setBindGroup(1, this.picture(part.picture))
          pass.drawIndexed(part.count, count, part.first, 0, start)
        }
      }
      pass.end()
    }
    all(encoder.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: this.shadow, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } }), true)
    all(encoder.beginRenderPass({
      colorAttachments: [{ view: colorView, resolveTarget: view, loadOp: 'clear', storeOp: 'discard' }],
      depthStencilAttachment: { view: depthView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
    }), false)
    // Scenes come and go, and their meshes with them.
    for (const [id, m] of this.meshes) if (this.frame - m.used > 600) { m.corners.destroy(); m.triangles.destroy(); this.meshes.delete(id) }
    for (const [id, p] of this.pictures) if (this.frame - p.used > 600) { p.texture.destroy(); this.pictures.delete(id) }
  }
}
