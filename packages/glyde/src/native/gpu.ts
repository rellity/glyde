// The graphics layer of SDL, which is Direct3D 12 or Vulkan. It draws the same quads with the same shader as the web version.

import { channels, type Color } from '../core/color'
import { Atlas } from '../gpu/atlas'
import { Canvas } from '../gpu/canvas'
import { BLENDS, cover, PROGRAM, settled, STRIDE, type Mixing, type Quads } from '../gpu/quads'
import type { Lens } from '../gpu/lens'
import { Shader } from '../gpu/shader'
import type { Sheet } from '../gpu/sheet'
import type { Drawer, Pixels, View } from '../platform'
import { fromBase64, setting } from './os'
import { oneProgram } from './spirv'
import { system, type Commands, type Copy, type Factor, type Half, type Pipeline, type Texture } from './system'
import { FontInk } from './text'

/** What each way of blending takes of the new color, and what it leaves of the old one, and then the same for alpha. */
const FACTORS: Record<Mixing, readonly [Factor, Factor, Factor, Factor]> = {
  normal: ['one', 'one-minus-src-alpha', 'one', 'one-minus-src-alpha'], multiply: ['dst', 'one-minus-src-alpha', 'zero', 'one'],
  screen: ['one', 'one-minus-src', 'one', 'one-minus-src-alpha'], erase: ['zero', 'one-minus-src-alpha', 'zero', 'one-minus-src-alpha'],
}
/** The entry of each program, by its number. */
const ENTRIES = [['gl_vertex', 'gl_fragment'], ['gl_vertex', 'gl_piece'], ['gl_bend', 'gl_mesh']] as const
/** What a quad is made of. */
const FIELDS = ['float4', 'float4', 'float4', 'float4', 'bytes4', 'bytes4', 'bytes4', 'float2'] as const
const VERTICES = 0, PIXELS = 1

interface Picture { width: number; height: number; texture: Texture }
type Size = readonly [number, number]
/** One mask for each part of a list, or one for all of it. */
type Through = readonly Texture[] | { all: Texture }
interface Show { quads: Quads; view: View; picture?: Texture; through: Through; at: number }
/** Everything that is drawn on one picture at once. */
/** What is drawn in the window has no `on` until the end. */
interface Pass { on: Texture | null; size: Size; clear: readonly number[] | null; shows: Show[] }

export class Gpu implements Drawer {
  readonly atlas = new Atlas(new FontInk())
  readonly maxSize = 16_384
  ok = false
  onRestore = () => {}
  /** What SDL draws with: direct3d12, vulkan or metal. */
  driver = ''
  private halves = new Map<string, Half>()
  private pipelines = new Map<number, Pipeline>()
  private images = new Map<number, { texture: Texture; version: number }>()
  /** Those that were on screen before. Their pictures are here, and not in the ones above. */
  private canvases = new Map<Canvas, Picture>()
  private masks: (Picture | undefined)[] = []
  /** What was drawn last, for whoever wants to have it as a picture. */
  private last: Parameters<Drawer['draw']> | null = null
  private atlasTexture: { size: number; texture: Texture } | null = null
  /** The finished picture comes first, then the one before a filter, and then those of a lens. */
  private pictures: (Picture | undefined)[] = []
  width = 1
  height = 1
  waited = 0

  constructor(private plain: Shader, private wanted = setting('GLYDE_GPU')) {}

  start(): void {
    this.driver = system().startGpu(this.wanted || null, !!setting('GLYDE_GPU_CHECKS'))
    this.halves.clear()
    this.pipelines.clear()
    this.images.clear()
    for (const c of this.canvases.keys()) c.lost()
    this.canvases.clear()
    this.masks = []
    this.atlasTexture = null
    this.pictures = []
    this.last = null
    this.atlas.reset()
    // Now, rather than in the middle of the game when each is first seen.
    for (const s of Shader.all) this.pipeline(s, PROGRAM.quads, false, 'normal')
    this.ok = true
  }

