import { active } from './active'
import type { ColorInput } from './core/color'
import { Task, type Script } from './core/script'
import { signal, type Readable } from './core/signal'
import type { Game } from './game'
import type { Atlas } from './gpu/atlas'
import type { Quads } from './gpu/quads'
import type { Lens } from './gpu/lens'
import type { Shader } from './gpu/shader'
import type { Sheet } from './gpu/sheet'
import { actionsOf, born, Input, type Actions, type DroppedFile, type Pointer } from './input'
import { Camera } from './camera'
import { Pen, type Paper } from './pen'
import type { Font } from './font'
import type { Land } from './iso/land'
import type { Isometric } from './iso/view'
import { Audio, type Sound } from './sound/sound'
import { BEFORE, compose, everything, Group, MOVES, own, PAINT, place, STEP, type At, type Painting, type Place } from './thing'
import type { Child } from './ui/node'

/** Kept outside, because games have methods of their own with such names. */
const endings = new WeakMap<Scene, AbortController>()
/** The game calls this after `exit`. */
export function endScene(scene: Scene): void { endings.get(scene)?.abort(); endings.delete(scene) }

/** One screen of the game: a menu, a level. Extend it and override what you need. */
export class Scene {
  /** Everything that was added, to draw it. */
  readonly things: Group = new Group()
  /** Images and sounds to load before the scene starts. */
  assets: (Sheet | Sound | Font)[] = []
  camera = new Camera()
  /** How the world is seen. Without one it is flat. `isometric()` looks at it from an angle. */
  view: Isometric | null = null
  /** Ground, walls and houses, for scenes with a `view`. */
  land: Land | null = null
  /** Kept when the scene is not running in a browser, so scenes can be tested. */
  input: Input = born.input ?? new Input()
  /** Names for keys and gamepad buttons, to use with `input`. A signal works too, so that players can change them. */
  actions: Actions | Readable<Actions> = {}
  /** Silent until the scene is on screen. Sounds end with the scene. */
  audio: Audio = born.audio ?? new Audio()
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
  // It is there from `enter` on. Only a scene in a test has none.
  game: Game = null as unknown as Game

  enter(): void {}
  exit(): void {}
  /** Once per simulation step. Everything that moves goes here, in the order that you want. */
  step(dt: number): void { void dt }
  /** Once per drawn frame. Only for looks, such as moving the camera. */
  frame(dt: number): void { void dt }
  /** Draw by hand in every frame, in units of the world and over everything in it. For something in between, add a `Drawing`. */
  draw(g: Pen): void { void g }
  /** The player left, in the sense of `pauseWhen`; with `'never'`, when nobody can see the game. A good moment to open a pause menu. */
  away(): void {}
  /** The player returned. `missed` is how many real seconds went by without the game. */
  back(missed: number): void { void missed }
  /** Build the UI. Runs once, when the scene starts. */
  ui(): Child { return null }
  pointerDown(p: Pointer): void { void p }
  pointerMove(p: Pointer): void { void p }
  pointerUp(p: Pointer): void { void p }
  /** The mouse wheel, or two fingers on a touchpad. Down is positive, and a notch is about 100. Without this method, a page scrolls. */
  wheel(p: Pointer, dy: number): void { void p; void dy }
  /** Letters as they are typed, with capitals and accents, that no `input` of the interface took. */
  typed(text: string): void { void text }
  /** Files that were dropped on the game, and where. */
  dropped(files: DroppedFile[], p: Pointer): void { void files; void p }
  /** A key went down. Works while paused too, unlike `input`, which is for steps. */
  keyDown(code: string, player?: number): void { void code; void player }

  /** Show something: a `Sprite`, a `Circle`, a `Group` with things in it. It is drawn until its `remove()`. Gives it back. */
  add<T extends Group>(thing: T): T { return this.things.add(thing) }

  private screen: Group | null = null
  /** Stays in the middle of the screen, wherever the camera goes. Add what has to cover the world to it. */
  get overlay(): Group { return this.screen?.parent ? this.screen : (this.screen = this.things.add(new Group())) }

  private tasks: Task[] = []
  /** Start a script. It runs until it ends, or until the scene does. */
  play(script: Script<unknown>): Task {
    const task = new Task(script)
    this.tasks.push(task)
    return task
  }
  /** Does any script still run? */
  get playing(): boolean { return this.tasks.length > 0 }
  /** Ends all scripts. The game calls this when the scene ends. */
  stopScripts(): void { for (const t of this.tasks.splice(0)) t.stop() }

