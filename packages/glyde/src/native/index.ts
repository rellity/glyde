// Runs a game in a window of its own. Everything of the system comes through SDL, except for films, which Windows reads.
// Nothing from the web version is used.

import type { Settings } from '../config'
import { launch as start, type Game, type Window } from '../game'
import { shader } from '../gpu/shader'
import { setPlatform, type CursorPixels, type Host, type HostEvents, type Screen, type SystemCursor } from '../platform'
import { readVorbis } from '../sound/vorbis'
import { readWav } from '../sound/wav'
import type { UINode } from '../ui/node'
import type { Edges } from '../ui/style'
import type { Quads } from '../gpu/quads'
import { groundOf } from '../splash'
import { DrawnSplash } from './splash'
import { Controls } from '../ui/controls'
import { Gpu } from './gpu'
import { Pads, type DroppedFile } from '../input'
import { Gamepads } from './gamepads'
import { windowsFilm } from './film'
import { nativeFiles } from './files'
import { alwaysFull, films, HOME, load, picture, pictureFile, quit, readsAll, readText, savePicture, sizeOf, threads, writeText } from './os'
import { recordSound, Speaker } from './speaker'
import { system } from './system'
import { addFont, fontMeasurer } from './text'
import { clipboard, NativeWindow, readClipboard } from './window'

const plain = shader((p) => p.color)

/** Open the window of a game. */
export async function launch(...of: Parameters<typeof start>): Promise<Game> {
  try { return await start(...of) } catch (error) {
    // Players have no terminal. Without this they would see a black window, or none.
    console.error(error)
    system().complain('The game could not start', error instanceof Error ? error.message : String(error))
    return quit() as never
  }
}

const LINES = 3 * 24

class NativeHost implements Host {
  readonly sound = new Speaker()
  readonly renderer: Gpu
  readonly inputs
  width = 0
  height = 0
  dpr = 1
  safe: Edges = [0, 0, 0, 0]
  pixelWidth = 1
  pixelHeight = 1
  private window: NativeWindow
  private controls: Controls
  private wanted = false
  private listening = false
  private closed = false
  readonly splash: DrawnSplash | null
  private quitting = false
  private held = false
  private visible = true
  private focused = true
  private gamepads = new Gamepads()
  private pads: Pads

  constructor(window: Window, private events: HostEvents, settings: Settings) {
    const controls = (this.controls = new Controls(() => events.repaint()))
    this.inputs = controls.focus
    this.pads = new Pads((code, value, player) => events.pad(code, value, player), (key) => controls.navigate(key), (numbers) => events.pads(numbers))
    const ground = groundOf(window.splash ? window.splash() : true)
    this.splash = ground && new DrawnSplash(ground)
    const ready = () => this.listening
    this.window = new NativeWindow(settings.title ?? 'glyde', settings.width ?? 1280, settings.height ?? 720, {
      key: (code, down, shift, control) => {
        if (!ready()) { if (down) this.splash?.skip(); return }
        // The game first, as in browsers: what a button does must not change what the same key means to the game.
        // Letting go always counts, or a key could stay down.
        if (!down || !controls.typing) events.key(code, down)
        if (down && control && controls.typing) { if (code === 'KeyV') controls.type(readClipboard() ?? '') }
        else if (down) controls.key(code, shift)
      },
      character: (text) => { if (ready() && !controls.type(text) && text >= ' ' && text !== '\x7f') events.typed(text) },
      pointer: (kind, x, y, button, locked) => {
        if (!ready() && kind === 'down') this.splash?.skip()
        if (!ready()) return
        const moved = locked && { dx: locked.dx / this.dpr, dy: locked.dy / this.dpr }
        if (moved || !controls.pointer(kind, x / this.dpr, y / this.dpr, button)) events.pointer(kind, 1, x / this.dpr, y / this.dpr, button, moved)
      },
      finger: (how, id, x, y) => {
        if (!ready()) { if (how === 'down') this.splash?.skip(); return }
        const at = [x / this.dpr, y / this.dpr] as const
        // The system wants it for a gesture of its own. The game only knows fingers that are lifted.
        if (how === 'cancel') { controls.cancel(id); events.pointer('up', id, ...at, 0) }
        else if (!controls.pointer(how, ...at, 0, id, false)) events.pointer(how, id, ...at, 0)
      },
      wheel: (x, y, notches, sideways) => {
        if (!ready()) return
        if (sideways) events.wheel(x / this.dpr, y / this.dpr, notches * 100, 0)
        else if (!controls.wheel(x / this.dpr, y / this.dpr, -notches * LINES)) events.wheel(x / this.dpr, y / this.dpr, 0, -notches * 100)
      },
      dropped: (paths, x, y) => {
        const files = paths.flatMap((path): DroppedFile[] => {
          const size = sizeOf(path)
          return size === null ? [] : [{ name: nameOf(path), size, url: path, text: async () => new TextDecoder().decode(await load(path)), bytes: () => load(path) }]
        })
        if (ready() && files.length && events.takesFiles()) events.dropped(files, x / this.dpr, y / this.dpr)
      },
      locked: (on) => events.locked(on),
      leave: () => controls.leave(),
      blur: () => { controls.leave(); events.blur() },
      resized: () => { if (ready()) events.resized() },
      fullscreen: (on) => events.fullscreen(on),
      tick: () => this.turn(),
      hand: () => controls.overButton,
      // Not here: this runs inside a call from Windows, which has to return first.
      closed: () => { this.quitting = true },
    }, { minSize: settings.minSize, resizable: settings.resizable })
    if (settings.icon) void load(settings.icon).then((file) => this.window.setIcon(picture(file))).catch((e) => console.error('The icon of the window has to be a PNG file.', e))
    this.renderer = new Gpu(plain, settings.gpu)
  }

