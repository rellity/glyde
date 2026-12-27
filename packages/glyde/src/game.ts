import type { Settings } from './config'
import { news, rolling } from './video'
import { works } from './core/background'
import { color } from './core/color'
import { effect, flush, pollLive, scope, signal, type Signal } from './core/signal'
import { DebugView, type DebugNumbers } from './debug'
import { Quads } from './gpu/quads'
import type { Canvas } from './gpu/canvas'
import { Picture } from './picture'
import { Shader } from './gpu/shader'
import { actionsOf, born, Input, type Pointer } from './input'
import { platform, type Clipboard, type Host, type Screen, type SystemCursor } from './platform'
import { endScene, Scene, sceneOf, type SceneSource } from './scene'
import type { Sheet } from './gpu/sheet'
import { Crash } from './crash'
import { Audio } from './sound/sound'
import type { Stage, Transition } from './transition'
import { layout } from './ui/layout'
import { animating, Box, type UINode } from './ui/node'
import { letters, Meter, sizeOfLetters } from './meter'
import { paintUI } from './ui/paint'

/** One of the system, or a frame of a sheet. x and y are the pixel in it that points. */
export type Cursor = SystemCursor | { sheet: Sheet; frame?: number; x?: number; y?: number }


/**
 * The window of the game, and its entry point: `src/main.ts` exports a class that
 * implements this as its default. In a browser it is the page, or a part of it.
 */
export interface Window {
  /** The game starts here, once the window is open. Show the first scene with `game.go`. */
  main(game: Game): void | Promise<void>
  /** Element to fill, in browsers. Defaults to the whole page. */
  parent?: HTMLElement
  /**
   * What is there while the game loads. Leave it out for the animation with the name of the engine.
   * - a color such as `'#101a6b'` goes behind that animation
   * - a scene class plays instead of it, until its scripts have ended and the first scene is loaded.
   *   Put `@web`, from glyde/web, on its `ui()` to have that in the page from the start. Without it, browsers show the
   *   usual animation until the scene is loaded.
   * - `return` alone, or `false`, for no splash
   *
   * A key or a click skips it. The build of a page runs this method by itself, before there is a game,
   * so it can use nothing from outside, except for returning a scene.
   */
  splash?(): string | boolean | void | SceneSource
  /** Called when it cannot start, for example in a browser without WebGPU. Show something else. */
  failed?(error: unknown): void
}

