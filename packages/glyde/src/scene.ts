import { alpha, channels, type Color, type ColorInput } from './core/color'
import { Task, type Script } from './core/script'
import { signal, type Readable } from './core/signal'
import { compose, Label, place, Shape, Sprite, Transform, type Place } from './components'
import { World, type Entity, type Runner } from './ecs/world'
import type { Game } from './game'
import type { Atlas } from './gpu/atlas'
import { GLOW, KIND, NO_CLIP, type Quads } from './gpu/quads'
import type { Lens } from './gpu/lens'
import type { Shader } from './gpu/shader'
import type { Sheet } from './gpu/sheet'
import { actionsOf, Input, type Actions, type Pointer } from './input'
import { Camera } from './camera'
import { Backdrop, drawBackdrop } from './backdrop'
import { drawLine, drawTrail, Line, Trail } from './line'
import { faceOf, type Font } from './font'
import type { Bounds } from './physics'
import type { Land } from './iso/land'
import type { Isometric } from './iso/view'
import type { Figure } from './space/figure'
import type { WorldView } from './view'
import { Tiles } from './tiles'
import { Audio, type Sound } from './sound/sound'
import { DEFAULT_FONT } from './ui/layout'
import type { Child } from './ui/node'

const NONE = { entities: [] as number[], count: 0 }

/** One screen of the game: a menu, a level. Extend it and override what you need. */
export class Scene {
  world = new World()
  /** Run in order, once per step. */
  systems: Runner[] = []
  /** Images, sounds, fonts and models to load before the scene starts. */
  assets: (Sheet | Sound | Font | Figure)[] = []
  camera = new Camera()
  /** How the world is seen. Without one it is flat. `isometric()` looks at it from an angle, and `perspective()` from a place in it, with real depth. */
  view: WorldView | null = null
  /** Ground, walls and houses, for scenes with an `isometric` view. */
  land: Land | null = null
  /** Kept when the scene is not running in a browser, so scenes can be tested. */
  input = new Input()
  /** Names for keys and gamepad buttons, to use with `input`. A signal works too, so that players can change them. */
  actions: Actions | Readable<Actions> = {}
  /** Silent until the scene is on screen. Sounds end with the scene. */
  audio = new Audio()
  background: ColorInput = '#000'
  /** Colors the finished picture again, UI included: the look of an old screen, or a fade to grey. It reads the picture with `screen(x, y)`. */
  filter: Shader | null = null
  /** Blur, bloom and dark corners for the world, made with `lens()`. The interface stays sharp. */
  lens: Lens | null = null
  /** Simulation steps per second. */
  stepRate = 120
  /** 0.5 is slow motion. */
  speed = 1
  readonly paused = signal(false)
  /**
   * When the game stands still and is silent by itself.
   * - `'hidden'`: in another tab, or minimized.
   * - `'unfocused'`: also when the player clicks into another window.
   * - `'never'`: it goes on, and follows the real clock. If the computer could not keep up,
   *   it takes the missing steps as soon as it can, up to a minute of them.
   */
  pauseWhen: 'hidden' | 'unfocused' | 'never' = 'hidden'
  /** Steps taken so far. */
  steps = 0
  /** Set while the scene is on screen. */
  game: Game | null = null

  enter(): void {}
  exit(): void {}
  /** After the systems, once per simulation step. Game rules go here. */
  step(dt: number): void { void dt }
  /** Once per drawn frame. Only for looks, such as moving the camera. */
  frame(dt: number): void { void dt }
  /** The player left, in the sense of `pauseWhen`; with `'never'`, when nobody can see the game. A good moment to open a pause menu. */
  away(): void {}
  /** The player returned. `missed` is how many real seconds went by without the game. */
  back(missed: number): void { void missed }
  /** Build the UI. Runs once, when the scene starts. */
  ui(): Child { return null }
  pointerDown(p: Pointer): void { void p }
  pointerMove(p: Pointer): void { void p }
  pointerUp(p: Pointer): void { void p }
  /** A key went down. Works while paused too, unlike `input`, which is for steps. */
  keyDown(code: string): void { void code }