  async open(): Promise<void> {
    // Shown first: some drivers give a hidden window nothing to draw on.
    this.window.show()
    this.window.pump()
    this.resize()
    this.renderer.start()
    this.sound.open()
    this.gamepads.start()
    this.run()
  }

  listen(): void { this.listening = true }

  /** Goes on from the start, so that Windows gets answers while the game loads. */
  private run(): void {
    const loop = () => {
      if (this.closed) return
      this.window.pump()
      if (this.quitting) { this.close(); quit() }
      const now = performance.now()
      if (this.listening) this.pads.update(this.gamepads.read(), now, this.window.focused)
      this.turn()
      // Drawing waits for the screen by itself. With nothing to draw, or nobody to see it, rest a little.
      if ((this.wanted || (this.splash && !this.listening)) && !this.window.minimized) setImmediate(loop)
      else setTimeout(loop, this.window.minimized && this.held ? 50 : 5)
    }
    loop()
  }

  private turn(): void {
    if (this.closed) return
    this.window.writing(this.controls.typing)
    const visible = !this.window.minimized
    const focused = visible && this.window.focused
    if (visible !== this.visible || focused !== this.focused) {
      this.visible = visible
      this.focused = focused
      if (!focused) this.gamepads.rest()
      this.events.watched(visible, focused)
    }
    // Without new sound to play it falls silent, and later goes on from there.
    if (!this.held) this.sound.pump()
    if (!visible && this.held) return
    if (visible && !this.listening && !this.wanted && this.splash) {
      this.resize()
      const quads = this.cover()
      if (quads) this.renderer.draw([{ quads, view: { scale: 1, x: 0, y: 0 } }], 0xff000000, 0, null, null, 1)
    }
    if (!this.wanted) return
    this.wanted = false
    this.events.frame(performance.now())
    if (!this.held) this.sound.pump()
  }

  resize(): void {
    if (this.window.minimized) return
    ;[this.pixelWidth, this.pixelHeight] = this.window.size
    this.dpr = this.window.dpr
    this.width = this.pixelWidth / this.dpr
    this.height = this.pixelHeight / this.dpr
    this.safe = this.window.safe.map((v) => v / this.dpr) as unknown as Edges
    this.renderer.resize(this.pixelWidth, this.pixelHeight)
  }

  cover(): Quads | null { return this.splash?.draw(this.renderer.atlas, this.pixelWidth, this.pixelHeight, this.dpr) ?? null }

  sync(root: UINode): void { this.controls.sync(root) }
  requestFrame(): void { this.wanted = true }
  hold(still: boolean): void { this.held = still }

  quit(): void { this.quitting = true; this.wanted = true }

  rumble(strength: number, seconds: number, player: number | null): void {
    const only = player === null ? null : this.pads.idOf(player)
    if (only !== undefined) this.gamepads.rumble(strength, seconds, only)
  }
  setCursor(cursor: SystemCursor | CursorPixels): void { this.window.setCursor(cursor) }
  async lock(on: boolean): Promise<boolean> { return this.window.lock(on) }
  screens(): Screen[] { return this.window.screens }
  toScreen(index: number): void { this.window.toScreen(index) }
  readonly canFullscreen = !alwaysFull
  setFullscreen(on: boolean): void { this.window.setFullscreen(on) }

  close(): void {
    this.closed = true
    this.gamepads.rest()
    this.sound.close()
    this.window.close()
  }
}

const nameOf = (path: string) => path.replace(/^.*[\\/]/, '')
const fileOf = (name: string) => `${HOME}/${name}.json`

setPlatform({
  clipboard,
  memory: {
    read: (name) => readText(fileOf(name)),
    write: (name, text) => writeText(fileOf(name), text),
  },
  files: nativeFiles,
  threads,
  host: (window, events, settings) => new NativeHost(window, events, settings),
  measurer: fontMeasurer,
  async png({ width, height, pixels }) {
    const plain = new Uint8Array(pixels.length)
    for (let i = 0; i < pixels.length; i += 4) {
      const a = pixels[i + 3], k = a ? 255 / a : 0
      plain[i] = pixels[i] * k; plain[i + 1] = pixels[i + 1] * k; plain[i + 2] = pixels[i + 2] * k; plain[i + 3] = a
    }
    return Uint8Array.from(pictureFile(width, height, plain))
  },
  save: savePicture,
  // Web addresses only: the system would start a program just as happily.
  openLink: (url) => { if (/^https?:\/\//.test(url)) system().openLink(url) },
  image: async (path) => picture(await load(path)),
  font: async (path, name) => addFont(name, await load(path)),
  record: recordSound,
  async film(path) {
    if (!films) throw new Error('Films cannot be shown here yet')
    return windowsFilm(nameOf(path), await load(path))
  },
  async sound(path) {
    const file = await load(path), kind = String.fromCharCode(...file.subarray(0, 4))
    if (kind === 'RIFF' && !readsAll) return readWav(file)
    if (kind === 'OggS' && !readsAll) return readVorbis(file)
    try { return system().decode(file) } catch (error) { throw new Error(`${path} is not a sound that can be played. Use WAV, OGG or MP3 files.`, { cause: error }) }
  },
})
