import { FFIType, JSCallback } from 'bun:ffi'
import type { CursorPixels, Clipboard, Pixels, Screen, SystemCursor } from '../platform'
import { ascii, read, type Pointer } from './ffi'
import { idsFrom, init, INIT, lastError, sdl, setHint, textAt, withSurface } from './sdl'

/** Physical keys by their number in SDL, which is that of USB, named as in browsers. */
const KEYS: Record<number, string> = {
  40: 'Enter', 41: 'Escape', 42: 'Backspace', 43: 'Tab', 44: 'Space', 45: 'Minus', 46: 'Equal', 47: 'BracketLeft', 48: 'BracketRight', 49: 'Backslash', 50: 'Backslash',
  51: 'Semicolon', 52: 'Quote', 53: 'Backquote', 54: 'Comma', 55: 'Period', 56: 'Slash', 57: 'CapsLock',
  70: 'PrintScreen', 71: 'ScrollLock', 72: 'Pause', 73: 'Insert', 74: 'Home', 75: 'PageUp', 76: 'Delete', 77: 'End', 78: 'PageDown',
  79: 'ArrowRight', 80: 'ArrowLeft', 81: 'ArrowDown', 82: 'ArrowUp',
  83: 'NumLock', 84: 'NumpadDivide', 85: 'NumpadMultiply', 86: 'NumpadSubtract', 87: 'NumpadAdd', 88: 'NumpadEnter', 99: 'NumpadDecimal', 100: 'IntlBackslash', 101: 'ContextMenu',
  224: 'ControlLeft', 225: 'ShiftLeft', 226: 'AltLeft', 227: 'MetaLeft', 228: 'ControlRight', 229: 'ShiftRight', 230: 'AltRight', 231: 'MetaRight',
}
for (let i = 0; i < 26; i++) KEYS[4 + i] = 'Key' + String.fromCharCode(65 + i)
for (let i = 0; i < 10; i++) { KEYS[30 + i] = 'Digit' + (i + 1) % 10; KEYS[89 + i] = 'Numpad' + (i + 1) % 10 }
for (let i = 0; i < 12; i++) KEYS[58 + i] = 'F' + (i + 1)

export interface WindowEvents {
  key(code: string, down: boolean, shift: boolean, control: boolean): void
  character(text: string): void
  /** In device pixels. */
  pointer(kind: 'down' | 'move' | 'up', x: number, y: number, button: number, locked?: { dx: number; dy: number }): void
  wheel(x: number, y: number, notches: number, sideways: boolean): void
  /** Paths of files, from the file manager. */
  dropped(paths: string[], x: number, y: number): void
  locked(on: boolean): void
  leave(): void
  blur(): void
  resized(): void
  fullscreen(on: boolean): void
  /** The system is busy moving or resizing the window, and wants a picture now. */
  tick(): void
  hand(): boolean
  closed(): void
}
export interface WindowOptions { minSize?: { width: number; height: number }; resizable?: boolean }

/** By number, in SDL. */
const CURSORS: Record<Exclude<SystemCursor, 'none'>, number> = {
  default: 0, text: 1, wait: 2, crosshair: 3, 'ew-resize': 7, 'ns-resize': 8, move: 9, 'not-allowed': 10, pointer: 11,
  // There is no open and closed hand.
  grab: 9, grabbing: 9,
}
const FLAG = { hidden: 0x8, resizable: 0x20, minimized: 0x40, focus: 0x200, dense: 0x2000 }
const SHIFT = 0x3, CONTROL = 0xc0, ALT = 0x300
/** Left, middle and right, as browsers count them. SDL starts with 1. */
const BUTTONS = 3

/** The one window of the game. */
export class NativeWindow {
  /** That of Windows, for Direct3D. */
  readonly handle: Pointer
  private window: Pointer
  private event = new Uint8Array(128)
  private view = new DataView(this.event.buffer)
  private hook: JSCallback | null = null
  /** Inside of Windows' own loop, while the player drags or resizes the window. */
  private dragging = false
  private full = false
  private middle: [number, number] | null = null
  private files: string[] = []
  private scale: number
  private cursors = new Map<number, Pointer>()
  private world: SystemCursor | Pointer = 'default'
  /** A picture of the game, to be given back. */
  private own: Pointer | null = null
  /** What is on screen now. */
  private shown: Pointer | 'none' | null = null

