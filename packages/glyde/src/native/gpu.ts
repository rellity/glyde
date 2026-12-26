// The graphics layer of SDL, which is Direct3D 12 or Vulkan. It draws the same quads with the same shader as the web version.

import { channels, type Color } from '../core/color'
import { Atlas } from '../gpu/atlas'
import { Canvas } from '../gpu/canvas'
import { BLENDS, cover, KIND, NO_CLIP, NO_UV, PROGRAM, Quads, settled, STRIDE, type Mixing } from '../gpu/quads'
import type { Lens } from '../gpu/lens'
import { Shader } from '../gpu/shader'
import type { Sheet } from '../gpu/sheet'
import type { Drawer, Pixels, View } from '../platform'
import { compileDxbc } from './dxbc'
import { ascii, Struct, toArrayBuffer, type Pointer } from './ffi'
import { lastError, sdl, textAt } from './sdl'
import { FontInk } from './text'

const RGBA8 = 4, FLOAT2 = 10, FLOAT4 = 12, BYTES4 = 20
const ZERO = 1, ONE = 2, SCREEN = 4 /* one minus source color */, REST = 8 /* one minus source alpha */, BELOW = 5 /* what is there */, ADD = 1
/** What each way of blending takes of the new color, and what it leaves of the old one, and then the same for alpha. */
const FACTORS: Record<Mixing, [number, number, number, number]> = {
  normal: [ONE, REST, ONE, REST], multiply: [BELOW, REST, ZERO, ONE], screen: [ONE, SCREEN, ONE, REST], erase: [ZERO, REST, ZERO, REST],
}
/** The entry of each program, by its number. */
const ENTRIES = [['gl_vertex', 'gl_fragment'], ['gl_vertex', 'gl_piece'], ['gl_bend', 'gl_mesh']] as const
/** Where each field of a quad starts, in numbers, and what it is. */
const FIELDS = [[0, FLOAT4], [4, FLOAT4], [8, FLOAT4], [12, FLOAT4], [16, BYTES4], [17, BYTES4], [18, BYTES4], [19, FLOAT2]] as const
const SPIRV = 2, DXBC = 4
const VERTICES = 0, PIXELS = 1
const READ = 1, TARGET = 2
const UPLOAD = 0, DOWNLOAD = 1
const LOAD = 0, CLEAR = 1
/** Picture, atlas and mask. */
const TEXTURES = 3

interface Picture { width: number; height: number; texture: Pointer }
type Size = readonly [number, number]
interface Show { quads: Quads; view: View; picture?: Pointer; through: readonly Pointer[] | Pointer; at: number }
/** Everything that is drawn on one picture at once. */
/** Without `on` it is the window. */
interface Pass { on: Pointer | null; size: Size; clear: readonly number[] | null; shows: Show[] }

const must = <T>(what: string, value: T): NonNullable<T> => {
  if (!value) throw new Error(`${what} failed: ${lastError()}`)
  return value as NonNullable<T>
}

export class Gpu implements Drawer {
  readonly atlas = new Atlas(new FontInk())
  readonly maxSize = 16_384
  ok = false
  onRestore = () => {}
  /** What SDL draws with: direct3d12, vulkan or metal. */
  driver = ''
  private device!: Pointer
  /** SDL wants one with each texture, but the shader reads single pixels. */
  private sampler!: Pointer
  private halves = new Map<string, Pointer>()
  private pipelines = new Map<number, Pointer>()
  private images = new Map<number, { texture: Pointer; version: number }>()
  /** Those that were on screen before. Their pictures are here, and not in the ones above. */
  private canvases = new Map<Canvas, Picture>()
  private masks: (Picture | undefined)[] = []
  private hasDrawn = false
  private atlasTexture: { size: number; texture: Pointer } | null = null
  /** All quads of a frame, one list after the other. */
  private vertices: { buffer: Pointer; transfer: Pointer; size: number } | null = null
  /** The finished picture comes first, then the one before a filter, and then those of a lens. */
  private pictures: (Picture | undefined)[] = []
  private last = new Quads()
  private width = 1
  private height = 1