  /** Tells what takes long that the scene is over: `fetch(url, { signal: this.untilExit })`. */
  get untilExit(): AbortSignal {
    let one = endings.get(this)
    if (!one) endings.set(this, (one = new AbortController()))
    return one.signal
  }

  /** Tell the others about `view`. The game calls this before anybody needs it. */
  setView(): void {
    this.camera.view = this.view
    if (this.land) this.land.view = this.view
  }

  /** Advance the simulation by one step. */
  tick(): void {
    const dt = 1 / this.stepRate
    if (this.camera.view !== this.view || this.land) this.setView()
    this.input.actions = actionsOf(this.actions)
    active.clear()
    this.remember()
    this.land?.run(this.things, this.camera)
    for (const t of [...this.tasks]) t.step(dt)
    this.tasks = this.tasks.filter((t) => !t.done)
    this.step(dt)
    this.steps++
    this.input.endStep(dt)
  }

  /** Does anything move without input? */
  get animated(): boolean {
    return !this.paused.peek() && (this.land !== null || this.tasks.length > 0 || this.step !== Scene.prototype.step || this.frame !== Scene.prototype.frame || everything(this.things).some((t) => t[MOVES]))
  }

  // Drawing happens between two steps, so it blends the last two positions.
  private remember(): void {
    const { things } = this, all = everything(things)
    for (const t of all) {
      const b = (t[BEFORE] ??= place())
      b.x = t.x; b.y = t.y; b.rotation = t.rotation; b.scale = t.scale; b.floor = t.floor; b.up = t.up
    }
    // Their own drawing, up to what the last step made of them.
    const dt = 1 / this.stepRate
    for (const t of all) t[STEP]?.(dt)
  }

  /** Between the last two steps, but not for what did not exist or was in something else at the last one. */
  private between(t: Group, blend: number, at: Place): void {
    at.x = t.x; at.y = t.y; at.rotation = t.rotation; at.scale = t.scale; at.floor = t.floor; at.up = t.up
    const before = t[BEFORE]
    if (blend >= 1 || !before || t === this.screen) return
    at.x = before.x + (at.x - before.x) * blend
    at.y = before.y + (at.y - before.y) * blend
    at.rotation = before.rotation + (at.rotation - before.rotation) * blend
    at.scale = before.scale + (at.scale - before.scale) * blend
    if (!this.view) return
    at.up = before.up + (at.up - before.up) * blend
    // Where stairs begin, both change at once. The height goes on evenly, and the floor is that of the last step.
    at.up += (before.floor - at.floor) * (1 - blend) * this.view.level
  }
  private outer = place()
  /** For the engine: writes where a thing is drawn into `at`. */
  drawnAt(thing: Group, blend: number, at: Place): void {
    const { outer } = this
    this.between(thing, blend, at)
    for (let p = thing.parent; p && p !== this.things; p = p.parent) {
      this.between(p, blend, outer)
      compose(at, outer)
    }
  }
  /** Where a thing is drawn. A little behind `placeOf`, because drawing happens between two steps. */
  placeOf(thing: At, blend = 1): Place {
    if (!(thing instanceof Group)) return own(thing)
    const at: Place = place()
    this.drawnAt(thing, blend, at)
    return at
  }

  /** Used again for each picture, because there can be thousands. */
  private rows: { thing: Group; z: number; root: Group }[] = []
  /** For the engine: what can be seen, with its height, in the order in which it is drawn. Only good until the next call. */
  ordered(): readonly { thing: Group; z: number; root: Group }[] {
    const { rows } = this
    let count = 0
    let layered = false
    const visit = (parent: Group, above: number, root: Group | null) => {
      for (const thing of parent.children) {
        if (!thing.visible) continue
        const z = above + thing.z
        if (thing[PAINT]) {
          const row = rows[count++]
          if (row) { row.thing = thing; row.z = z; row.root = root ?? thing } else rows.push({ thing, z, root: root ?? thing })
          layered ||= z !== 0
        }
        if (thing.children.length) visit(thing, z, root ?? thing)
      }
    }
    visit(this.things, 0, null)
    rows.length = count
    return layered ? rows.sort((a, b) => a.z - b.z) : rows
  }