  private screen: Entity | null = null
  /** Stays in the middle of the screen, wherever the camera goes. Give it children for things that cover the world. */
  get overlay(): Entity { return this.screen?.alive ? this.screen : (this.screen = this.world.spawn(Transform)) }

  private tasks: Task[] = []
  /** Start a script. It runs alongside the systems until it ends, or until the scene does. */
  play(script: Script<unknown>): Task {
    const task = new Task(script)
    this.tasks.push(task)
    return task
  }
  /** Does any script still run? */
  get playing(): boolean { return this.tasks.length > 0 }
  /** Ends all scripts. The game calls this when the scene ends. */
  stopScripts(): void { for (const t of this.tasks.splice(0)) t.stop() }

  /** Tell the others about `view`. The game calls this before anybody needs it. */
  setView(): void {
    this.camera.view = this.view
    if (this.view && 'camera' in this.view) this.view.camera = this.camera
    if (this.land) this.land.view = this.view as Isometric | null
  }

  /** Advance the simulation by one step. */
  tick(): void {
    const dt = 1 / this.stepRate
    if (this.camera.view !== this.view || this.land) this.setView()
    this.input.actions = actionsOf(this.actions)
    this.remember()
    this.land?.run(this.world, this.camera)
    for (const s of this.systems) s.run(this.world, dt)
    for (const t of [...this.tasks]) t.step(dt)
    this.tasks = this.tasks.filter((t) => !t.done)
    this.step(dt)
    this.steps++
    this.input.endStep(dt)
  }

  /** Does anything move without input? */
  get animated(): boolean {
    return !this.paused.peek() && (this.land !== null || this.systems.length > 0 || this.tasks.length > 0 || this.step !== Scene.prototype.step || this.frame !== Scene.prototype.frame)
  }

  // Drawing happens between two steps, so it blends the last two positions.
  private before = { x: new Float64Array(0), y: new Float64Array(0), rotation: new Float64Array(0), scale: new Float64Array(0), level: new Float64Array(0), up: new Float64Array(0), born: new Float64Array(0) }

  private remember(): void {
    const { world, before } = this
    if (before.x.length !== world.capacity) for (const k of Object.keys(before) as (keyof typeof before)[]) before[k] = new Float64Array(world.capacity).fill(-1)
    const t = world.store(Transform)
    const { entities, count } = world.query([Transform])
    for (let i = 0; i < count; i++) {
      const e = entities[i]
      before.x[e] = t.x[e]; before.y[e] = t.y[e]; before.rotation[e] = t.rotation[e]; before.scale[e] = t.scale[e]; before.level[e] = t.level[e]; before.up[e] = t.up[e]
      before.born[e] = world.stamps[e]
    }
  }

  /** Between the last two steps, but not for what did not exist or had another parent at the last one. */
  between(e: number, blend: number, at: Place): void {
    const { world, before } = this
    const t = world.store(Transform)
    at.x = t.x[e]; at.y = t.y[e]; at.rotation = t.rotation[e]; at.scale = t.scale[e]; at.level = t.level[e]; at.up = t.up[e]
    if (blend >= 1 || (this.screen?.alive && e === this.screen.index) || before.born[e] !== world.stamps[e]) return
    at.x = before.x[e] + (at.x - before.x[e]) * blend
    at.y = before.y[e] + (at.y - before.y[e]) * blend
    at.rotation = before.rotation[e] + (at.rotation - before.rotation[e]) * blend
    at.scale = before.scale[e] + (at.scale - before.scale[e]) * blend
    if (!this.view) return
    at.up = before.up[e] + (at.up - before.up[e]) * blend
    // Where stairs begin, both change at once. The height goes on evenly, and the floor is that of the last step.
    at.up += (before.level[e] - at.level) * (1 - blend) * this.view.level
  }
  private outer = place()
  drawnAt(e: number, blend: number, at: Place): void {
    const { world, outer } = this
    this.between(e, blend, at)
    for (let p = world.parents[e]; p >= 0; p = world.parents[p]) {
      if (!world.has(p, Transform)) continue
      this.between(p, blend, outer)
      compose(at, outer)
    }
  }
  /** Where an entity is drawn. A little behind `worldPlace`, because drawing happens between two steps. */
  placeOf(entity: Entity, blend = 1): Place {
    const at: Place = place()
    this.drawnAt(entity.index, blend, at)
    return at
  }