  constructor(private window: Pointer, private plain: Shader, private copy: Shader) {}

  start(): void {
    const api = sdl(), wants = api.SDL_CreateProperties()
    const yes = (name: string) => api.SDL_SetBooleanProperty(wants, ascii(`SDL.gpu.device.create.${name}`), true)
    yes('shaders.spirv')
    if (process.platform === 'win32') yes('shaders.dxbc')
    if (process.env.GLYDE_GPU_CHECKS) yes('debugmode')
    else api.SDL_SetBooleanProperty(wants, ascii('SDL.gpu.device.create.debugmode'), false)
    // Older graphics of Intel. We never use as many textures at once as they would lack.
    yes('d3d12.allowtier1resourcebinding')
    api.SDL_SetStringProperty(wants, ascii('SDL.gpu.device.create.d3d12.semantic'), ascii('LOC'))
    const name = process.env.GLYDE_GPU
    if (name) api.SDL_SetStringProperty(wants, ascii('SDL.gpu.device.create.name'), ascii(name))
    const device = api.SDL_CreateGPUDeviceWithProperties(wants)
    api.SDL_DestroyProperties(wants)
    if (!device) throw new Error(`This computer has neither Direct3D 12 nor Vulkan, or its graphics driver is too old: ${lastError()}`)
    this.device = device
    this.driver = textAt(api.SDL_GetGPUDeviceDriver(device))
    must('Drawing in the window', api.SDL_ClaimWindowForGPUDevice(device, this.window))
    this.sampler = must('A sampler', api.SDL_CreateGPUSampler(device, new Struct(64).bytes)) as Pointer
    this.halves.clear()
    this.pipelines.clear()
    this.images.clear()
    for (const c of this.canvases.keys()) c.lost()
    this.canvases.clear()
    this.masks = []
    this.atlasTexture = null
    this.pictures = []
    this.vertices = null
    this.hasDrawn = false
    this.atlas.reset()
    // Now, rather than in the middle of the game when each is first seen.
    for (const s of Shader.all) this.pipeline(s, PROGRAM.quads, false, 'normal')
    this.pipeline(this.copy, PROGRAM.quads, false, 'normal', true)
    this.ok = true
  }

  /** One half of a program: that for corners, or that for pixels. */
  private half(shader: Shader, stage: number, entry: string): Pointer {
    const key = `${shader.id} ${entry}`
    let made = this.halves.get(key)
    if (made) return made
    const code = shader.code('native'), direct = this.driver === 'direct3d12'
    const bytes = direct ? compileDxbc(code.hlsl[stage], entry, stage === VERTICES ? 'vs_5_1' : 'ps_5_1') : Buffer.from(code.spirv[stage], 'base64')
    const name = ascii(entry), info = new Struct(56).u32(0, bytes.length).ptr(8, bytes).ptr(16, name).u32(24, direct ? DXBC : SPIRV, stage, stage === PIXELS ? TEXTURES : 0, 0, 0, 1)
    this.halves.set(key, (made = must('A shader', sdl().SDL_CreateGPUShader(this.device, info.bytes)) as Pointer))
    return made
  }

