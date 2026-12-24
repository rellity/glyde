import { alpha, channels, type Color, type ColorInput } from './core/color'
import { Task, type Script } from './core/script'
import { signal } from './core/signal'
import { compose, Label, Shape, Sprite, Transform, type Place } from './components'
import { World, type Entity, type Runner } from './ecs/world'
import type { Game } from './game'
import type { Atlas } from './gpu/atlas'
import { KIND, NO_CLIP, type Quads } from './gpu/quads'
import type { Shader } from './gpu/shader'
import type { Sheet } from './gpu/sheet'
import { Input, type Pointer } from './input'
import type { Bounds } from './physics'
import { Audio, type Sound } from './sound/sound'
import { DEFAULT_FONT } from './ui/layout'
import type { Child } from './ui/node'

/** What part of the world is on screen. World (0, 0) is in the middle by default. */
export class Camera {
  x = 0
  y = 0
  zoom = 1
  /** Screen size in CSS pixels. */
  width = 800
  height = 600
  get bounds(): Bounds {
    const w = this.width / this.zoom / 2
    const h = this.height / this.zoom / 2
    return { left: this.x - w, top: this.y - h, right: this.x + w, bottom: this.y + h }
  }
  /** Zoom so that at least this much of the world fits into the given part of the screen. */
  fit(width: number, height: number, screenWidth = this.width, screenHeight = this.height): void {
    this.zoom = Math.max(0.01, Math.min(screenWidth / width, screenHeight / height))
  }
  toWorld(screenX: number, screenY: number): { x: number; y: number } {
    return { x: (screenX - this.width / 2) / this.zoom + this.x, y: (screenY - this.height / 2) / this.zoom + this.y }
  }
}

/** One screen of the game: a menu, a level. Extend it and override what you need. */
export class Scene {
  world = new World()
  /** Run in order, once per step. */
  systems: Runner[] = []
  /** Images and sounds to load before the scene starts. */
  assets: (Sheet | Sound)[] = []
  camera = new Camera()
  /** Kept when the scene is not running in a browser, so scenes can be tested. */
  input = new Input()
  /** Silent until the scene is on screen. Sounds end with the scene. */
  audio = new Audio()
  background: ColorInput = '#000'
  /** Colors the finished picture again, UI included: the look of an old screen, or a fade to grey. It reads the picture with `screen(x, y)`. */
  filter: Shader | null = null
  /** Simulation steps per second. */
  stepRate = 120
  /** 0.5 is slow motion. */
  speed = 1
  readonly paused = signal(false)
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
  /** Ends all scripts. The game calls this when the scene ends. */
  stopScripts(): void { for (const t of this.tasks.splice(0)) t.stop() }

  /** Advance the simulation by one step. */
  tick(): void {
    const dt = 1 / this.stepRate
    this.remember()
    for (const s of this.systems) s.run(this.world, dt)
    for (const t of [...this.tasks]) t.step(dt)
    this.tasks = this.tasks.filter((t) => !t.done)
    this.step(dt)
    this.steps++
    this.input.endStep()
  }

  /** Does anything move without input? */
  get animated(): boolean {
    return !this.paused.peek() && (this.systems.length > 0 || this.tasks.length > 0 || this.step !== Scene.prototype.step || this.frame !== Scene.prototype.frame)
  }

  // Drawing happens between two steps, so it blends the last two positions.
  private before = { x: new Float64Array(0), y: new Float64Array(0), rotation: new Float64Array(0), scale: new Float64Array(0), born: new Float64Array(0) }

  private remember(): void {
    const { world, before } = this
    if (before.x.length !== world.capacity) for (const k of Object.keys(before) as (keyof typeof before)[]) before[k] = new Float64Array(world.capacity).fill(-1)
    const t = world.store(Transform)
    const { entities, count } = world.query([Transform])
    for (let i = 0; i < count; i++) {
      const e = entities[i]
      before.x[e] = t.x[e]; before.y[e] = t.y[e]; before.rotation[e] = t.rotation[e]; before.scale[e] = t.scale[e]
      before.born[e] = world.stamps[e]
    }
  }

