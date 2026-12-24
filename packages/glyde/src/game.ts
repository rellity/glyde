import { color } from './core/color'
import { effect, flush, pollLive, scope } from './core/signal'
import { DebugView } from './debug'
import { Quads } from './gpu/quads'
import { Shader } from './gpu/shader'
import { actionsOf, Input } from './input'
import { platform, type Host } from './platform'
import type { Scene } from './scene'
import { Crash } from './crash'
import { Audio } from './sound/sound'
import { layout } from './ui/layout'
import { animating, Box, type UINode } from './ui/node'
import { paintUI } from './ui/paint'

export type SceneClass = new () => Scene

/**
 * The window of the game, and its entry point: `src/main.ts` exports a class that
 * implements this as its default. In a browser it is the page, or a part of it.
 */
export interface Window {
  /** The game starts here, once the window is open. Show the first scene with `game.go`. */
  main(game: Game): void | Promise<void>
  title?: string
  /** Size of the window in native builds. */
  width?: number
  height?: number
  /** Element to fill, in browsers. Defaults to the whole page. */
  parent?: HTMLElement
  /** Called when it cannot start, for example in a browser without WebGPU. Show something else. */
  failed?(error: unknown): void
  /** For search engines. */
  description?: string
}

/** Open the window of a game. Import this from glyde/web or glyde/native. */
export async function launch(Main: new () => Window): Promise<Game> {
  if (typeof Main !== 'function') throw new Error('The entry file must have a class that implements Window as its default export')
  const window = new Main()
  if (typeof window.main !== 'function') throw new Error(`${Main.name || 'The window'} needs a method \`main(game)\` that shows the first scene`)
  const game = new Game(window)
  try {
    await game.start()
  } catch (error) {
    if (window.failed) {
      game.stop()
      window.failed(error)
    }
    throw error
  }
  return game
}

/** Steps per frame at most. A slow device then runs in slow motion instead of falling further behind. */
const MAX_STEPS = 12

/** Owns the screen, the loop and the current scene. */
export class Game {
  scene!: Scene
  readonly input = new Input()
  readonly audio: Audio
  readonly host: Host
  /** Frames drawn. Stays still while nothing changes. */
  frames = 0
  private world = new Quads()
  private ui = new Quads()
  private notes = new Quads()
  /** Collision outlines and frame times. F2 shows and hides them while you develop. */
  debug: DebugView | null = null
  private root: UINode = new Box(null, null)
  private disposeUI = () => {}
  private layoutDirty = true
  private paintDirty = true
  private usesShader = false
  private last = 0
  private behind = 0
  private started = 0
  private requested = false
  private stopped = false
  private turn = 0

  constructor(readonly window: Window) {
    this.host = platform().host(window, {
      frame: (now) => {
        this.requested = false
        if (this.stopped) return
        try { this.frame(now) } catch (error) { this.crash(error) }
      },
      key: (code, down) => {
        // Holding a key down repeats it.
        const fresh = down && !this.input.down(code)
        if (down) this.input.press(code)
        else this.input.release(code)
        if (fresh && code === 'F2' && process.env.NODE_ENV === 'development') this.debug = this.debug ? null : new DebugView()
        if (fresh) this.scene.keyDown(code)
        this.wake()
      },
      blur: () => this.input.clear(),
      pad: (code, value) => {
        const fresh = value >= 0.5 && !this.input.down(code)
        if (value > 0) this.input.press(code, value)
        else this.input.release(code)
        if (fresh) this.scene.keyDown(code)
        this.wake()
      },
      away: () => { this.scene?.away(); this.wake() },
      pointer: (kind, id, screenX, screenY, button) => {
        const { scene } = this
        const p = { id, ...scene.camera.toWorld(screenX, screenY), screenX, screenY, button }
        if (kind === 'down') scene.pointerDown(p)
        else if (kind === 'move') scene.pointerMove(p)
        else scene.pointerUp(p)
        this.wake()
      },
      resized: () => { this.resize(); this.wake() },
      repaint: () => { this.paintDirty = true; this.wake() },
    })
    this.audio = new Audio(this.host.sound)
  }
  get renderer() { return this.host.renderer }

  async start(): Promise<this> {
    await this.host.open(this.window.title)
    this.renderer.onRestore = () => { this.layoutDirty = this.paintDirty = true; this.wake() }
    await this.begin()
    this.host.listen()
    return this
  }

  private async begin(): Promise<void> {
    const shown = new Promise<void>((resolve) => { this.onScene = resolve })
    const main = (async () => {
      await this.window.main(this)
      await this.going
      if (!this.scene && !this.stopped) throw new Error('`main` has to show a scene, with `game.go(…)`')
    })()
    // `main` may go on for longer, for example to show one scene after another.
    await Promise.race([shown, main])
    // Without this, a mistake in the rest of it would go unnoticed.
    void main.then(() => {})
  }
  private onScene = () => {}
  private going: Promise<void> | null = null

  /** Switch to another scene. The current one keeps running until the new one's assets are loaded. */
  go(next: SceneClass): Promise<void> { return (this.going = this.open(next)) }

  private async open(next: SceneClass): Promise<void> {
    const scene = new next()
    const turn = ++this.turn
    if (scene.assets.length) {
      await Promise.all(scene.assets.map((s) => s.load()))
      // Another switch was asked for in the meantime.
      if (turn !== this.turn) return
    }
    if (this.stopped) return
    const first = !this.scene
    try { this.show(scene) } catch (error) {
      // The first one tells `launch`. After that there is something on screen that can say it.
      if (first) throw error
      this.crash(error)
    }
  }