  /** The window has a format of its own. */
  private pipeline(shader: Shader, program: number, masked: boolean, blend: Mixing, window = false): Pointer {
    const id = (((shader.id * 3 + program) * 2 + (masked ? 1 : 0)) * BLENDS.length + BLENDS.indexOf(blend)) * 2 + (window ? 1 : 0)
    let made = this.pipelines.get(id)
    if (made) return made
    const [from, to, alpha, rest] = FACTORS[blend]
    const buffers = new Struct(16).u32(0, 0, STRIDE * 4, 1 /* one for each quad */)
    const fields = new Struct(16 * FIELDS.length)
    FIELDS.forEach(([word, format], i) => fields.u32(i * 16, i, 0, format, word * 4))
    const target = new Struct(36).u32(0, window ? sdl().SDL_GetGPUSwapchainTextureFormat(this.device, this.window) : RGBA8, from, to, ADD, alpha, rest, ADD).u32(28, 1 << 8 /* blends */)
    const info = new Struct(168)
      .ptr(0, this.half(shader, VERTICES, ENTRIES[program][0])).ptr(8, this.half(shader, PIXELS, ENTRIES[program][1] + (masked ? '_masked' : '')))
      .ptr(16, buffers.bytes).u32(24, 1).ptr(32, fields.bytes).u32(40, FIELDS.length)
      .u32(48, 1 /* triangle strip */).ptr(136, target.bytes).u32(144, 1)
    this.pipelines.set(id, (made = must('A pipeline', sdl().SDL_CreateGPUGraphicsPipeline(this.device, info.bytes)) as Pointer))
    return made
  }

  private texture(width: number, height: number, use = READ): Pointer {
    return must('A texture', sdl().SDL_CreateGPUTexture(this.device, new Struct(36).u32(0, 0, RGBA8, use, width, height, 1, 1, 0).bytes)) as Pointer
  }
  private transfer(size: number, use = UPLOAD): Pointer {
    return must('Room for the graphics card', sdl().SDL_CreateGPUTransferBuffer(this.device, new Struct(12).u32(0, use, size).bytes)) as Pointer
  }
  private fill(transfer: Pointer, bytes: Uint8Array | Uint8ClampedArray, cycle: boolean): void {
    const at = must('Writing for the graphics card', sdl().SDL_MapGPUTransferBuffer(this.device, transfer, cycle)) as Pointer
    new Uint8Array(toArrayBuffer(at, 0, bytes.length)).set(bytes)
    sdl().SDL_UnmapGPUTransferBuffer(this.device, transfer)
  }
  /** Rows of a texture, always over its whole width. */
  private upload(copy: Pointer, texture: Pointer, width: number, top: number, rows: number, pixels: Uint8ClampedArray, cycle: boolean): void {
    const transfer = this.transfer(width * rows * 4)
    this.fill(transfer, pixels.subarray(0, width * rows * 4), false)
    sdl().SDL_UploadToGPUTexture(copy, new Struct(24).ptr(0, transfer).u32(12, width, rows).bytes, region(texture, width, rows, top), cycle)
    // SDL keeps it until the card has read it.
    sdl().SDL_ReleaseGPUTransferBuffer(this.device, transfer)
  }

  private image(sheet: Sheet | null): Pointer {
    if (sheet instanceof Canvas) { const on = this.canvases.get(sheet); if (on) return on.texture }
    return this.images.get(sheet?.pixels ? sheet.id : 0)!.texture
  }
  /** Before anything is drawn, because textures cannot be filled in between. */
  private prepare(copy: Pointer, sheet: Sheet | null): void {
    if (sheet instanceof Canvas && this.canvases.has(sheet)) return
    const id = sheet?.pixels ? sheet.id : 0, version = id ? sheet!.version : 0, known = this.images.get(id)
    if (known?.version === version) return
    const width = id ? sheet!.width : 1, height = id ? sheet!.height : 1
    const texture = known?.texture ?? this.texture(width, height)
    this.images.set(id, { texture, version })
    this.upload(copy, texture, width, 0, height, id ? sheet!.pixels! : new Uint8ClampedArray(4), known !== undefined)
  }

  resize(width: number, height: number): void {
    if (width === this.width && height === this.height) return
    this.width = width
    this.height = height
    if (this.ok) for (const p of [...this.pictures.splice(0), ...this.masks.splice(0)]) this.drop(p)
  }

