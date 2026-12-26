// Runs a game in a browser: WebGPU, Web Audio, and real DOM elements for the UI.

import type { Threads } from '../core/background'
import type { Settings } from '../config'
import type { Window } from '../game'
import { setPlatform, type CursorPixels, type Host, type HostEvents, type Pixels, type SystemCursor } from '../platform'
import { Pads, type DroppedFile, type PadState } from '../input'
import type { Focus, InkInput } from '../ui/focus'
import type { UINode } from '../ui/node'
import { app, appPads, listenToApp } from './app'
import { BrowserSound, decodeSound, recordSound } from './audio'
import { browserFilm } from './film'
import { browserFiles } from './files'
import { Drawn } from './drawn'
import { Mirror } from './mirror'
import { feel } from './motion'
import { Ticker } from './ticker'
import type { Splash } from '../splash'
import { pageSplash } from './splash'
import { Renderer, WebGPUMissing } from './renderer'
import { browserMeasurer, premultiply } from './text'

export { launch } from '../game'
export { web } from '../mark'

class BrowserHost implements Host {
  readonly canvas = document.createElement('canvas')
  readonly renderer = new Renderer(this.canvas)
  readonly sound = new BrowserSound()
  /** The browser draws carets, focus rings and typed text. */
  readonly inputs: InkInput | Focus = ({ el }, css) => {
    if (el && el.dataset.ink !== css) el.style.color = el.style.caretColor = el.dataset.ink = css
  }
  width = 0
  height = 0
  dpr = 1
  readonly splash: Splash | null
  readonly again = 'glydeAgain' in document.documentElement.dataset
  private element = document.createElement('div')
  /** The interface as HTML. Or without it, by hand. */
  private mirror: Mirror | null = null
  private drawn: Drawn | null = null
  private cursor = ''
  private request = 0
  private wanted = false
  private held = false
  private ticker = new Ticker(() => this.frame(performance.now()))
  private off = new AbortController()

  constructor(private config: Window, private events: HostEvents, private settings: Settings) {
    this.splash = pageSplash()
    this.element.style.cssText = config.parent ? 'position:absolute;inset:0' : 'position:fixed;inset:0'
    this.canvas.style.cssText = 'position:absolute;inset:0;touch-action:none'
    this.canvas.setAttribute('aria-hidden', 'true')
    this.element.append(this.canvas)
    if (settings.mirror === false) {
      const drawn = (this.drawn = new Drawn(() => events.repaint()))
      this.inputs = drawn.controls.focus
      this.element.append(drawn.keyboard)
    } else {
      this.mirror = new Mirror(() => this.dpr, () => events.repaint())
      this.element.append(this.mirror.root)
    }
  }
  get pixelWidth(): number { return this.canvas.width }
  get pixelHeight(): number { return this.canvas.height }

  async open(title: string | undefined): Promise<void> {
    if (title !== undefined) document.title = title
    if (this.settings.icon && !this.config.parent && !document.querySelector('link[rel~=icon]')) {
      const link = document.createElement('link')
      link.rel = 'icon'
      link.href = this.settings.icon
      document.head.append(link)
    }
    ;(this.config.parent ?? document.body).append(this.element)
    try {
      await Promise.all([this.renderer.ready, document.fonts.ready])
    } catch (error) {
      if (error instanceof WebGPUMissing) {
        this.element.textContent = error.message + '.'
        this.element.style.cssText += ';display:grid;place-content:center;padding:24px;background:#14161f;color:#fff;font:16px/1.5 system-ui,sans-serif;text-align:center'
      }
      throw error
    }
  }

  resize(): void {
    const width = this.element.clientWidth
    const height = this.element.clientHeight
    const max = this.renderer.maxSize
    this.dpr = window.devicePixelRatio
    this.canvas.width = Math.max(1, Math.min(max, Math.round(width * this.dpr)))
    this.canvas.height = Math.max(1, Math.min(max, Math.round(height * this.dpr)))
    this.canvas.style.width = this.canvas.width / this.dpr + 'px'
    this.canvas.style.height = this.canvas.height / this.dpr + 'px'
    this.width = width
    this.height = height
  }

  sync(root: UINode): void { this.mirror?.sync(root); this.drawn?.sync(root) }
  requestFrame(): void {
    this.wanted = true
    // While hidden, the ticker asks.
    if (!document.hidden) this.request = requestAnimationFrame((now) => this.frame(now))
  }
  private frame(now: number): void {
    if (!this.wanted) return
    this.wanted = false
    this.events.frame(now)
  }
  hold(still: boolean): void {
    this.held = still
    this.rest()
  }

