// Runs a game in a window of its own on Windows: Direct3D 11, GDI for text and
// winmm for sound, all called directly. Nothing from the web version is used.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Window } from '../game'
import { shader } from '../gpu/shader'
import { setPlatform, type Host, type HostEvents } from '../platform'
import { readWav } from '../sound/wav'
import type { UINode } from '../ui/node'
import { Controls } from './controls'
import { Direct3D } from './d3d11'
import { i32, library, P, wide } from './ffi'
import { Pads } from '../input'
import { XInput } from './xinput'
import { gdiMeasurer } from './gdi'
import { readPng } from './png'
import { WaveOut } from './wave'
import { NativeWindow } from './window'

const plain = shader((p) => p.color)

export { launch } from '../game'

const LINES = 3 * 24
const shell = () => library('shell32.dll', { ShellExecuteW: [[P, P, P, P, P, i32], P] })

class WindowsHost implements Host {
  readonly sound = new WaveOut()
  readonly renderer: Direct3D
  readonly inputs
  width = 0
  height = 0
  dpr = 1
  pixelWidth = 1
  pixelHeight = 1
  private window: NativeWindow
  private controls: Controls
  private wanted = false
  private listening = false
  private closed = false
  private quitting = false
  private away = false
  private gamepads = new XInput()
  private pads: Pads

  constructor(config: Window, private events: HostEvents) {
    const controls = (this.controls = new Controls(() => events.repaint()))
    this.inputs = controls.focus
    this.pads = new Pads((code, value) => events.pad(code, value), (key) => controls.navigate(key))
    const ready = () => this.listening
    this.window = new NativeWindow(config.title ?? 'glyde', config.width ?? 1280, config.height ?? 720, {
      key: (code, down, shift) => {
        if (!ready()) return
        // The game first, as in browsers: what a button does must not change what the same key means to the game.
        // Letting go always counts, or a key could stay down.
        if (!down || !controls.typing) events.key(code, down)
        if (down) controls.key(code, shift)
      },
      character: (text) => { if (ready()) controls.type(text) },
      pointer: (kind, x, y, button) => {
        if (ready() && !controls.pointer(kind, x / this.dpr, y / this.dpr, button)) events.pointer(kind, 1, x / this.dpr, y / this.dpr, button)
      },
      wheel: (x, y, notches) => { if (ready()) controls.wheel(x / this.dpr, y / this.dpr, -notches * LINES) },
      leave: () => controls.leave(),
      blur: () => { controls.leave(); events.blur() },
      resized: () => { if (ready()) events.resized() },
      tick: () => this.turn(),
      hand: () => controls.overButton,
      // Not here: this runs inside a call from Windows, which has to return first.
      closed: () => { this.quitting = true },
    })
    this.renderer = new Direct3D(this.window.handle, plain)
  }

  async open(): Promise<void> {
    // Shown first: some drivers give a hidden window nothing to draw on.
    this.window.show()
    this.window.pump()
    this.resize()
    this.renderer.start()
    this.sound.open()
  }

  listen(): void {
    this.listening = true
    const loop = () => {
      if (this.closed) return
      this.window.pump()
      if (this.quitting) { this.close(); process.exit(0) }
      const now = performance.now()
      this.pads.update(this.window.focused ? this.gamepads.read(now) : [], now)
      this.turn()
      // Drawing waits for the screen by itself. With nothing to draw, or nobody to see it, rest a little.
      if (this.wanted && !this.window.minimized) setImmediate(loop)
      else setTimeout(loop, 5)
    }
    loop()
  }

  private turn(): void {
    if (this.closed) return
    const away = this.window.minimized
    if (away && !this.away) this.events.away()
    this.away = away
    // Silent too, until the window is back.
    if (away) return
    this.sound.pump()
    if (!this.wanted) return
    this.wanted = false
    this.events.frame(performance.now())
    this.sound.pump()
  }

  resize(): void {
    if (this.window.minimized) return
    ;[this.pixelWidth, this.pixelHeight] = this.window.size
    this.dpr = this.window.dpr
    this.width = this.pixelWidth / this.dpr
    this.height = this.pixelHeight / this.dpr
    this.renderer.resize(this.pixelWidth, this.pixelHeight)
  }

  sync(root: UINode): void { this.controls.sync(root) }
  requestFrame(): void { this.wanted = true }

  quit(): void { this.quitting = true; this.wanted = true }

  close(): void {
    this.closed = true
    this.sound.close()
    this.window.close()
  }
}

const load = async (path: string): Promise<Uint8Array> => new Uint8Array(await Bun.file(path).arrayBuffer())

const fileOf = (name: string) => join(process.env.APPDATA ?? '.', 'glyde', `${name}.json`)

setPlatform({
  memory: {
    read: (name) => (existsSync(fileOf(name)) ? readFileSync(fileOf(name), 'utf8') : null),
    write(name, text) {
      const file = fileOf(name)
      mkdirSync(dirname(file), { recursive: true })
      // Written next to it first, so that a crash cannot leave half a file.
      writeFileSync(`${file}.new`, text)
      renameSync(`${file}.new`, file)
    },
  },
  host: (config, events) => new WindowsHost(config, events),
  measurer: gdiMeasurer,
  // Web addresses only: Windows would start a program just as happily.
  openLink: (url) => { if (/^https?:\/\//.test(url)) shell().ShellExecuteW(null, wide('open'), wide(url), null, null, 1) },
  image: async (path) => readPng(await load(path)),
  sound: async (path) => readWav(await load(path)),
})