  constructor(title: string, private width: number, private height: number, private events: WindowEvents, private options: WindowOptions = {}) {
    const api = sdl()
    api.SDL_SetMainReady()
    setHint('SDL_NO_SIGNAL_HANDLERS', '1')
    // A click on a window that is behind others counts, as for other programs.
    setHint('SDL_MOUSE_FOCUS_CLICKTHROUGH', '1')
    // The speed that the player has set for the mouse, as in browsers.
    setHint('SDL_MOUSE_RELATIVE_SYSTEM_SCALE', '1')
    setHint('SDL_VIDEO_MINIMIZE_ON_FOCUS_LOSS', '0')
    // Without this a game that has no icon shows the one of Bun, which is inside of every .exe. There is none with this number.
    setHint('SDL_WINDOWS_INTRESOURCE_ICON', '65000')
    setHint('SDL_WINDOWS_INTRESOURCE_ICON_SMALL', '65000')
    // The system shows it next to the sound of the game.
    api.SDL_SetAppMetadata(ascii(title), null, null)
    if (!init(INIT.video)) throw new Error(`There is no screen to open a window on: ${lastError()}`)
    this.window = api.SDL_CreateWindow(ascii(title), width, height, FLAG.hidden | FLAG.dense | (options.resizable === false ? 0 : FLAG.resizable))
    if (!this.window) throw new Error(`The window did not open: ${lastError()}`)
    this.handle = api.SDL_GetPointerProperty(api.SDL_GetWindowProperties(this.window), ascii('SDL.window.win32.hwnd'), null)
    this.scale = this.dpr
    this.fit(api.SDL_GetDisplayForWindow(this.window), Math.round(width * this.scale), Math.round(height * this.scale))
    this.limit()
    api.SDL_StartTextInput(this.window)
    if (process.platform === 'win32') this.hookUp()
  }

  /** In the middle of a monitor, and never larger than it. The size is that of the inside. */
  private fit(display: number, w: number, h: number): void {
    const area = new Int32Array(4), [top, left, bottom, right] = [0, 0, 0, 0].map(() => new Int32Array(1))
    if (!sdl().SDL_GetDisplayUsableBounds(display, area)) return
    sdl().SDL_GetWindowBordersSize(this.window, top, left, bottom, right)
    const wide = left[0] + right[0], high = top[0] + bottom[0]
    w = Math.min(w, area[2] - wide)
    h = Math.min(h, area[3] - high)
    sdl().SDL_SetWindowSize(this.window, w, h)
    sdl().SDL_SetWindowPosition(this.window, area[0] + left[0] + ((area[2] - wide - w) >> 1), area[1] + top[0] + ((area[3] - high - h) >> 1))
  }
  private limit(): void {
    const { minSize } = this.options
    if (minSize) sdl().SDL_SetWindowMinimumSize(this.window, Math.round(minSize.width * this.dpr), Math.round(minSize.height * this.dpr))
  }

  /** Windows does not return from its own loop while a window is being moved, but its messages still come through here. */
  private hookUp(): void {
    this.hook = new JSCallback((_: Pointer, message: Pointer) => {
      const what = read.u32(message, 8)
      if (what === 0x231 || what === 0x211) this.dragging = true
      else if (what === 0x232 || what === 0x212) this.dragging = false
      else if (what === 0x113 && this.dragging) {
        // An exception must not pass through Windows.
        try {
          while (sdl().SDL_PeepEvents(this.event, 1, 2, 0x100, 0xffff) > 0) this.receive()
          this.events.tick()
        } catch (error) { console.error(error) }
      }
      return true
    }, { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.bool })
    sdl().SDL_SetWindowsMessageHook(this.hook.ptr, null)
  }

  private get flags(): number { return Number(sdl().SDL_GetWindowFlags(this.window)) }
  get dpr(): number { return sdl().SDL_GetWindowDisplayScale(this.window) || 1 }
  get minimized(): boolean { return (this.flags & FLAG.minimized) !== 0 }
  get focused(): boolean { return (this.flags & FLAG.focus) !== 0 }
  /** Inside, in device pixels. */
  get size(): [width: number, height: number] {
    const w = new Int32Array(1), h = new Int32Array(1)
    sdl().SDL_GetWindowSizeInPixels(this.window, w, h)
    return [Math.max(1, w[0]), Math.max(1, h[0])]
  }

  show(): void { sdl().SDL_ShowWindow(this.window); sdl().SDL_RaiseWindow(this.window) }
  close(): void {
    this.lock(false)
    if (this.hook) sdl().SDL_SetWindowsMessageHook(null, null)
    sdl().SDL_DestroyWindow(this.window)
    sdl().SDL_Quit()
  }

  setIcon(picture: Pixels): void { withSurface(picture, 1, (surface) => sdl().SDL_SetWindowIcon(this.window, surface)) }

  setCursor(cursor: SystemCursor | CursorPixels): void {
    const old = this.own, scale = Math.max(1, Math.round(this.dpr))
    this.own = typeof cursor === 'string' ? null : withSurface(cursor, scale, (surface) => sdl().SDL_CreateColorCursor(surface, cursor.x * scale, cursor.y * scale))
    this.world = this.own ?? (typeof cursor === 'string' ? cursor : 'default')
    this.showCursor()
    if (old) sdl().SDL_DestroyCursor(old)
  }
  private showCursor(): void {
    const name = this.events.hand() ? 'pointer' : this.world
    let next: Pointer | 'none'
    if (name === 'none' || typeof name === 'number') next = name
    else {
      const number = CURSORS[name]
      let made = this.cursors.get(number)
      if (!made) this.cursors.set(number, (made = sdl().SDL_CreateSystemCursor(number) as Pointer))
      next = made
    }
    if (next === this.shown) return
    if (next === 'none') sdl().SDL_HideCursor()
    else { sdl().SDL_SetCursor(next); if (this.shown === 'none') sdl().SDL_ShowCursor() }
    this.shown = next
  }