  /** While nobody can see it. An app then stands still in any case, to spare the battery. */
  private rest(): void {
    const still = this.held || (app !== undefined && document.hidden)
    this.sound.setAway(still)
    this.ticker.run(document.hidden && !still)
  }

  listen(): void {
    const { events, config } = this
    const { signal } = this.off
    const observer = new ResizeObserver(() => events.resized())
    observer.observe(this.element)
    signal.addEventListener('abort', () => observer.disconnect())
    // Zooming can change the pixel ratio without changing the element's size.
    window.addEventListener('resize', () => { if (devicePixelRatio !== this.dpr) events.resized() }, { signal })

    document.addEventListener('fullscreenchange', () => events.fullscreen(document.fullscreenElement === this.element), { signal })

    // Browsers allow sound only after the player has done something.
    for (const type of ['pointerdown', 'keydown'] as const) window.addEventListener(type, () => this.sound.unlock(), { signal, capture: true })

    // Such as skipping the splash.
    if (navigator.userActivation?.hasBeenActive) this.sound.unlock()

    const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement && e.target.type !== 'range'
    // Dragging over a game, or tapping twice, must not select what happens to be written there.
    const picks = (at: EventTarget | null) => (at instanceof Element ? at : at instanceof Node ? at.parentElement : null)?.closest('input, .pick')
    this.element.addEventListener('selectstart', (e) => { if (!picks(e.target)) e.preventDefault() }, { signal })
    // Ctrl+A too, unless there is a text for it.
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyA' && (e.ctrlKey || e.metaKey) && !config.parent && !typing(e) && !this.element.querySelector('.pick')) e.preventDefault()
    }, { signal })

    window.addEventListener('keydown', (e) => { if (!typing(e) && !e.ctrlKey && !e.metaKey && !e.altKey) events.key(e.code, true) }, { signal })
    // Wherever the focus is, and after the game was asked.
    window.addEventListener('keydown', (e) => { if (e.code === 'Escape' && this.mirror?.escape()) e.preventDefault() }, { signal })
    // After the game, so that what a button does cannot change what the same key means to it.
    this.drawn?.listen(this.element, signal)
    window.addEventListener('keyup', (e) => events.key(e.code, false), { signal })
    // Key-up events are missed while another window has focus.
    window.addEventListener('blur', () => { events.blur(); events.watched(!document.hidden, false) }, { signal })
    window.addEventListener('focus', () => events.watched(!document.hidden, true), { signal })
    const seen = () => {
      if (document.hidden) events.blur()
      events.watched(!document.hidden, !document.hidden && document.hasFocus())
      this.rest()
      cancelAnimationFrame(this.request)
      if (this.wanted) this.requestFrame()
    }
    document.addEventListener('visibilitychange', seen, { signal })
    // Opened in a tab that nobody looks at yet.
    if (document.hidden) seen()

    // Asked again and again, because browsers do not tell when a button is pressed.
    const pads = new Pads((code, value, player) => events.pad(code, value, player), (key) => (this.mirror ?? this.drawn!).navigate(key), (numbers) => events.pads(numbers))
    this.pads = pads
    const connected = (): readonly PadState[] => (app ? appPads : browserPads())
    const browserPads = () => (navigator.getGamepads?.().filter((p) => p !== null && p.connected && p.mapping === 'standard') as Gamepad[] ?? [])
      .map((p) => ({ id: p.index, buttons: p.buttons.map((b) => b.value), axes: p.axes }))
    let watching = 0
    const look = (now: number) => {
      const all = connected()
      pads.update(all, now, document.hasFocus())
      watching = all.length && !signal.aborted ? requestAnimationFrame(look) : 0
    }
    const watch = () => { if (!watching) watching = requestAnimationFrame(look) }
    window.addEventListener('gamepadconnected', watch, { signal })
    if (app) listenToApp(watch)
    if (connected().length) watch()

    const place = (e: MouseEvent) => {
      const box = this.canvas.getBoundingClientRect()
      return [e.clientX - box.left, e.clientY - box.top] as const
    }
    const locked = () => document.pointerLockElement === this.canvas

    const send = (e: PointerEvent, kind: 'down' | 'move' | 'up') => {
      const [x, y] = place(e)
      if (this.drawn && !locked() && this.drawn.pointer(e, kind, x, y)) { this.point(); return }
      this.point()
      events.pointer(kind, e.pointerId, x, y, e.button, locked() ? { dx: e.movementX, dy: e.movementY } : undefined)
    }
    // Only what misses the UI reaches the canvas.
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!locked()) this.canvas.setPointerCapture(e.pointerId)
      send(e, 'down')
    }, { signal })
    this.canvas.addEventListener('pointermove', (e) => send(e, 'move'), { signal })
    for (const type of ['pointerup', 'pointercancel'] as const) this.canvas.addEventListener(type, (e) => send(e, 'up'), { signal })
    this.canvas.addEventListener('wheel', (e) => {
      // Some mice count lines, or whole pages.
      const unit = [1, 100 / 3, this.height][e.deltaMode]
      if (this.drawn?.controls.wheel(...place(e), e.deltaY * unit)) { e.preventDefault(); return }
      if (events.wheel(...place(e), e.deltaX * unit, e.deltaY * unit)) e.preventDefault()
    }, { signal, passive: false })

    window.addEventListener('keydown', (e) => {
      // With AltGr, Windows says that Control is held as well.
      const shortcut = (e.ctrlKey || e.metaKey || e.altKey) && !e.getModifierState('AltGraph')
      // Names of keys, such as Enter, are longer than one letter.
      if (!typing(e) && !shortcut && [...e.key].length === 1) events.typed(e.key)
    }, { signal })

    const drag = (e: DragEvent) => {
      // Without this, the browser would leave the game and open the file.
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = events.takesFiles() ? 'copy' : 'none'
    }
    this.element.addEventListener('dragenter', drag, { signal })
    this.element.addEventListener('dragover', drag, { signal })
    this.element.addEventListener('drop', (e) => {
      e.preventDefault()
      const files = [...e.dataTransfer?.files ?? []].map((f): DroppedFile => ({
        name: f.name, size: f.size, url: URL.createObjectURL(f), text: () => f.text(), bytes: async () => new Uint8Array(await f.arrayBuffer()),
      }))
      if (files.length && events.takesFiles()) events.dropped(files, ...place(e))
    }, { signal })
    document.addEventListener('pointerlockchange', () => events.locked(locked()), { signal })
  }

  /** Only an app can end itself. */
  readonly quit = app && (() => app!.quit())

  private pads: Pads | null = null

  setCursor(cursor: SystemCursor | CursorPixels): void {
    if (typeof cursor === 'string') { this.cursor = cursor; this.point(); return }
    const canvas = document.createElement('canvas')
    canvas.width = cursor.width
    canvas.height = cursor.height
    canvas.getContext('2d')!.putImageData(straight(cursor), 0, 0)
    this.cursor = `url(${canvas.toDataURL()}) ${cursor.x} ${cursor.y}, auto`
    this.point()
  }
  /** With HTML, the browser knows by itself what is a button. */
  private point(): void {
    const css = this.drawn?.controls.overButton ? 'pointer' : this.cursor
    if (this.element.style.cursor !== css) this.element.style.cursor = css
  }

  async lock(on: boolean): Promise<boolean> {
    if (!on) { if (document.pointerLockElement === this.canvas) document.exitPointerLock(); return false }
    // Old browsers return nothing here, and phones do not have it at all.
    try { await this.canvas.requestPointerLock?.() } catch { return false }
    if (document.pointerLockElement !== this.canvas) await new Promise<void>((resolve) => {
      const done = new AbortController()
      for (const type of ['pointerlockchange', 'pointerlockerror']) document.addEventListener(type, () => { done.abort(); resolve() }, { signal: done.signal })
      setTimeout(() => { done.abort(); resolve() }, 500)
    })
    const done = document.pointerLockElement === this.canvas
    this.events.locked(done)
    return done
  }

  private feeling: AbortController | null = null
  async feel(on: boolean): Promise<boolean> {
    this.feeling?.abort()
    this.feeling = null
    if (!on) return false
    const mine = (this.feeling = new AbortController())
    return feel((x, y, shake) => this.events.felt(x, y, shake), mine.signal)
  }

  rumble(strength: number, seconds: number, player: number | null): void {
    const only = player === null ? null : this.pads?.idOf(player)
    if (only === undefined) return
    for (const { id } of appPads) if (only === null || only === id) app?.rumble(id, strength, Math.min(5000, seconds * 1000))
    for (const pad of navigator.getGamepads?.() ?? []) {
      // Some gamepads cannot, and some browsers do not know how.
      if (only === null || pad?.index === only) pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: Math.min(5000, seconds * 1000), strongMagnitude: strength, weakMagnitude: strength }).catch(() => {})
    }
  }

  readonly canFullscreen = document.fullscreenEnabled ?? false
  private asked: AbortController | null = null
  setFullscreen(on: boolean): void {
    this.asked?.abort()
    if (!this.canFullscreen || on === (document.fullscreenElement === this.element)) return
    if (!on) { void document.exitFullscreen().catch(() => {}); return }
    const go = () => {
      this.asked?.abort()
      this.element.requestFullscreen().catch(() => this.events.fullscreen(false))
    }
    if (navigator.userActivation?.isActive ?? true) { go(); return }
    // Browsers want the player to have done something just now.
    const { signal } = (this.asked = new AbortController())
    for (const type of ['pointerup', 'keydown'] as const) window.addEventListener(type, () => { if (navigator.userActivation?.isActive ?? true) go() }, { signal })
  }

  report(error: unknown): void { reportError(error) }

  close(): void {
    cancelAnimationFrame(this.request)
    this.wanted = false
    this.ticker.run(false)
    this.off.abort()
    this.feeling?.abort()
    this.renderer.dispose()
    this.sound.dispose()
    this.mirror?.dispose()
    this.element.remove()
  }
}