  /** Write everything visible. `blend` is how far we are into the next step, from 0 to 1. False if text did not fit in the atlas. */
  paint(quads: Quads, blend: number, atlas: Atlas | null = null, dpr = 1): boolean {
    this.setView()
    if (this.view) return this.view.paint(this, quads, blend, atlas, dpr)
    const p = this.painting(quads, blend, atlas, dpr), at = place()
    if (this.screen) { this.screen.x = p.middle.x; this.screen.y = p.middle.y }
    for (const { thing } of this.ordered()) {
      this.drawnAt(thing, blend, at)
      thing[PAINT]!(p, at)
    }
    return this.drawLast(p.pen) && p.fits
  }
  /** For the engine: what is needed to draw one picture. */
  painting(quads: Quads, blend: number, atlas: Atlas | null, dpr: number): Painting {
    const { camera, stepRate } = this
    return {
      quads, view: camera.bounds, middle: { x: camera.viewX, y: camera.viewY }, atlas, grid: { zoom: camera.zoom * dpr, ...this.pixels(dpr) }, pen: this.penOn(quads, blend, atlas, dpr),
      ago: (1 - blend) / stepRate, now: (this.steps + blend - 1) / stepRate, fits: true,
    }
  }

  /** For the engine: is this the overlay? */
  isOverlay(thing: Group): boolean { return thing === this.screen }

  /** Where the 0, 0 of the world is on screen, in device pixels. */
  pixels(dpr: number): { middleX: number; middleY: number } {
    const { width, height, zoom, viewX, viewY } = this.camera
    return { middleX: Math.round(width * dpr) / 2 - viewX * zoom * dpr, middleY: Math.round(height * dpr) / 2 - viewY * zoom * dpr }
  }

  private handPen: Pen | null = null
  /** Something to draw with, for this frame. */
  penOn(quads: Quads, blend: number, atlas: Atlas | null, dpr: number): Pen {
    const paper: Paper = { quads, atlas, grid: { zoom: this.camera.zoom * dpr, ...this.pixels(dpr) }, placeOf: (thing) => {
      const at = this.placeOf(thing, blend)
      if (this.view) Object.assign(at, this.view.project(at.x, at.y, at.floor, at.up))
      return at
    } }
    return (this.handPen ??= new Pen(paper)).begin(paper)
  }
  /** The last thing in the world. */
  drawLast(pen: Pen): boolean {
    if (this.draw !== Scene.prototype.draw) this.draw(pen.from(null))
    return pen.fits
  }
}

/** What a scene can be made of, if it is not a class. */
export type SceneParts = Partial<Pick<Scene,
  | 'assets' | 'view' | 'land' | 'actions' | 'background' | 'filter' | 'lens' | 'stepRate' | 'speed' | 'pauseWhen'
  | 'enter' | 'exit' | 'step' | 'frame' | 'draw' | 'away' | 'back' | 'ui' | 'pointerDown' | 'pointerMove' | 'pointerUp' | 'wheel' | 'typed' | 'dropped' | 'keyDown'>>
/**
 * What `game.go` shows: a class, a scene that is made already, or a function that gives the parts of one:
 * `game.go((scene) => ({ step(dt) { … }, draw(g) { … } }))`. It gets the scene, with its `input`, `camera`, `add`, `play` and so on.
 */
export type SceneSource = (new () => Scene) | Scene | ((scene: Scene) => SceneParts)
export function sceneOf(source: SceneSource): Scene {
  if (source instanceof Scene) return source
  if (source.prototype instanceof Scene || (source as unknown) === Scene) return new (source as new () => Scene)()
  const scene = new Scene()
  return Object.assign(scene, (source as (scene: Scene) => SceneParts)(scene))
}

/** Run a scene without a browser, for tests and tools. */
export function simulate(source: (scene: Scene) => SceneParts, seconds: number): Scene
export function simulate<S extends Scene>(source: S | (new () => S), seconds: number): S
export function simulate(source: SceneSource, seconds: number): Scene
export function simulate(source: SceneSource, seconds: number): Scene {
  const scene = sceneOf(source)
  if (scene.steps === 0) scene.enter()
  for (let i = Math.round(seconds * scene.stepRate); i > 0; i--) scene.tick()
  return scene
}