  /** Hide the mouse and tell only how it moves. */
  lock(on: boolean): boolean {
    if (on === (this.middle !== null)) return on
    if (on && !this.focused) return false
    if (!sdl().SDL_SetWindowRelativeMouseMode(this.window, on) && on) return false
    const [w, h] = this.size
    this.middle = on ? [w >> 1, h >> 1] : null
    this.events.locked(on)
    return on
  }

  private displays(): number[] { return idsFrom((count) => sdl().SDL_GetDisplays(count)) }
  get screens(): Screen[] {
    const mine = sdl().SDL_GetDisplayForWindow(this.window)
    return this.displays().map((id) => {
      const [x, y, width, height] = this.boundsOf(id)
      return { x, y, width, height, current: id === mine }
    })
  }
  private boundsOf(display: number): Int32Array { const r = new Int32Array(4); sdl().SDL_GetDisplayBounds(display, r); return r }
  toScreen(index: number): void {
    const to = this.displays()[index]
    if (to === undefined || to === sdl().SDL_GetDisplayForWindow(this.window)) return
    const { full } = this
    if (full) this.setFullscreen(false)
    this.fit(to, ...this.size)
    this.events.resized()
    if (full) this.setFullscreen(true)
  }

  /** Handle everything that has happened since the last time. */
  pump(): void {
    while (sdl().SDL_PollEvent(this.event)) this.receive()
    this.showCursor()
  }

  setFullscreen(on: boolean): void {
    if (on === this.full) return
    sdl().SDL_SetWindowFullscreen(this.window, on)
    sdl().SDL_SyncWindow(this.window)
    // SDL tells the new size only later, and the game may look at it right away.
    this.events.resized()
    this.filled(on)
  }
  private filled(on: boolean): void {
    if (on === this.full) return
    this.full = on
    this.events.fullscreen(on)
  }

  private receive(): void {
    const { events, view } = this
    const float = (at: number) => view.getFloat32(at, true)
    // While the mouse is locked, it stays in the middle for the game.
    const at = (x: number, y: number): [number, number] => this.middle ?? [float(x), float(y)]
    switch (view.getUint32(0, true)) {
      case 0x300: case 0x301: {
        const code = KEYS[view.getUint32(24, true)], held = view.getUint16(32, true), down = this.event[36] !== 0, alt = (held & ALT) !== 0
        if (down && !this.event[37] && (code === 'F11' || (code === 'Enter' && alt))) this.setFullscreen(!this.full)
        else if (code) events.key(code, down, (held & SHIFT) !== 0, (held & CONTROL) !== 0 && !alt)
        return
      }
      case 0x303: events.character(textAt(Number(view.getBigUint64(24, true)) as Pointer)); return
      case 0x400:
        if (this.middle) events.pointer('move', ...this.middle, -1, { dx: float(36), dy: float(40) })
        else events.pointer('move', float(28), float(32), -1)
        this.showCursor()
        return
      case 0x401: case 0x402: {
        const button = this.event[24] - 1
        if (button < BUTTONS) events.pointer(this.event[25] ? 'down' : 'up', ...at(28, 32), button, this.middle ? { dx: 0, dy: 0 } : undefined)
        return
      }
      case 0x403: {
        const [x, y] = at(36, 40), across = float(24), up = float(28)
        if (up) events.wheel(x, y, up, false)
        if (across) events.wheel(x, y, across, true)
        return
      }
      case 0x1002: this.files = []; return
      case 0x1000: this.files.push(textAt(Number(view.getBigUint64(40, true)) as Pointer)); return
      case 0x1003: if (this.files.length) events.dropped(this.files, float(20), float(24)); this.files = []; return
      case 0x207: if (this.middle) { const [w, h] = this.size; this.middle = [w >> 1, h >> 1] } if (!this.minimized) events.resized(); return
      case 0x214: { // on a monitor with another pixel density
        const before = this.scale
        this.scale = this.dpr
        this.limit()
        // SDL only keeps the size in the hand for windows that the player can resize.
        if (this.options.resizable === false && !this.full && before !== this.scale) sdl().SDL_SetWindowSize(this.window, Math.round(this.width * this.scale), Math.round(this.height * this.scale))
        events.resized()
        return
      }
      case 0x20d: events.leave(); return
      case 0x20e: sdl().SDL_DisableScreenSaver(); return
      case 0x20f: sdl().SDL_EnableScreenSaver(); this.lock(false); events.blur(); return
      case 0x217: this.filled(true); return
      case 0x218: this.filled(false); return
      case 0x210: case 0x100: events.closed(); return
    }
  }
}

export const readClipboard = (): string | null => {
  const at = sdl().SDL_GetClipboardText(), text = textAt(at)
  if (at) sdl().SDL_free(at)
  return text || null
}
export const clipboard: Clipboard = {
  write: async (text) => sdl().SDL_SetClipboardText(ascii(text)),
  read: async () => readClipboard(),
}