  private show(scene: Scene): void {
    this.leave()
    this.scene = scene
    scene.game = this
    scene.input = this.input
    scene.audio = this.audio
    this.input.clear()
    this.input.actions = actionsOf(scene.actions)
    this.resize()
    this.behind = 0
    this.last = 0
    scene.enter()
    const ui = scope(() => {
      effect(() => { scene.paused.value; this.wake() })
      return new Box({ direction: 'stack' }, scene.ui())
    })
    this.disposeUI = ui.dispose
    this.root = ui.value
    this.root.onChange = (moved) => {
      this.paintDirty = true
      if (moved) this.layoutDirty = true
      this.wake()
    }
    this.layoutDirty = this.paintDirty = true
    this.wake()
    this.onScene()
  }

  /** A mistake in a step or while drawing. The world may be half changed, so the scene cannot go on. */
  private crash(error: unknown): void {
    if (this.host.report) this.host.report(error)
    else console.error(error)
    // Not even that screen works. Better to stand still than to try for ever.
    if (this.scene instanceof Crash) return
    try { this.leave() } catch (e) { console.error(e) }
    this.scene = undefined as never
    animating.clear()
    this.show(new Crash(error, () => { void this.begin().catch((e) => this.crash(e)) }, process.env.NODE_ENV === 'development'))
  }

  stop(): void {
    this.leave()
    this.stopped = true
    this.host.close()
  }

  /** Can the game end itself? In a browser that is up to the player. */
  get canQuit(): boolean { return this.host.quit !== undefined }
  quit(): void { this.host.quit?.() }

  /** Draw again soon. Needed only after changing the world while nothing is moving. */
  wake(): void {
    if (this.requested || this.stopped) return
    this.requested = true
    this.host.requestFrame()
  }

  private leave(): void {
    if (!this.scene) return
    this.scene.exit()
    this.scene.stopScripts()
    this.audio.endScene()
    this.scene.game = null
    this.disposeUI()
    this.root.onChange = null
    animating.clear()
  }

  private frame(now: number): void {
    const { scene, renderer } = this
    if (!scene) return
    const { dpr, pixelWidth, pixelHeight } = this.host
    this.started ||= now
    // After a pause the clock starts over, instead of catching up.
    const dt = this.last ? Math.min((now - this.last) / 1000, 0.25) : 0
    this.last = now

    const step = 1 / scene.stepRate
    const drawing = performance.now()
    let stepping = 0
    if (scene.animated) {
      this.behind += dt * scene.speed
      const before = performance.now()
      let n = 0
      while (this.behind >= step && this.scene === scene && !scene.paused.peek()) {
        scene.tick()
        this.behind -= step
        if (++n >= MAX_STEPS) { this.behind %= step; break }
      }
      stepping = performance.now() - before
      if (this.scene === scene) {
        const blend = this.behind / step
        scene.frame(dt)
        scene.camera.update(dt, (entity) => scene.placeOf(entity, blend))
      }
    }
    // A step may have switched scenes.
    if (this.scene !== scene) return this.wake()

    pollLive()
    for (const n of [...animating]) if (!n.animate(dt)) animating.delete(n)
    flush()
    if (this.layoutDirty) {
      layout(this.root, scene.camera.width, scene.camera.height)
      this.host.sync(this.root)
      this.layoutDirty = false
      this.paintDirty = true
    }
    if (this.paintDirty) {
      this.paintUI()
      this.paintDirty = false
    }
    const blend = scene.animated ? this.behind / step : 1
    this.world.clear()
    if (!scene.paint(this.world, blend, renderer.atlas, dpr)) {
      // The atlas is full of old words: start it over. The UI needs its words again too.
      renderer.atlas.reset()
      this.paintUI()
      this.world.clear()
      scene.paint(this.world, blend, renderer.atlas, dpr)
    }
    const { debug } = this
    if (debug) debug.world(this.world, scene, blend)
    const { camera } = scene
    const zoom = camera.zoom * dpr
    const view = { scale: zoom, x: pixelWidth / 2 - camera.viewX * zoom, y: pixelHeight / 2 - camera.viewY * zoom }
    const flat = { scale: 1, x: 0, y: 0 }
    const lists = [{ quads: this.world, view }, { quads: this.ui, view: flat }]
    if (debug) {
      this.notes.clear()
      debug.text(this.notes, scene, renderer.atlas, dpr)
      lists.push({ quads: this.notes, view: { ...flat, scale: dpr } })
    }
    renderer.draw(lists, color(scene.background), (now - this.started) / 1000, scene.filter)
    this.frames++
    debug?.note(dt * 1000, {
      step: stepping, draw: performance.now() - drawing - stepping,
      quads: this.world.count + this.ui.count, calls: this.world.batches.length + this.ui.batches.length,
    })
    if (scene.animated || animating.size || this.usesShader || scene.filter) this.wake()
    else this.last = 0
  }

  private paintUI(): void {
    const { atlas } = this.renderer
    const { dpr, inputs } = this.host
    for (;;) {
      this.ui.clear()
      if (paintUI(this.root, this.ui, atlas, dpr, inputs)) break
      // First drop words that are no longer used, then ask for more room.
      const fresh = new Quads()
      atlas.reset()
      if (paintUI(this.root, fresh, atlas, dpr, inputs)) { this.ui = fresh; break }
      if (atlas.size * 2 > this.renderer.maxSize) throw new Error('The text on screen does not fit in GPU memory')
      atlas.reset(atlas.size * 2)
    }
    this.usesShader = this.ui.batches.some((b) => b.shader instanceof Shader)
  }

  private resize(): void {
    this.host.resize()
    this.scene.camera.width = this.host.width
    this.scene.camera.height = this.host.height
    this.layoutDirty = true
  }
}
