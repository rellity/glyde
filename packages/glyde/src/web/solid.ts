import type { Mesh } from '../space/mesh'
import { MESH_STRIDE } from '../space/mesh'
import { SHADOW, SOLID_STRIDE, SPACE_SIZE, type Solids } from '../space/solids'
import { SOLID } from '../space/wgsl'

const SAMPLES = 4

/** Draws meshes: what the sun sees, and then the picture. Made when a scene first needs it. */
export class SolidRenderer {
  private meshes = new Map<number, { corners: GPUBuffer; triangles: GPUBuffer; used: number }>()
  private frame = 0
  private space: GPUBuffer
  private things: GPUBuffer | null = null
  private shadow: GPUTextureView
  private spaceBind: GPUBindGroup
  private shadowBind: GPUBindGroup
  private shade: GPURenderPipeline
  private show: GPURenderPipeline
  private size = { width: 0, height: 0 }
  private targets: { color: GPUTexture; depth: GPUTexture; colorView: GPUTextureView; depthView: GPUTextureView } | null = null

  constructor(private device: GPUDevice, private format: GPUTextureFormat) {
    const module = device.createShaderModule({ code: SOLID })
    const f = (shaderLocation: number, word: number, format: GPUVertexFormat) => ({ shaderLocation, offset: word * 4, format })
    const buffers: GPUVertexBufferLayout[] = [
      { arrayStride: MESH_STRIDE * 4, attributes: [f(0, 0, 'float32x3'), f(1, 3, 'float32x3'), f(2, 6, 'unorm8x4')] },
      { arrayStride: SOLID_STRIDE * 4, stepMode: 'instance', attributes: [f(3, 0, 'float32x4'), f(4, 4, 'float32x4'), f(5, 8, 'float32x4'), f(6, 12, 'unorm8x4'), f(7, 13, 'float32')] },
    ]
    const spaceLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: {} }] })
    const shadowLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } }] })
    const depthStencil: GPUDepthStencilState = { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less-equal' }
    this.shade = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [spaceLayout] }),
      vertex: { module, entryPoint: 'shade_vertex', buffers }, primitive: { topology: 'triangle-list' }, depthStencil,
    })
    this.show = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [spaceLayout, shadowLayout] }),
      vertex: { module, entryPoint: 'solid_vertex', buffers },
      fragment: { module, entryPoint: 'solid_fragment', targets: [{ format }] },
      primitive: { topology: 'triangle-list', frontFace: 'cw', cullMode: 'back' }, depthStencil, multisample: { count: SAMPLES },
    })
    this.space = device.createBuffer({ size: SPACE_SIZE * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
    this.shadow = device.createTexture({ size: [SHADOW, SHADOW], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }).createView()
    this.spaceBind = device.createBindGroup({ layout: spaceLayout, entries: [{ binding: 0, resource: { buffer: this.space } }] })
    this.shadowBind = device.createBindGroup({ layout: shadowLayout, entries: [{ binding: 0, resource: this.shadow }] })
  }

  private mesh(m: Mesh) {
    let made = this.meshes.get(m.id)
    if (!made) {
      const { device } = this
      const buffer = (data: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>, usage: number) => {
        const b = device.createBuffer({ size: data.byteLength, usage: usage | GPUBufferUsage.COPY_DST })
        device.queue.writeBuffer(b, 0, data)
        return b
      }
      this.meshes.set(m.id, (made = { corners: buffer(m.corners, GPUBufferUsage.VERTEX), triangles: buffer(m.triangles, GPUBufferUsage.INDEX), used: 0 }))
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
    const all = (pass: GPURenderPassEncoder, shade: boolean) => {
      pass.setPipeline(shade ? this.shade : this.show)
      pass.setBindGroup(0, this.spaceBind)
      if (!shade) pass.setBindGroup(1, this.shadowBind)
      pass.setVertexBuffer(1, this.things)
      for (const { mesh, start, count, casts } of solids.batches) {
        if (shade && !casts) continue
        const { corners, triangles } = this.mesh(mesh)
        pass.setVertexBuffer(0, corners)
        pass.setIndexBuffer(triangles, 'uint32')
        pass.drawIndexed(mesh.triangles.length, count, 0, 0, start)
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
  }
}