  /** Write everything visible. `blend` is how far we are into the next step, from 0 to 1. False if text did not fit in the atlas. */
  paint(quads: Quads, blend: number, atlas: Atlas | null = null, dpr = 1): boolean {
    this.setView()
    if (this.view) return this.view.paint(this, quads, blend, atlas, dpr)
    const { world } = this
    const t = world.store(Transform)
    const s = world.store(Shape)
    const p = world.store(Sprite)
    const l = world.store(Label)
    // By the number that they have below. 4 is for systems that draw.
    const types = [Shape, Sprite, Label, Tiles, null, Line, Trail, Backdrop]
    const kinds = types.map((c) => (c ? world.query([Transform, c]) : NONE))
    const drawers = this.systems.filter((r) => r.draw)
    const g = world.store(Tiles)
    const depths: ArrayLike<number>[] = [s.z, p.z, l.z, g.z, [], world.store(Line).z, world.store(Trail).z, world.store(Backdrop).z]
    const depth = (item: number) => ((item & 7) === 4 ? drawers[(item >> 3) - world.capacity].z ?? 0 : depths[item & 7][item >> 3])
    // An entity can have several of these. Each item is a row times 8, plus its kind.
    const order: number[] = []
    let layered = false
    kinds.forEach(({ entities, count }, kind) => {
      for (let i = 0; i < count; i++) {
        order.push(entities[i] * 8 + kind)
        layered ||= depths[kind][entities[i]] !== 0
      }
    })
    // Numbered after all entities, so that they are drawn later at the same depth.
    drawers.forEach((r, i) => { order.push((world.capacity + i) * 8 + 4); layered ||= Boolean(r.z) })
    if (layered) order.sort((a, b) => depth(a) - depth(b) || a - b)

    const screen = this.screen?.alive ? this.screen.index : -1
    if (screen >= 0) { t.x[screen] = this.camera.viewX; t.y[screen] = this.camera.viewY }
    const at: Place = place()
    const view = this.camera.bounds
    let fits = true
    for (const item of order) {
      const e = item >> 3
      const kind = item & 7
      if (kind === 4) {
        drawers[e - world.capacity].draw!(quads, view, (1 - blend) / this.stepRate)
        continue
      }
      this.drawnAt(e, blend, at)
      if (kind > 4) {
        if (kind === 5) drawLine(quads, world, e, at)
        else if (kind === 6) drawTrail(quads, world, e, at, (1 - blend) / this.stepRate)
        else drawBackdrop(quads, world, e, at, { x: this.camera.viewX, y: this.camera.viewY }, view, (this.steps + blend - 1) / this.stepRate, { zoom: this.camera.zoom * dpr, ...this.pixels(dpr) })
        continue
      }
      const { x, y, scale } = at
      if (kind === 2) {
        if (atlas && l.text[e]) fits = this.paintLabel(quads, atlas, dpr, e, x, y) && fits
        continue
      }
      if (kind === 3) {
        const zoom = this.camera.zoom * dpr
        g.map[e]?.draw(quads, x, y, scale, view, { zoom, ...this.pixels(dpr) }, g.tint[e])
        continue
      }
      this.figure(quads, e, kind, at, view)
    }
    return fits
  }

  /** Is this row the overlay? */
  isOverlay(row: number): boolean { return this.screen?.alive === true && this.screen.index === row }