  /** One half of a program: that for corners, or that for pixels. */
  private half(shader: Shader, stage: number, entry: string): Half {
    const key = `${shader.id} ${entry}`
    let made = this.halves.get(key)
    if (made) return made
    const code = shader.code('native')
    this.halves.set(key, (made = system().makeHalf(this.driver === 'direct3d12' ? code.hlsl[stage] : oneProgram(fromBase64(code.spirv[stage]), entry), entry, stage === PIXELS)))
    return made
  }

  private pipeline(shader: Shader, program: number, masked: boolean, blend: Mixing): Pipeline {
    const id = ((shader.id * 3 + program) * 2 + (masked ? 1 : 0)) * BLENDS.length + BLENDS.indexOf(blend)
    let made = this.pipelines.get(id)
    if (made) return made
    const [corners, pixels] = ENTRIES[program]
    made = system().makePipeline(this.half(shader, VERTICES, corners), this.half(shader, PIXELS, pixels + (masked ? '_masked' : '')), FIELDS, FACTORS[blend])
    this.pipelines.set(id, made)
    return made
  }

  private image(sheet: Sheet | null): Texture {
    if (sheet instanceof Canvas) { const on = this.canvases.get(sheet); if (on) return on.texture }
    return this.images.get(sheet?.pixels ? sheet.id : 0)!.texture
  }
  /** Before anything is drawn, because textures cannot be filled in between. */
  private prepare(copy: Copy, sheet: Sheet | null): void {
    if (sheet instanceof Canvas && this.canvases.has(sheet)) return
    const id = sheet?.pixels ? sheet.id : 0, version = id ? sheet!.version : 0, known = this.images.get(id)
    if (known?.version === version) return
    const width = id ? sheet!.width : 1, height = id ? sheet!.height : 1
    const texture = known?.texture ?? system().makeTexture(width, height, false)
    this.images.set(id, { texture, version })
    system().fillTexture(copy, texture, width, 0, height, id ? sheet!.pixels! : new Uint8ClampedArray(4), known !== undefined)
  }

  resize(width: number, height: number): void {
    if (width === this.width && height === this.height) return
    this.width = width
    this.height = height
    if (this.ok) for (const p of [...this.pictures.splice(0), ...this.masks.splice(0)]) this.drop(p)
  }