  private drop(p: Picture | undefined): void { if (p) sdl().SDL_ReleaseGPUTexture(this.device, p.texture) }
  private picture(width: number, height: number): Picture { return { width, height, texture: this.texture(width, height, READ | TARGET) } }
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
    const front = this.offscreen(0, this.width, this.height), commands = this.commands()
    if (!commands) return this.lost()
    const there = this.render(commands, front, true, ...args)
    this.hasDrawn = true
    if (!sdl().SDL_SubmitGPUCommandBuffer(commands) || !there) this.lost()
  }
  /** The finished picture, for the window. A list of its own, because a filter may be in the same frame. */
  private whole(width: number, height: number): { quads: Quads; view: View } {
    const { last } = this
    last.clear()
    last.add(KIND.shape, width / 2, height / 2, width / 2, height / 2, 0xffffffff, NO_CLIP, 0, 0, 0, 0, 0, 0xffffffff, 0, NO_UV, this.copy)
    return { quads: last, view: { scale: 1, x: 0, y: 0 } }
  }
  private commands(): Pointer | null { return sdl().SDL_AcquireGPUCommandBuffer(this.device) }

  /** False if there is no window any more. */
  private render(commands: Pointer, front: Picture, visible: boolean, ...[lists, background, time, filter, lens, dpr]: Parameters<Drawer['draw']>): boolean {
    const { width, height } = front, all: Size = [width, height]
    const news = this.news(lists)
    const [r, g, b] = channels(background), ground = [r / 255, g / 255, b / 255, 1]
    const passes: Pass[] = []
    const begin = (on: Picture, size: Size = all, clear: readonly number[] | null = ground) => { passes.push({ on: on.texture, size, clear, shows: [] }) }
    /** `through` has the masks of the list, or one for all of it. */
    const show = ({ quads, view }: { quads: Quads; view: View }, picture?: Pointer, through: readonly Pointer[] | Pointer = []) => {
      if (quads.count) passes[passes.length - 1].shows.push({ quads, view, picture, through, at: 0 })
    }
    let used = 0
    /** Draws the masks of a list, each on a picture of its own. Those that are around others come first. */
    const masksOf = ({ quads, view }: { quads: Quads; view: View }, size: Size = all): Pointer[] => {
      const done: Pointer[] = []
      for (const { quads: shape, inside } of quads.masks) {
        const on = this.offscreen(used++, size[0], size[1], this.masks)
        begin(on, size, [0, 0, 0, 0])
        show({ quads: shape, view }, undefined, inside < 0 ? [] : done[inside])
        done.push(on.texture)
      }
      return done
    }
    const flat = { scale: 1, x: 0, y: 0 }
    for (const { on, quads, ground } of news) {
      const size = [on.width, on.height] as const, list = { quads, view: flat }
      const masks = masksOf(list, size)
      const [r, g, b, a] = channels(ground ?? 0)
      begin(on, size, ground === null ? null : [r / 255 * a, g / 255 * a, b / 255 * a, a])
      show(list, undefined, masks)
    }
    const screen = filter && this.offscreen(1, width, height)
    const masks = lists.map((l) => masksOf(l))
    if (lens) {
      const plan = lens.plan(width, height, dpr)
      const pictures = plan.sizes.map(([w, h], i) => this.offscreen(i + 2, w, h))
      begin(pictures[0])
      show(lists[0], undefined, masks[0])
      for (const p of plan.passes) {
        begin(pictures[p.to], plan.sizes[p.to])
        show({ quads: p.quads, view: flat }, pictures[p.from].texture)
      }
      begin(screen ?? front)
      for (const p of plan.last) show({ quads: p.quads, view: flat }, pictures[p.from].texture)
      lists.slice(1).forEach((l, i) => show(l, undefined, masks[i + 1]))
    } else {
      begin(screen ?? front)
      lists.forEach((l, i) => show(l, undefined, masks[i]))
    }
    if (screen) {
      begin(front)
      show(cover(width, height, filter), screen.texture)
    }
    // With our own program: that of SDL needs a newer kind of shader, which older drivers do not have.
    if (visible) passes.push({ on: null, size: all, clear: ground, shows: [{ ...this.whole(width, height), picture: front.texture, through: [], at: 0 }] })
    this.send(commands, passes)
    if (!visible) { this.run(commands, passes, time); return true }
    // Waits for the screen, which sets the pace of the game. There is no picture of the window while it is minimized.
    const window = new BigUint64Array(1)
    const there = sdl().SDL_WaitAndAcquireGPUSwapchainTexture(commands, this.window, window, null, null)
    if (there && window[0]) passes[passes.length - 1].on = Number(window[0]) as Pointer
    else passes.pop()
    this.run(commands, passes, time, there && window[0] ? passes.length - 1 : -1)
    return there
  }

  /** Everything that the card needs for these, which has to be there before the first is drawn. */
  private send(commands: Pointer, passes: Pass[]): void {
    const api = sdl(), copy = must('Sending pictures', api.SDL_BeginGPUCopyPass(commands)) as Pointer
    this.uploadAtlas(copy)
    this.prepare(copy, null)
    let size = 0
    for (const { shows } of passes) for (const s of shows) {
      s.at = size
      size += s.quads.count * STRIDE * 4
      for (const b of s.quads.batches) this.prepare(copy, b.sheet)
    }
    if (size) {
      if (!this.vertices || this.vertices.size < size) {
        if (this.vertices) { api.SDL_ReleaseGPUBuffer(this.device, this.vertices.buffer); api.SDL_ReleaseGPUTransferBuffer(this.device, this.vertices.transfer) }
        const room = Math.max(size * 2, 65_536)
        this.vertices = { size: room, transfer: this.transfer(room), buffer: must('A buffer', api.SDL_CreateGPUBuffer(this.device, new Struct(12).u32(0, 1 /* vertices */, room).bytes)) as Pointer }
      }
      const { buffer, transfer } = this.vertices
      const to = new Uint8Array(toArrayBuffer(must('Writing for the graphics card', api.SDL_MapGPUTransferBuffer(this.device, transfer, true)) as Pointer, 0, size))
      for (const { shows } of passes) for (const { quads, at } of shows) to.set(new Uint8Array(quads.floats.buffer, quads.floats.byteOffset, quads.count * STRIDE * 4), at)
      api.SDL_UnmapGPUTransferBuffer(this.device, transfer)
      api.SDL_UploadToGPUBuffer(copy, new Struct(16).ptr(0, transfer).bytes, new Struct(16).ptr(0, buffer).u32(12, size).bytes, true)
    }
    api.SDL_EndGPUCopyPass(copy)
  }

  private run(commands: Pointer, passes: Pass[], time: number, window = -1): void {
    const api = sdl(), empty = this.image(null), view = new Float32Array(8)
    const target = new Struct(64), start = new Struct(16), textures = new BigUint64Array(TEXTURES * 2)
    textures[2] = BigInt(this.atlasTexture!.texture)
    textures[1] = textures[3] = textures[5] = BigInt(this.sampler)
    for (const [i, { on, size, clear, shows }] of passes.entries()) {
      const pass = must('Drawing', api.SDL_BeginGPURenderPass(commands, target.ptr(0, on).f32(16, ...(clear ?? [0, 0, 0, 0])).u32(32, clear ? CLEAR : LOAD).bytes, 1, null)) as Pointer
      for (const { quads, view: { x, y, scale }, picture, through, at } of shows) {
        view.set([size[0], size[1], x, y, scale, time])
        api.SDL_PushGPUVertexUniformData(commands, 0, view, 32)
        api.SDL_PushGPUFragmentUniformData(commands, 0, view, 32)
        api.SDL_BindGPUVertexBuffers(pass, 0, start.ptr(0, this.vertices!.buffer).u32(8, at).bytes, 1)
        let last: Pointer | null = null
        for (const batch of quads.batches) {
          const mask = typeof through === 'number' ? through : (through as readonly Pointer[])[batch.mask]
          const pipeline = this.pipeline(batch.program === PROGRAM.quads && batch.shader ? batch.shader : this.plain, batch.program, mask !== undefined, batch.blend, i === window)
          if (pipeline !== last) api.SDL_BindGPUGraphicsPipeline(pass, (last = pipeline))
          textures[0] = BigInt(picture ?? this.image(batch.sheet))
          textures[4] = BigInt(mask ?? empty)
          api.SDL_BindGPUFragmentSamplers(pass, 0, textures, TEXTURES)
          api.SDL_DrawGPUPrimitives(pass, 4, batch.count, 0, batch.start)
        }
      }
      api.SDL_EndGPURenderPass(pass)
    }
  }

  async read(canvas: Canvas | null): Promise<Pixels> {
    if (!this.ok || !this.hasDrawn) throw new Error('There is no picture yet')
    const api = sdl(), commands = must('Reading the picture', this.commands()) as Pointer
    let from = this.offscreen(0, this.width, this.height)
    if (canvas) {
      // With what is still waiting to be drawn on it.
      const nowhere = this.picture(1, 1)
      this.render(commands, nowhere, false, [cover(canvas.width, canvas.height, null, canvas)], 0, 0, null, null, 1)
      this.drop(nowhere)
      from = this.canvases.get(canvas)!
    }
    const { width, height, texture } = from, size = width * height * 4, transfer = this.transfer(size, DOWNLOAD)
    const copy = api.SDL_BeginGPUCopyPass(commands)
    api.SDL_DownloadFromGPUTexture(copy, region(texture, width, height), new Struct(24).ptr(0, transfer).u32(12, width, height).bytes)
    api.SDL_EndGPUCopyPass(copy)
    const fence = must('Reading the picture', api.SDL_SubmitGPUCommandBufferAndAcquireFence(commands)) as Pointer
    api.SDL_WaitForGPUFences(this.device, true, new BigUint64Array([BigInt(fence)]), 1)
    api.SDL_ReleaseGPUFence(this.device, fence)
    const pixels = new Uint8ClampedArray(size)
    pixels.set(new Uint8Array(toArrayBuffer(must('Reading the picture', api.SDL_MapGPUTransferBuffer(this.device, transfer, false)) as Pointer, 0, size)))
    api.SDL_UnmapGPUTransferBuffer(this.device, transfer)
    api.SDL_ReleaseGPUTransferBuffer(this.device, transfer)
    return { width, height, pixels }
  }

  private uploadAtlas(copy: Pointer): void {
    const { atlas } = this
    if (this.atlasTexture?.size !== atlas.size) {
      if (this.atlasTexture) sdl().SDL_ReleaseGPUTexture(this.device, this.atlasTexture.texture)
      this.atlasTexture = { size: atlas.size, texture: this.texture(atlas.size, atlas.size) }
    }
    const dirty = atlas.takeDirty()
    if (dirty) this.upload(copy, this.atlasTexture.texture, atlas.size, dirty.top, dirty.rows, dirty.pixels, false)
  }

  /** The driver was updated, crashed, or the card was removed. */
  private lost(): void {
    console.warn(`[glyde] The GPU was lost, starting it again. ${lastError()}`)
    this.close()
    this.start()
    this.onRestore()
  }

  close(): void {
    if (!this.ok) return
    this.ok = false
    sdl().SDL_ReleaseWindowFromGPUDevice(this.device, this.window)
    sdl().SDL_DestroyGPUDevice(this.device)
  }
}

const region = (texture: Pointer, width: number, rows: number, top = 0): Uint8Array => new Struct(40).ptr(0, texture).u32(20, top).u32(28, width, rows, 1).bytes
