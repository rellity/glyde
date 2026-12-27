import type { Edges } from '../ui/style'
import type { CursorPixels, Clipboard, Pixels, Screen, SystemCursor } from '../platform'
import { alwaysFull } from './os'
import { system, type Cursor, type Happened } from './system'

/** Physical keys by their number in SDL, which is that of USB, named as in browsers. */
const KEYS: Record<number, string> = {
  40: 'Enter', 41: 'Escape', 42: 'Backspace', 43: 'Tab', 44: 'Space', 45: 'Minus', 46: 'Equal', 47: 'BracketLeft', 48: 'BracketRight', 49: 'Backslash', 50: 'Backslash',
  51: 'Semicolon', 52: 'Quote', 53: 'Backquote', 54: 'Comma', 55: 'Period', 56: 'Slash', 57: 'CapsLock',
  70: 'PrintScreen', 71: 'ScrollLock', 72: 'Pause', 73: 'Insert', 74: 'Home', 75: 'PageUp', 76: 'Delete', 77: 'End', 78: 'PageDown',
  79: 'ArrowRight', 80: 'ArrowLeft', 81: 'ArrowDown', 82: 'ArrowUp',
  83: 'NumLock', 84: 'NumpadDivide', 85: 'NumpadMultiply', 86: 'NumpadSubtract', 87: 'NumpadAdd', 88: 'NumpadEnter', 99: 'NumpadDecimal', 100: 'IntlBackslash', 101: 'ContextMenu',
  // Back on a phone opens the menu of the game, and leaves it again.
  282: 'Escape',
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
  /** Every finger has a number of its own. */
  finger(how: 'down' | 'move' | 'up' | 'cancel', id: number, x: number, y: number): void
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
/** Left, middle and right, as browsers count them. SDL starts with 1. */
const BUTTONS = 3

/** The one window of the game. */
export class NativeWindow {
  private full = false
  private middle: [number, number] | null = null
  private files: string[] = []
  private scale: number
  private cursors = new Map<number, Cursor>()
  private world: SystemCursor | Cursor = 'default'
  /** A picture of the game, to be given back. */
  private own: Cursor | null = null
  /** What is on screen now. */
  private shown: Cursor | 'none' | null = null

  constructor(title: string, private width: number, private height: number, private events: WindowEvents, private options: WindowOptions = {}) {
    // An exception must not pass through Windows.
    system().openWindow(title, width, height, options.resizable !== false, () => { try { this.receiveAll(true); this.events.tick() } catch (error) { console.error(error) } })
    this.scale = this.dpr
    system().fitWindow(system().display(), Math.round(width * this.scale), Math.round(height * this.scale))
    this.limit()
  }

  private limit(): void {
    const { minSize } = this.options
    if (minSize) system().smallest(Math.round(minSize.width * this.dpr), Math.round(minSize.height * this.dpr))
  }

  get dpr(): number { return system().density() }
  get minimized(): boolean { return system().minimized() }
  get focused(): boolean { return system().focused() }
  /** Inside, in device pixels. */
  get size(): [width: number, height: number] { return system().windowSize() }

  /** What a hole for the camera takes, in device pixels. */
  get safe(): Edges { return system().safeArea() }

  show(): void { system().showWindow() }
  private writes = false
  writing(on: boolean): void { if (on !== this.writes) system().writing((this.writes = on)) }
  close(): void {
    this.lock(false)
    system().closeWindow()
  }

  setIcon({ width, height, pixels }: Pixels): void { system().setIcon(width, height, pixels) }

  setCursor(cursor: SystemCursor | CursorPixels): void {
    const old = this.own
    this.own = typeof cursor === 'string' ? null : system().cursorPicture(cursor.width, cursor.height, cursor.pixels, Math.max(1, Math.round(this.dpr)), cursor.x, cursor.y)
    this.world = this.own ?? (typeof cursor === 'string' ? cursor : 'default')
    this.showCursor()
    if (old) system().freeCursor(old)
  }
  private showCursor(): void {
    const name = this.events.hand() ? 'pointer' : this.world
    let next: Cursor | 'none'
    if (name === 'none' || typeof name === 'object') next = name
    else {
      const number = CURSORS[name]
      let made = this.cursors.get(number)
      if (!made) this.cursors.set(number, (made = system().cursorOf(number)))
      next = made
    }
    if (next === this.shown) return
    system().showCursor(next === 'none' ? null : next)
    this.shown = next
  }

  /** Hide the mouse and tell only how it moves. */
  lock(on: boolean): boolean {
    if (on === (this.middle !== null)) return on
    if (on && !this.focused) return false
    if (!system().lockMouse(on) && on) return false
    const [w, h] = this.size
    this.middle = on ? [w >> 1, h >> 1] : null
    this.events.locked(on)
    return on
  }

  get screens(): Screen[] {
    const mine = system().display()
    return system().displays().map(({ id, ...area }) => ({ ...area, current: id === mine }))
  }
  toScreen(index: number): void {
    const to = system().displays()[index]?.id
    if (to === undefined || to === system().display()) return
    const { full } = this
    if (full) this.setFullscreen(false)
    system().fitWindow(to, ...this.size)
    this.events.resized()
    if (full) this.setFullscreen(true)
  }

  /** Handle everything that has happened since the last time. */
  pump(): void {
    this.receiveAll(false)
    this.showCursor()
  }

  setFullscreen(on: boolean): void {
    if (on === this.full || alwaysFull) return
    system().fullscreen(on)
    // SDL tells the new size only later, and the game may look at it right away.
    this.events.resized()
    this.filled(on)
  }
  private filled(on: boolean): void {
    if (on === this.full) return
    this.full = on
    this.events.fullscreen(on)
  }

  private receiveAll(waiting: boolean): void { for (let e = system().next(waiting); e; e = system().next(waiting)) this.receive(e) }
  private receive(e: Happened): void {
    const { events } = this
    switch (e.kind) {
      case 'key': {
        const code = KEYS[e.key]
        if (e.down && !e.again && (code === 'F11' || (code === 'Enter' && e.alt))) this.setFullscreen(!this.full)
        else if (code) events.key(code, e.down, e.shift, e.control && !e.alt)
        return
      }
      case 'text': events.character(e.text); return
      case 'move':
        if (this.middle) events.pointer('move', ...this.middle, -1, { dx: e.dx, dy: e.dy })
        else events.pointer('move', e.x, e.y, -1)
        this.showCursor()
        return
      case 'button': {
        const button = e.button - 1
        // While the mouse is locked, it stays in the middle for the game.
        if (button < BUTTONS) events.pointer(e.down ? 'down' : 'up', ...(this.middle ?? [e.x, e.y] as const), button, this.middle ? { dx: 0, dy: 0 } : undefined)
        return
      }
      case 'finger': events.finger(e.how, e.id, e.x, e.y); return
      case 'wheel': {
        const [x, y] = this.middle ?? [e.x, e.y]
        if (e.up) events.wheel(x, y, e.up, false)
        if (e.across) events.wheel(x, y, e.across, true)
        return
      }
      case 'drop': this.files = []; return
      case 'file': this.files.push(e.path); return
      case 'dropped': if (this.files.length) events.dropped(this.files, e.x, e.y); this.files = []; return
      case 'resized': if (this.middle) { const [w, h] = this.size; this.middle = [w >> 1, h >> 1] } if (!this.minimized) events.resized(); return
      case 'density': { // on a monitor with another one
        const before = this.scale
        this.scale = this.dpr
        this.limit()
        // SDL only keeps the size in the hand for windows that the player can resize.
        if (this.options.resizable === false && !this.full && before !== this.scale) system().resizeWindow(Math.round(this.width * this.scale), Math.round(this.height * this.scale))
        events.resized()
        return
      }
      case 'leave': events.leave(); return
      case 'blur': this.lock(false); events.blur(); return
      case 'full': this.filled(true); return
      case 'window': this.filled(false); return
      case 'close': events.closed()
    }
  }
}

export const readClipboard = (): string | null => system().clipboard() || null
export const clipboard: Clipboard = {
  write: async (text) => system().setClipboard(text),
  read: async () => readClipboard(),
}