  /** Write everything visible. `blend` is how far we are into the next step, from 0 to 1. False if text did not fit in the atlas. */
  paint(quads: Quads, blend: number, atlas: Atlas | null = null, dpr = 1): boolean {
    const { world, before } = this
    const t = world.store(Transform)
    const s = world.store(Shape)
    const p = world.store(Sprite)
    const l = world.store(Label)
    const kinds = [Shape, Sprite, Label].map((c) => world.query([Transform, c]))
    const depths = [s.z, p.z, l.z]
    // An entity can have several of these. Each item is a row times 4, plus its kind.
    const order: number[] = []
    let layered = false
    kinds.forEach(({ entities, count }, kind) => {
      for (let i = 0; i < count; i++) {
        order.push(entities[i] * 4 + kind)
        layered ||= depths[kind][entities[i]] !== 0
      }
    })
    if (layered) order.sort((a, b) => depths[a & 3][a >> 2] - depths[b & 3][b >> 2] || a - b)

    const { parents, stamps } = world
    const screen = this.screen?.alive ? this.screen.index : -1
    if (screen >= 0) { t.x[screen] = this.camera.x; t.y[screen] = this.camera.y }
    /** Between the last two steps, but not for what did not exist or had another parent at the last one. */
    const placeOf = (e: number, at: Place) => {
      at.x = t.x[e]; at.y = t.y[e]; at.rotation = t.rotation[e]; at.scale = t.scale[e]
      if (blend >= 1 || e === screen || before.born[e] !== stamps[e]) return
      at.x = before.x[e] + (at.x - before.x[e]) * blend
      at.y = before.y[e] + (at.y - before.y[e]) * blend
      at.rotation = before.rotation[e] + (at.rotation - before.rotation[e]) * blend
      at.scale = before.scale[e] + (at.scale - before.scale[e]) * blend
    }
    const at: Place = { x: 0, y: 0, rotation: 0, scale: 1 }
    const outer: Place = { ...at }
    const view = this.camera.bounds
    let fits = true
    for (const item of order) {
      const e = item >> 2
      const kind = item & 3
      placeOf(e, at)
      for (let p = parents[e]; p >= 0; p = parents[p]) {
        if (!world.has(p, Transform)) continue
        placeOf(p, outer)
        compose(at, outer)
      }
      const { rotation, scale } = at
      let { x, y } = at
      if (kind === 2) {
        if (atlas && l.text[e]) fits = this.paintLabel(quads, atlas, dpr, e, x, y) && fits
        continue
      }
      const sheet = kind === 1 ? p.sheet[e] : null
      if (kind === 1 && !sheet) continue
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
      if (x + reach < view.left || x - reach > view.right || y + reach < view.top || y - reach > view.bottom) continue
      if (kind === 0) {
        quads.add(KIND.shape, x, y, hx, hy, s.fill[e], NO_CLIP, s.radius[e] * scale, s.border[e], s.borderWidth[e] * scale,
          rotation, 0, s.fill[e], s.shader[e] ? s.value[e] : 0, undefined, s.shader[e])
      } else {
        const [u0, v0, u1, v1] = sheet!.rect(p.frame[e])
        quads.add(KIND.sprite, x, y, hx, hy, p.tint[e], NO_CLIP, 0, 0, 0, rotation, 0, p.flash[e], sheet!.smooth ? 1 : 0,
          p.flip[e] ? [u1, v0, u0, v1] : [u0, v0, u1, v1], null, sheet)
      }
    }
    return fits
  }

  private paintLabel(quads: Quads, atlas: Atlas, dpr: number, e: number, x: number, y: number): boolean {
    const l = this.world.store(Label)
    const { camera } = this
    // Drawn at the size it has on screen, and placed on whole pixels, so it stays sharp.
    const zoom = camera.zoom * dpr
    const g = atlas.get(l.text[e], { ...DEFAULT_FONT, size: l.size[e], weight: l.weight[e] }, zoom, false)
    if (!g) return false
    const middleX = Math.round(camera.width * dpr) / 2 - camera.x * zoom
    const middleY = Math.round(camera.height * dpr) / 2 - camera.y * zoom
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