  private drop(p: Picture | undefined): void { if (p) system().freeTexture(p.texture) }
  private picture(width: number, height: number): Picture { return { width, height, texture: system().makeTexture(width, height, true) } }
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
    const commands = system().beginCommands()
    if (!commands) return this.lost()
    const there = this.render(commands, null, ...args)
    this.last = args
    if (!system().sendCommands(commands) || !there) this.lost()
  }
  /** Into the window if there is no `front`. False if the window is gone. */
  private render(commands: Commands, front: Picture | null, ...[lists, background, time, filter, lens, dpr]: Parameters<Drawer['draw']>): boolean {
    const { width, height }: { width: number; height: number } = front ?? this, all: Size = [width, height]
    const news = this.news(lists)
    const [r, g, b] = channels(background), ground = [r / 255, g / 255, b / 255, 1]
    const passes: Pass[] = []
    const begin = (on: Picture | null, size: Size = all, clear: readonly number[] | null = ground) => { passes.push({ on: on?.texture ?? null, size, clear, shows: [] }) }
    const show = ({ quads, view }: { quads: Quads; view: View }, picture?: Texture, through: Through = []) => {
      if (quads.count) passes[passes.length - 1].shows.push({ quads, view, picture, through, at: 0 })
    }
    let used = 0
    /** Draws the masks of a list, each on a picture of its own. Those that are around others come first. */
    const masksOf = ({ quads, view }: { quads: Quads; view: View }, size: Size = all): Texture[] => {
      const done: Texture[] = []
      for (const { quads: shape, inside } of quads.masks) {
        const on = this.offscreen(used++, size[0], size[1], this.masks)
        begin(on, size, [0, 0, 0, 0])
        show({ quads: shape, view }, undefined, inside < 0 ? [] : { all: done[inside] })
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
    this.send(commands, passes)
    let there = true
    if (!front) {
      // Waits for the screen, which sets the pace of the game. There is no picture of the window while it is minimized.
      const before = performance.now(), window = system().windowTexture(commands)
      this.waited = performance.now() - before
      there = window !== null
      for (const p of passes) p.on ??= window?.texture ?? null
    }
    this.run(commands, passes.filter((p) => p.on), time)
    return there
  }

  /** Everything that the card needs for these, which has to be there before the first is drawn. */
  private send(commands: Commands, passes: Pass[]): void {
    const copy = system().beginCopy(commands), lists: Float32Array[] = []
    this.uploadAtlas(copy)
    this.prepare(copy, null)
    let size = 0
    for (const { shows } of passes) for (const s of shows) {
      const numbers = s.quads.count * STRIDE
      s.at = size
      size += numbers
      lists.push(s.quads.floats.subarray(0, numbers))
      for (const b of s.quads.batches) this.prepare(copy, b.sheet)
    }
    system().fillQuads(copy, lists)
    system().endCopy(copy)
  }

  private run(commands: Commands, passes: Pass[], time: number): void {
    const api = system(), empty = this.image(null), atlas = this.atlasTexture!.texture, view = new Float32Array(8)
    for (const { on, size, clear, shows } of passes) {
      const drawing = api.beginDrawing(commands, on!, clear)
      for (const { quads, view: { x, y, scale }, picture, through, at } of shows) {
        view.set([size[0], size[1], x, y, scale, time])
        api.useList(commands, drawing, view, at)
        let last: Pipeline | null = null
        for (const batch of quads.batches) {
          const mask = 'all' in through ? through.all : through[batch.mask]
          const pipeline = this.pipeline(batch.program === PROGRAM.quads && batch.shader ? batch.shader : this.plain, batch.program, mask !== undefined, batch.blend)
          if (pipeline !== last) api.usePipeline(drawing, (last = pipeline))
          api.drawQuads(drawing, picture ?? this.image(batch.sheet), atlas, mask ?? empty, batch.count, batch.start)
        }
      }
      api.endDrawing(drawing)
    }
  }

  async read(canvas: Canvas | null): Promise<Pixels> {
    if (!this.ok || !this.last) throw new Error('There is no picture yet')
    const commands = system().beginCommands()
    if (!commands) throw new Error('The GPU was lost')
    let from: Picture
    if (canvas) {
      // With what is still waiting to be drawn on it.
      const nowhere = this.picture(1, 1)
      this.render(commands, nowhere, [cover(canvas.width, canvas.height, null, canvas)], 0, 0, null, null, 1)
      this.drop(nowhere)
      from = this.canvases.get(canvas)!
    } else this.render(commands, (from = this.offscreen(0, this.width, this.height)), ...this.last)
    const { width, height, texture } = from
    return { width, height, pixels: system().readTexture(commands, texture, width, height) }
  }

  private uploadAtlas(copy: Copy): void {
    const { atlas } = this
    if (this.atlasTexture?.size !== atlas.size) {
      if (this.atlasTexture) system().freeTexture(this.atlasTexture.texture)
      this.atlasTexture = { size: atlas.size, texture: system().makeTexture(atlas.size, atlas.size, false) }
    }
    const dirty = atlas.takeDirty()
    if (dirty) system().fillTexture(copy, this.atlasTexture.texture, atlas.size, dirty.top, dirty.rows, dirty.pixels, false)
  }

  /** The driver was updated, crashed, or the card was removed. */
  private lost(): void {
    console.warn(`[glyde] The GPU was lost, starting it again.`)
    this.close()
    this.start()
    this.onRestore()
  }

  close(): void {
    if (!this.ok) return
    this.ok = false
    system().stopGpu()
  }
}