/** Open the window of a game. Import this from glyde/web or glyde/native. */
export async function launch(Main: new () => Window, settings: Settings = {}): Promise<Game> {
  if (typeof Main !== 'function') throw new Error('The entry file must have a class that implements Window as its default export')
  // On another thread there is no window, only work.
  if (works()) return new Promise(() => {})
  const window = new Main()
  if (typeof window.main !== 'function') throw new Error(`${Main.name || 'The window'} needs a method \`main(game)\` that shows the first scene`)
  const game = new Game(window, settings)
  try {
    await game.start()
  } catch (error) {
    // Whatever says what went wrong must not be behind it.
    game.host.splash?.leave()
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
/** For scenes that never pause: seconds they may be behind the clock. */
const MAX_BEHIND = 60
/** And how long catching up may take in one frame, in milliseconds. */
const CATCH_UP = { visible: 10, hidden: 40 }

/** Owns the screen, the loop and the current scene. */
export class Game {
  scene!: Scene
  readonly input = new Input()
  readonly audio: Audio
  /** Does it fill the screen? Set it to change that. Players can too, for example with F11 on Windows. */
  readonly fullscreen = signal(false)
  /** Frames per second, the slowest one, and how long the game counts for each. While it is on, everything is drawn all the time. */
  readonly showFps: Signal<boolean>
  private meter: Meter | null = null
  readonly host: Host
  /** Frames drawn. Stays still while nothing changes. */
  frames = 0
  private world = new Quads()
  private ui = new Quads()
  private notes = new Quads()
  private curtains = new Quads()
  private measured = new Quads()
  /** Collision outlines and frame times. F2 shows and hides them while you develop. */
  debug: DebugView | null = null
  /** The panel of `glyde web`, while it is open. */
  tools: { world(quads: Quads, scene: Scene, blend: number): void; note(gap: number, numbers: DebugNumbers): void } | null = null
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

  constructor(readonly window: Window, readonly settings: Settings = {}) {
    this.showFps = signal(settings.fps ?? false)
    this.host = platform().host(window, {
      frame: (now) => {
        this.requested = false
        if (this.stopped) return
        try { this.frame(now) } catch (error) { this.crash(error) }
      },
      key: (code, down) => {
        // Holding a key down repeats it.
        // What is open over the game has the keys to itself.
        if (down && this.root.layers.length) return
        const fresh = down && !this.input.down(code) && !this.closing
        if (down) this.pad = false
        if (down && !this.closing) this.input.press(code)
        else this.input.release(code)
        if (fresh && code === 'F2' && process.env.NODE_ENV === 'development') this.debug = this.debug ? null : new DebugView()
        if (fresh) { this.scene.keyDown(code); this.skip() }
        this.wake()
      },
      blur: () => this.input.clear(),
      pads: (numbers) => { this.input.connected(numbers); this.wake() },
      pad: (code, value, player = 0) => {
        if (this.root.layers.length) value = 0
        const fresh = value >= 0.5 && !this.input.player(player).down(code) && !this.closing
        if (value >= 0.5) this.pad = true
        this.input.pad(code, this.closing ? 0 : value, player)
        if (fresh) { this.scene.keyDown(code, player); this.skip() }
        this.wake()
      },
      watched: (visible, focused) => { this.visible = visible; this.focused = focused; this.watch() },
      pointer: (kind, id, screenX, screenY, button, locked) => {
        const { scene } = this
        const last = this.pointers.get(id)
        const p = this.point(id, screenX, screenY, button, locked?.dx ?? (last ? screenX - last.x : 0), locked?.dy ?? (last ? screenY - last.y : 0))
        // Every finger gets a new number, so forget it. The mouse has always the same.
        if (kind === 'up' && id > 1) this.pointers.delete(id)
        else if (last) { last.x = screenX; last.y = screenY }
        else this.pointers.set(id, { x: screenX, y: screenY })
        if (this.closing && kind !== 'up') return
        if (kind === 'down') { this.pad = false; scene.pointerDown(p); this.skip() }
        else if (kind === 'move') scene.pointerMove(p)
        else scene.pointerUp(p)
        this.wake()
      },
      wheel: (x, y, dx, dy) => {
        const { scene } = this
        if (scene.wheel === Scene.prototype.wheel) return false
        if (!this.closing) { scene.wheel(this.point(1, x, y, -1, 0, 0), dy || dx); this.wake() }
        return true
      },
      typed: (text) => { if (!this.closing && !this.root.layers.length) { this.scene.typed(text); this.wake() } },
      takesFiles: () => this.scene.dropped !== Scene.prototype.dropped,
      dropped: (files, x, y) => { this.scene.dropped(files, this.point(1, x, y, -1, 0, 0)); this.wake() },
      locked: (on) => { this.pointerLocked.value = on },
      felt: (x, y, shake) => { Object.assign(this.input.tilt, { x, y }); this.input.shake = shake },
      resized: () => { this.resize(); this.wake() },
      fullscreen: (on) => { this.fullscreen.value = on },
      repaint: () => { this.paintDirty = true; this.wake() },
    }, settings)
    this.audio = new Audio(this.host.sound)
    this.input.shaker = (strength, seconds, player) => { if (this.pad || player !== null) this.host.rumble?.(strength, seconds, player) }
    effect(() => this.host.setFullscreen?.(this.fullscreen.value))
    effect(() => { this.meter = this.showFps.value ? new Meter() : null; this.wake() })
    effect(() => { if (news.value) this.wake() })
  }
  private pointers = new Map<number, { x: number; y: number }>()
  private point(id: number, screenX: number, screenY: number, button: number, dx: number, dy: number): Pointer {
    const { camera } = this.scene, to = camera.toWorld(screenX, screenY)
    if (!dx && !dy) return { id, ...to, screenX, screenY, button, dx: 0, dy: 0 }
    const from = camera.toWorld(screenX - dx, screenY - dy)
    return { id, ...to, screenX, screenY, button, dx: to.x - from.x, dy: to.y - from.y }
  }

  private shape: Cursor = 'default'
  /**
   * How the mouse looks over the world: `'none'`, `'crosshair'` and so on, or a picture of yours, up to 128 pixels wide.
   * Buttons keep their own. Every scene starts with the usual one, so set it in `enter`.
   */
  get cursor(): Cursor { return this.shape }
  set cursor(to: Cursor) {
    if (to === this.shape) return
    if (typeof to !== 'string') {
      const { sheet, frame = 0, x = 0, y = 0 } = to, [left, top, right, bottom] = sheet.rect(frame), width = right - left, height = bottom - top
      if (!sheet.pixels) throw new Error('The picture for the cursor is not loaded. Put it into the `assets` of the scene')
      if (width > 128 || height > 128) throw new Error(`A cursor can be 128 pixels wide and high. This one has ${width} × ${height}`)
      const pixels = new Uint8ClampedArray(width * height * 4)
      for (let r = 0; r < height; r++) pixels.set(sheet.pixels.subarray(((top + r) * sheet.width + left) * 4, ((top + r) * sheet.width + left + width) * 4), r * width * 4)
      this.host.setCursor?.({ width, height, pixels, x, y })
    } else this.host.setCursor?.(to)
    this.shape = to
  }

  /** Does the mouse belong to the game now? Players can take it back, in browsers with Escape. Then this turns false. */
  readonly pointerLocked = signal(false)
  /**
   * Hide the mouse and keep it from leaving, for endless movement: `pointerMove` then gets it as `dx` and `dy`.
   * Browsers want a click just before. Gives false where it is not possible, such as on phones.
   */
  async lockPointer(): Promise<boolean> { return (await this.host.lock?.(true)) ?? false }
  unlockPointer(): void { void this.host.lock?.(false) }

  /**
   * Feel how a phone is held, for `input.tilt` and `input.shake`. False where there is no sensor. iPhones ask the
   * player, and want a touch just before, so call this in a button.
   */
  async feelMotion(): Promise<boolean> { return (await this.host.feel?.(true)) ?? false }
  stopMotion(): void { void this.host.feel?.(false); Object.assign(this.input.tilt, { x: 0, y: 0 }); this.input.shake = 0 }

  /** Text for other programs, and from them. */
  get clipboard(): Clipboard { return platform().clipboard }

  /**
   * What a hole for the camera takes from each edge of the screen. The interface stays out of there by itself, so this is
   * for what you draw at the edge in `draw`. All 0 on computers and in browsers.
   */
  get safe(): { top: number; right: number; bottom: number; left: number } { const [top, right, bottom, left] = this.host.safe ?? [0, 0, 0, 0]; return { top, right, bottom, left } }

  /** The monitors. Browsers know only the one they are on. */
  get screens(): Screen[] { return this.host.screens?.() ?? [{ x: 0, y: 0, width: this.host.width * this.host.dpr, height: this.host.height * this.host.dpr, current: true }] }
  /** Move the window to another monitor. Browsers do not. */
  toScreen(index: number): void { this.host.toScreen?.(index) }

  /** Was a gamepad the last thing that the player used? */
  private pad = false
  get renderer() { return this.host.renderer }

  async start(): Promise<this> {
    await this.host.open(this.settings.title)
    this.renderer.onRestore = () => { this.layoutDirty = this.paintDirty = true; this.wake() }
    const splash = this.window.splash?.()
    const introduced = splash && typeof splash !== 'string' && splash !== true && !this.host.again ? this.introduce(splash) : null
    // The game loads while the splash plays, not after it.
    const begun = this.begin()
    begun.catch(() => {})
    await introduced
    try {
      await begun
    } catch (error) {
      // There is something on screen already, so that can say it.
      if (!this.intro || this.window.failed) throw error
      this.crash(error)
    }
    if (!this.listening) this.host.listen()
    return this
  }
  private listening = false

  /** A splash of the game's own: the scene, and what to call when it was seen. */
  private intro: { scene: Scene; seen: Promise<void>; end(): void } | null = null

  /** What the scenes were made from, for the tools. */
  readonly sources = new WeakMap<Scene, SceneSource>()
  /** A scene of this game that is not shown, for one scene that runs another. `end` it when it is no longer needed. */
  make(next: SceneSource): Scene {
    born.input = this.input
    born.audio = this.audio
    try {
      const scene = sceneOf(next)
      this.sources.set(scene, next)
      return scene
    } finally { born.input = born.audio = null }
  }

  private async introduce(next: SceneSource): Promise<void> {
    const scene = this.make(next)
    let end!: () => void
    const seen = new Promise<void>((resolve) => { end = resolve })
    this.intro = { scene, seen, end }
    await Promise.all(scene.assets.map((s) => s.load()))
    // A page shows the usual splash while this one loads, unless it has the interface of this scene.
    await this.host.splash?.played()
    if (this.stopped) return
    this.show(scene)
    void this.host.splash?.skipped?.then(end)
    this.listening = true
    this.host.listen()
  }
  private skip(): void { if (this.intro && this.scene === this.intro.scene) this.intro.end() }

  private async begin(): Promise<void> {
    const shown = new Promise<void>((resolve) => { this.onScene = resolve })
    const main = (async () => {
      await this.window.main(this)
      await this.going
      if ((!this.scene || this.scene === this.intro?.scene) && !this.stopped) throw new Error('`main` has to show a scene, with `game.go(…)`')
    })()
    // `main` may go on for longer, for example to show one scene after another.
    await Promise.race([shown, main])
    // Without this, a mistake in the rest of it would go unnoticed.
    void main.then(() => {})
  }
  private onScene = () => {}
  private going: Promise<void> | null = null

  /**
   * Switch to another scene: `go(Level)`, `go(new Level(3))`, or `go((scene) => ({ step(dt) { … } }))`. The current one keeps running until the new one's assets are loaded.
   * With a transition such as `fade()`, the picture closes in the meantime, and then opens on the new scene.
   */
  go(next: SceneSource, how?: Transition): Promise<void> { return (this.going = this.open(next, how ?? null)) }

  /** What covers the picture, how much of it, and what waits for that. */
  private curtain: { how: Transition; covered: number; opening: boolean; closed: (() => void) | null } | null = null
  /** The player has seen the last of this scene, so it does not hear from them any more. */
  private get closing(): boolean { return this.curtain !== null && !this.curtain.opening }

  private close(how: Transition): Promise<void> | null {
    const { curtain } = this
    curtain?.closed?.()
    // Nobody has to wait for a picture that is not there.
    const covered = curtain?.covered ?? (this.scene ? 0 : 1)
    const next = (this.curtain = { how, covered, opening: false, closed: null as (() => void) | null })
    this.input.clear()
    this.wake()
    return covered < 1 ? new Promise((resolve) => { next.closed = resolve }) : null
  }

  private async open(next: SceneSource, how: Transition | null): Promise<void> {
    const scene = this.make(next)
    const turn = ++this.turn
    const first = !this.scene || this.scene === this.intro?.scene
    const closed = how && !first && this.close(how)
    try {
      if (scene.assets.length) await Promise.all(scene.assets.map((s) => s.load()))
    } catch (error) {
      // There is no new scene, so the old one has to be seen again.
      if (turn === this.turn && this.curtain) { this.curtain.closed?.(); this.curtain.opening = true; this.wake() }
      throw error
    }
    await closed
    // The game begins when it can be seen.
    if (this.intro) await this.intro.seen
    else if (!this.scene) await this.host.splash?.played()
    const alone = !this.scene
    // Another switch was asked for in the meantime.
    if (turn !== this.turn || this.stopped) return
    this.curtain = how && { how, covered: 1, opening: true, closed: null }
    try { this.show(scene) } catch (error) {
      // The first one tells `launch`. After that there is something on screen that can say it.
      if (alone) throw error
      this.crash(error)
    }
  }

  private show(scene: Scene): void {
    this.leave()
    if (this.broken) { const { broken } = this; this.broken = scene instanceof Crash ? broken : null; if (!this.broken) this.end(broken) }
    this.scene = scene
    scene.game = this
    this.cursor = 'default'
    scene.input = this.input
    scene.audio = this.audio
    this.audio.ear = scene.camera
    this.input.clear()
    this.input.actions = actionsOf(scene.actions)
    scene.setView()
    this.resize()
    this.behind = 0
    this.last = 0
    this.missed = 0
    scene.enter()
    this.host.hold?.(this.held)
    this.build(scene)
    if (scene !== this.intro?.scene) this.onScene()
  }

  /** Makes the interface of the scene. While developing also again, after an edit. */
  build(scene: Scene): void {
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
  }

  /** A mistake in a step or while drawing. The world may be half changed, so the scene cannot go on. */
  private crash(error: unknown): void {
    if (this.host.report) this.host.report(error)
    else console.error(error)
    // Not even that screen works. Better to stand still than to try for ever.
    if (this.scene instanceof Crash) return
    if (process.env.NODE_ENV === 'development' && this.keeps && this.scene?.steps) {
      // It may go on after the next edit.
      this.broken = this.scene
      this.audio.endScene()
      this.disposeUI()
      this.root.onChange = null
    } else try { this.leave() } catch (e) { console.error(e) }
    this.scene = undefined as never
    this.curtain?.closed?.()
    this.curtain = null
    animating.clear()
    this.show(new Crash(error, () => { void this.begin().catch((e) => this.crash(e)) }, process.env.NODE_ENV === 'development'))
  }

  /** While developing: a scene that made a mistake is kept, and mended with new code. */
  keeps = false
  broken: Scene | null = null
  /** How fast time goes, for the tools: 0 stands still. */
  rate = 1
  mend(): void {
    const scene = this.broken
    if (!scene) return
    this.broken = null
    this.leave()
    this.scene = scene
    scene.game = this
    this.audio.ear = scene.camera
    this.resize()
    this.behind = this.last = 0
    this.build(scene)
  }

  stop(): void {
    this.leave()
    this.stopped = true
    this.host.close()
  }

  /** Can the game end itself? In a browser that is up to the player. */
  get canQuit(): boolean { return this.host.quit !== undefined }
  quit(): void { this.host.quit?.() }
  /** Can it fill the screen? Not on iPhones, for example. Then leave it out of the options. */
  get canFullscreen(): boolean { return this.host.canFullscreen ?? false }

  /** What is on screen now, or what is on a Canvas. `(await game.picture()).save('level 3')` gives the player a file. */
  async picture(canvas: Canvas | null = null): Promise<Picture> { return new Picture(await this.renderer.read(canvas)) }

  /** Draw again soon. Needed only after changing the world while nothing is moving. */
  wake(): void {
    if (this.requested || this.stopped) return
    this.requested = true
    this.host.requestFrame()
  }

  private visible = true
  private focused = true
  /** When the player left, by the clock on the wall. That one goes on while the computer sleeps. */
  private left: { wall: number; at: number } | null = null
  /** Seconds that a scene that never pauses could not make up for. */
  private missed = 0

  /** Does the scene stand still because the player is away? */
  private get held(): boolean {
    const when = this.scene?.pauseWhen ?? 'hidden'
    return when !== 'never' && (!this.visible || (when === 'unfocused' && !this.focused))
  }

  /** The player left or returned, or a scene began that sees it differently. */
  private watch(): void {
    const { scene, held } = this
    this.host.hold?.(held)
    const away = held || !this.visible
    if (scene && away && !this.left) {
      this.left = { wall: Date.now(), at: performance.now() }
      this.missed = 0
      // Nobody has left a game that they have not seen yet.
      if (this.frames) scene.away()
    } else if (scene && !away && this.left) {
      const { wall, at } = this.left
      this.left = null
      const now = performance.now()
      const gone = Math.max(0, (Date.now() - wall) / 1000)
      if (scene.pauseWhen !== 'never') {
        this.missed = gone
        this.last = 0
      } else if (scene.animated) {
        this.pass(now, scene)
        // The clock of the page may have stood still while the computer slept.
        const asleep = gone - (now - at) / 1000
        if (asleep > 1) this.missed += asleep
      } else this.missed = gone
      if (this.frames) scene.back(this.missed)
    }
    this.wake()
  }

  /** Counts the time since the last call. Returns it for things that only have to look right. */
  private pass(now: number, scene: Scene): number {
    const real = this.last ? Math.max(0, now - this.last) / 1000 : 0
    this.last = Math.max(this.last, now)
    const never = scene.pauseWhen === 'never'
    // Usually a long gap is left out, because nobody wants to have missed it.
    const dt = Math.min(real, 0.25)
    this.behind += (never ? real : dt) * scene.speed * this.rate
    const over = this.behind - MAX_BEHIND
    if (never && over > 0) {
      this.behind = MAX_BEHIND
      this.missed += over / scene.speed
    }
    return dt * this.rate
  }

  private leave(): void {
    if (!this.scene) return
    this.end(this.scene)
    for (const video of rolling) video.pause()
    this.audio.endScene()
    this.disposeUI()
    this.root.onChange = null
    animating.clear()
  }
  /** End a scene that `make` made: its scripts, and what waits for `untilExit`. */
  end(scene: Scene): void {
    scene.exit()
    scene.stopScripts()
    endScene(scene)
    scene.game = null as never
  }

  private frame(now: number): void {
    const { scene, renderer } = this
    if (!scene) return
    const { dpr, pixelWidth, pixelHeight } = this.host
    this.started ||= now
    const moving = scene.animated && !this.held
    const before = this.behind
    const dt = this.pass(now, scene)
    if (!moving) this.behind = before

    const step = 1 / scene.stepRate
    const drawing = performance.now()
    let stepping = 0
    if (moving) {
      const never = scene.pauseWhen === 'never'
      const until = drawing + (this.visible ? CATCH_UP.visible : CATCH_UP.hidden)
      let n = 0
      while (this.behind >= step && this.scene === scene && !scene.paused.peek()) {
        scene.tick()
        this.behind -= step
        if (++n < MAX_STEPS) continue
        if (!never) { this.behind %= step; break }
        // The rest follows in the next frame.
        if (performance.now() >= until) break
      }
      stepping = performance.now() - drawing
      if (this.scene === scene && this.visible) {
        const blend = Math.min(1, this.behind / step)
        scene.frame(dt)
        scene.camera.update(dt, (thing) => scene.placeOf(thing, blend))
      }
    }
    if (scene === this.intro?.scene && !scene.playing) this.intro.end()
    // A step may have switched scenes.
    if (this.scene !== scene) return this.wake()

    if (!this.held) for (const video of rolling) video.advance(dt)
    pollLive()
    if (!this.visible) {
      // The game goes on, but there is nobody to draw it for.
      flush()
      return this.rest(moving)
    }
    for (const n of [...animating]) if (!n.animate(dt)) animating.delete(n)
    flush()
    if (this.layoutDirty) {
      const before = this.root.layers.length
      layout(this.root, scene.camera.width, scene.camera.height, this.host.safe)
      // Nobody keeps walking behind a dialog.
      if (!before && this.root.layers.length) this.input.clear()
      this.host.sync(this.root)
      this.layoutDirty = false
      this.paintDirty = true
    }
    if (this.paintDirty) {
      this.paintUI()
      this.paintDirty = false
    }
    const blend = scene.animated ? Math.min(1, this.behind / step) : 1
    this.world.clear()
    if (renderer.atlas.full || !scene.paint(this.world, blend, renderer.atlas, dpr)) {
      // The atlas is full of old words: start it over. The UI needs its words again too.
      renderer.atlas.reset()
      this.paintUI()
      this.world.clear()
      scene.paint(this.world, blend, renderer.atlas, dpr)
    }
    const { debug, tools } = this
    debug?.world(this.world, scene, blend)
    tools?.world(this.world, scene, blend)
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
    const { meter } = this
    if (meter) {
      meter.frame(now)
      const { width, height, safe } = this.host, size = sizeOfLetters(meter.lines)
      this.measured.clear()
      letters(this.measured, meter.lines, (width - size.width) / 2, height - (safe?.[2] ?? 0) - size.height - 8, renderer.atlas, dpr)
      lists.push({ quads: this.measured, view: { ...flat, scale: dpr } })
    }
    this.audio.follow()
    const moved = this.draw(dt, scene, blend)
    if (moved) lists.push({ quads: this.curtains, view: flat })
    const cover = this.host.cover?.()
    if (cover) lists.push({ quads: cover, view: flat })
    renderer.draw(lists, color(scene.background), (now - this.started) / 1000, scene.filter, scene.lens?.on ? scene.lens : null, dpr)
    meter?.worked(performance.now() - drawing - (renderer.waited ?? 0))
    if (!this.frames++) this.host.splash?.leave()
    if (debug || tools) {
      const numbers = { step: stepping, draw: performance.now() - drawing - stepping, quads: this.world.count + this.ui.count, calls: this.world.batches.length + this.ui.batches.length }
      debug?.note(dt * 1000, numbers)
      tools?.note(dt * 1000, numbers)
    }
    this.rest(moving || meter !== null || rolling.size > 0 || animating.size > 0 || this.usesShader || scene.filter !== null || moved || Boolean(cover) || this.frames === 1)
  }

  /** Moves the curtain and draws it. False if there is none. */
  private draw(dt: number, scene: Scene, blend: number): boolean {
    const { curtain } = this
    if (!curtain) return false
    const by = dt / Math.max(1e-3, curtain.how.seconds / 2)
    // The first picture of a new scene can take long. It should not miss the opening.
    curtain.covered = curtain.opening ? curtain.covered - Math.min(by, 0.1) : curtain.covered + by
    if (curtain.covered <= 0 && curtain.opening) { this.curtain = null; return false }
    curtain.covered = Math.min(1, curtain.covered)
    const { dpr, pixelWidth: width, pixelHeight: height } = this.host
    const { camera } = scene
    const stage: Stage = { width, height, dpr, toScreen: (at) => {
      const { x, y, floor, up } = scene.placeOf(at, blend)
      const on = camera.toScreen(x, y, floor, up)
      // From the middle, because the size of the canvas is rounded.
      return { x: width / 2 + (on.x - camera.width / 2) * dpr, y: height / 2 + (on.y - camera.height / 2) * dpr }
    } }
    this.curtains.clear()
    curtain.how.draw(this.curtains, curtain.covered, curtain.opening, stage)
    if (curtain.covered >= 1 && curtain.closed) { curtain.closed(); curtain.closed = null }
    return true
  }

  /** Until the next frame, or until something happens. */
  private rest(goOn: boolean): void {
    if (goOn) this.wake()
    // The clock starts over then, instead of catching up.
    else this.last = 0
    // A pause of the game's own is not something to catch up with.
    if (!this.scene.animated) this.behind %= 1 / this.scene.stepRate
  }

  private paintUI(): void {
    const { atlas } = this.renderer
    const { dpr, inputs } = this.host
    for (;;) {
      this.ui.clear()
      if (paintUI(this.root, this.ui, atlas, dpr, inputs, this.host.safe)) break
      // First drop words that are no longer used, then ask for more room.
      const fresh = new Quads()
      atlas.reset()
      if (paintUI(this.root, fresh, atlas, dpr, inputs, this.host.safe)) { this.ui = fresh; break }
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