  /** Draws the Shape (kind 0) or Sprite (1) of a row. */
  figure(quads: Quads, e: number, kind: number, at: Place, view: Bounds): void {
    const { world } = this
    const s = world.store(Shape), p = world.store(Sprite)
    const { rotation, scale } = at
    let { x, y } = at
    const sheet = kind === 1 ? p.sheet[e] : null
    if (kind === 1 && !sheet) return
    const hx = (kind === 0 ? s.width[e] : p.width[e] || sheet!.frameWidth) * scale / 2
    const hy = (kind === 0 ? s.height[e] : p.height[e] || sheet!.frameHeight) * scale / 2
    if (kind === 1) {
      // Turn around the anchor, not the middle of the image.
      const ax = (1 - 2 * (p.flip[e] ? 1 - p.anchorX[e] : p.anchorX[e])) * hx
      const ay = (1 - 2 * p.anchorY[e]) * hy
      const c = Math.cos(rotation), sn = Math.sin(rotation)
      x += ax * c - ay * sn
      y += ax * sn + ay * c
    }
    const reach = hx + hy
    if (x + reach < view.left || x - reach > view.right || y + reach < view.top || y - reach > view.bottom) return
    if (kind === 0) {
      quads.add(s.glow[e] ? KIND.shape | GLOW : KIND.shape, x, y, hx, hy, s.fill[e], NO_CLIP, s.radius[e] * scale, s.border[e], s.borderWidth[e] * scale,
        rotation, 0, s.fill[e], s.shader[e] ? s.value[e] : 0, undefined, s.shader[e])
    } else {
      const [u0, v0, u1, v1] = sheet!.rect(p.frame[e])
      quads.add(p.glow[e] ? KIND.sprite | GLOW : KIND.sprite, x, y, hx, hy, p.tint[e], NO_CLIP, 0, 0, 0, rotation, 0, p.flash[e], sheet!.smooth ? 1 : 0,
        p.flip[e] ? [u1, v0, u0, v1] : [u0, v0, u1, v1], null, sheet)
    }
  }

  /** Where the 0, 0 of the world is on screen, in device pixels. */
  pixels(dpr: number): { middleX: number; middleY: number } {
    const { width, height, zoom, viewX, viewY } = this.camera
    return { middleX: Math.round(width * dpr) / 2 - viewX * zoom * dpr, middleY: Math.round(height * dpr) / 2 - viewY * zoom * dpr }
  }

  paintLabel(quads: Quads, atlas: Atlas, dpr: number, e: number, x: number, y: number): boolean {
    const l = this.world.store(Label)
    const { camera } = this
    // Drawn at the size it has on screen, and placed on whole pixels, so it stays sharp.
    const zoom = camera.zoom * dpr
    const g = atlas.get(l.text[e], { ...DEFAULT_FONT, ...faceOf(l.font[e], l.weight[e], DEFAULT_FONT), size: l.size[e] }, zoom, false)
    if (!g) return false
    const { middleX, middleY } = this.pixels(dpr)
    const left = Math.round(x * zoom + middleX - g.width / 2)
    const top = Math.round(y * zoom + middleY - g.height / 2)
    const draw = (offset: number, c: Color) => quads.add(KIND.mask,
      (left + offset + g.width / 2 - middleX) / zoom, (top + offset + g.height / 2 - middleY) / zoom,
      g.width / 2 / zoom, g.height / 2 / zoom, alpha(c, channels(c)[3] * l.opacity[e]), NO_CLIP, 0, 0, 0, 0, 0, c, 0,
      [g.u, g.v, g.u + g.width, g.v + g.height])
    if (l.shadow[e] >>> 24) draw(Math.max(1, Math.round(l.size[e] * zoom / 14)), l.shadow[e])
    draw(0, l.color[e])
    return true
  }
}

/** Run a scene without a browser, for tests and tools. */
export function simulate<S extends Scene>(scene: S, seconds: number): S {
  if (scene.steps === 0) scene.enter()
  for (let i = Math.round(seconds * scene.stepRate); i > 0; i--) scene.tick()
  return scene
}