/** Colors as files have them, not multiplied by their alpha. */
function straight({ width, height, pixels }: Pixels): ImageData {
  const image = new ImageData(width, height)
  for (let i = 0; i < pixels.length; i += 4) {
    const a = pixels[i + 3], k = a ? 255 / a : 0
    image.data[i] = pixels[i] * k; image.data[i + 1] = pixels[i + 1] * k; image.data[i + 2] = pixels[i + 2] * k; image.data[i + 3] = a
  }
  return image
}

async function read(url: string): Promise<Response> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Could not load ${url}: ${response.status}`)
  return response
}

const inWorker = typeof document === 'undefined'

setPlatform({
  host: (window, events, settings) => new BrowserHost(window, events, settings),
  measurer: browserMeasurer,
  async png({ width, height, pixels }) {
    const canvas = new OffscreenCanvas(width, height)
    canvas.getContext('2d')!.putImageData(straight({ width, height, pixels }), 0, 0)
    return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())
  },
  async save(name, bytes, type) {
    if (app) return app.save(name, type, bytes.toBase64())
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([bytes], { type }))
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
    return null
  },
  memory: {
    // Workers have none, and only the game itself saves.
    read: (name) => (inWorker ? null : localStorage.getItem(`glyde:${name}`)),
    write: (name, text) => { if (!inWorker) localStorage.setItem(`glyde:${name}`, text) },
  },
  files: browserFiles,
  threads: {
    inside: inWorker,
    hear(heard) { globalThis.onmessage = heard as typeof globalThis.onmessage },
    say(message) { (globalThis.postMessage as (message: unknown) => void)(message) },
    // This file has the whole game in it, except while developing.
    start: () => new Worker((globalThis as { glydeCode?: string }).glydeCode ?? import.meta.url, { type: 'module' }),
    most: Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)),
  },
  clipboard: {
    write: async (text) => { try { await navigator.clipboard.writeText(text); return true } catch { return false } },
    read: async () => { try { return (await navigator.clipboard.readText()) || null } catch { return null } },
  },
  openLink: (url) => { location.href = url },
  async font(url, name) {
    const face = new FontFace(name, `url(${JSON.stringify(new URL(url, document.baseURI).href)})`)
    document.fonts.add(await face.load())
  },
  record: recordSound,
  sound: async (url) => decodeSound(await (await read(url)).arrayBuffer()),
  film: async (url) => browserFilm(url, await (await read(url)).blob()),
  async image(url) {
    const bitmap = await createImageBitmap(await (await read(url)).blob())
    const { width, height } = bitmap
    const ctx = new OffscreenCanvas(width, height).getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const pixels = ctx.getImageData(0, 0, width, height).data as Uint8ClampedArray<ArrayBuffer>
    premultiply(pixels)
    return { width, height, pixels }
  },
})
