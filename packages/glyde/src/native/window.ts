import { FFIType, JSCallback, type Pointer as Ptr } from 'bun:ffi'
import { i32, i64, library, P, Struct, toArrayBuffer, u32, u64, wide, type Pointer } from './ffi'

const user = library('user32.dll', {
  SetProcessDpiAwarenessContext: [[i64], i32], GetDpiForWindow: [[P], u32], AdjustWindowRectExForDpi: [[P, u32, i32, u32, u32], i32],
  RegisterClassExW: [[P], u32], CreateWindowExW: [[u32, P, P, u32, i32, i32, i32, i32, P, P, P, P], P], DefWindowProcW: [[P, u32, u64, i64], i64],
  ShowWindow: [[P, i32], i32], DestroyWindow: [[P], i32], PeekMessageW: [[P, P, u32, u32, u32], i32], TranslateMessage: [[P], i32], DispatchMessageW: [[P], i64],
  GetClientRect: [[P, P], i32], GetWindowRect: [[P, P], i32], SetWindowPos: [[P, P, i32, i32, i32, i32, u32], i32], IsIconic: [[P], i32],
  GetSystemMetrics: [[i32], i32], MonitorFromWindow: [[P, u32], P], GetMonitorInfoW: [[P, P], i32], LoadCursorW: [[P, P], P], SetCursor: [[P], P], SetCapture: [[P], P], ReleaseCapture: [[], i32],
  ScreenToClient: [[P, P], i32], GetKeyState: [[i32], i32], GetForegroundWindow: [[], P], SetTimer: [[P, u64, u32, P], u64], KillTimer: [[P, u64], i32],
  SetWindowLongPtrW: [[P, i32, i64], i64], TrackMouseEvent: [[P], i32],
})
const kernel = library('kernel32.dll', { GetModuleHandleW: [[P], P] })

/** Physical keys by scan code, named as in browsers. */
const KEYS: Record<number, string> = {
  0x01: 'Escape', 0x0c: 'Minus', 0x0d: 'Equal', 0x0e: 'Backspace', 0x0f: 'Tab', 0x1a: 'BracketLeft', 0x1b: 'BracketRight', 0x1c: 'Enter',
  0x1d: 'ControlLeft', 0x27: 'Semicolon', 0x28: 'Quote', 0x29: 'Backquote', 0x2a: 'ShiftLeft', 0x2b: 'Backslash', 0x33: 'Comma', 0x34: 'Period',
  0x35: 'Slash', 0x36: 'ShiftRight', 0x37: 'NumpadMultiply', 0x38: 'AltLeft', 0x39: 'Space', 0x3a: 'CapsLock', 0x4a: 'NumpadSubtract',
  0x4e: 'NumpadAdd', 0x53: 'NumpadDecimal', 0x57: 'F11', 0x58: 'F12',
  0x11c: 'NumpadEnter', 0x11d: 'ControlRight', 0x135: 'NumpadDivide', 0x138: 'AltRight', 0x147: 'Home', 0x148: 'ArrowUp', 0x149: 'PageUp',
  0x14b: 'ArrowLeft', 0x14d: 'ArrowRight', 0x14f: 'End', 0x150: 'ArrowDown', 0x151: 'PageDown', 0x152: 'Insert', 0x153: 'Delete',
}
'1234567890'.split('').forEach((k, i) => { KEYS[0x02 + i] = 'Digit' + k })
'QWERTYUIOP'.split('').forEach((k, i) => { KEYS[0x10 + i] = 'Key' + k })
'ASDFGHJKL'.split('').forEach((k, i) => { KEYS[0x1e + i] = 'Key' + k })
'ZXCVBNM'.split('').forEach((k, i) => { KEYS[0x2c + i] = 'Key' + k })
for (let i = 0; i < 10; i++) KEYS[0x3b + i] = 'F' + (i + 1)
;[7, 8, 9].forEach((k, i) => { KEYS[0x47 + i] = 'Numpad' + k })
;[4, 5, 6].forEach((k, i) => { KEYS[0x4b + i] = 'Numpad' + k })
;[1, 2, 3, 0].forEach((k, i) => { KEYS[0x4f + i] = 'Numpad' + k })

export interface WindowEvents {
  key(code: string, down: boolean, shift: boolean): void
  character(text: string): void
  /** In device pixels. */
  pointer(kind: 'down' | 'move' | 'up', x: number, y: number, button: number): void
  wheel(x: number, y: number, notches: number): void
  leave(): void
  blur(): void
  resized(): void
  fullscreen(on: boolean): void
  /** Windows is busy moving or resizing the window, and wants a picture now. */
  tick(): void
  hand(): boolean
  closed(): void
}

const FRAME = 0x00cf0000 // a normal window with a title bar
const BARE = 0x80000000
const VISIBLE = 0x10000000

/** One window of the system. */
export class NativeWindow {
  readonly handle: Pointer
  private callback: JSCallback
  private message = new Uint8Array(48)
  private buttons = 0
  private tracking = false
  private high = ''
  private restore: Int32Array | null = null
  private arrowCursor: Pointer
  private handCursor: Pointer

  constructor(title: string, width: number, height: number, private events: WindowEvents) {
    user.SetProcessDpiAwarenessContext(-4) // sharp on every monitor
    const module = kernel.GetModuleHandleW(null)
    this.arrowCursor = user.LoadCursorW(null, 32512)
    this.handCursor = user.LoadCursorW(null, 32649)
    this.callback = new JSCallback((window: Ptr, message: number, w: number, l: number) => {
      try {
        const done = this.receive(window, message, w, l)
        if (done !== undefined) return done
      } catch (error) { console.error(error) } // an exception must not pass through Windows
      return user.DefWindowProcW(window, message, w, l)
    }, { args: [FFIType.ptr, FFIType.u32, FFIType.u64_fast, FFIType.i64_fast], returns: FFIType.i64 })
    const name = wide('glyde')
    const type = new Struct(80).u32(0, 80, 3).ptr(8, this.callback.ptr!).ptr(24, module).ptr(40, this.arrowCursor).ptr(64, name)
    user.RegisterClassExW(type.bytes)
    this.handle = user.CreateWindowExW(0, name, wide(title), FRAME, 0x80000000 | 0, 0x80000000 | 0, width, height, null, null, module, null)
    if (!this.handle) throw new Error('Windows did not open a window')
    // Ask again for the size, now that the pixel density is known: it is the size of the inside.
    const rect = new Int32Array([0, 0, Math.round(width * this.dpr), Math.round(height * this.dpr)])
    user.AdjustWindowRectExForDpi(rect, FRAME, 0, 0, user.GetDpiForWindow(this.handle))
    const w = Math.min(rect[2] - rect[0], user.GetSystemMetrics(0)), h = Math.min(rect[3] - rect[1], user.GetSystemMetrics(1))
    user.SetWindowPos(this.handle, null, Math.max(0, (user.GetSystemMetrics(0) - w) >> 1), Math.max(0, (user.GetSystemMetrics(1) - h) >> 1), w, h, 0x14)
  }

  get dpr(): number { return user.GetDpiForWindow(this.handle) / 96 }
  get minimized(): boolean { return user.IsIconic(this.handle) !== 0 }
  get focused(): boolean { return user.GetForegroundWindow() === this.handle }
  /** Inside, in device pixels. */
  get size(): [width: number, height: number] {
    const r = new Int32Array(4)
    user.GetClientRect(this.handle, r)
    return [Math.max(1, r[2]), Math.max(1, r[3])]
  }

  show(): void { user.ShowWindow(this.handle, 5) }
  close(): void { user.DestroyWindow(this.handle) }

  /** Handle everything Windows has sent since the last time. */
  pump(): void {
    while (user.PeekMessageW(this.message, null, 0, 0, 1)) {
      user.TranslateMessage(this.message)
      user.DispatchMessageW(this.message)
    }
  }

  setFullscreen(on: boolean): void {
    if (on === (this.restore !== null)) return
    if (this.restore) {
      const [l, t, r, b] = this.restore
      this.restore = null
      user.SetWindowLongPtrW(this.handle, -16, FRAME | VISIBLE)
      user.SetWindowPos(this.handle, null, l, t, r - l, b - t, 0x24)
    } else {
      this.restore = new Int32Array(4)
      user.GetWindowRect(this.handle, this.restore)
      user.SetWindowLongPtrW(this.handle, -16, BARE + VISIBLE)
      // The monitor that it is on, which need not be the first.
      const info = new Int32Array(10).fill(40, 0, 1)
      user.GetMonitorInfoW(user.MonitorFromWindow(this.handle, 2), info)
      const [, x, y, right, bottom] = info
      user.SetWindowPos(this.handle, null, x, y, right - x, bottom - y, 0x24)
    }
    this.events.fullscreen(on)
  }

  private receive(window: Ptr, message: number, w: number, l: number): number | undefined {
    const { events } = this
    const x = (l << 16) >> 16, y = l >> 16
    const button = (kind: 'down' | 'up', which: number) => {
      // Keep getting the pointer while it is held outside the window.
      if (kind === 'down' && this.buttons++ === 0) user.SetCapture(window)
      if (kind === 'up' && this.buttons > 0 && --this.buttons === 0) user.ReleaseCapture()
      events.pointer(kind, x, y, which)
      return 0
    }
    switch (message) {
      case 0x0201: return button('down', 0)
      case 0x0202: return button('up', 0)
      case 0x0204: return button('down', 2)
      case 0x0205: return button('up', 2)
      case 0x0207: return button('down', 1)
      case 0x0208: return button('up', 1)
      case 0x0200: // move
        if (!this.tracking) {
          this.tracking = true
          user.TrackMouseEvent(new Struct(24).u32(0, 24, 2).ptr(8, window as Pointer).bytes)
        }
        events.pointer('move', x, y, -1)
        return 0
      case 0x02a3: this.tracking = false; events.leave(); return 0
      case 0x020a: { // wheel, whose position counts from the corner of the screen
        const at = new Int32Array([x, y])
        user.ScreenToClient(window, at)
        events.wheel(at[0], at[1], (Number(w) << 0 >> 16) / 120)
        return 0
      }
      case 0x0100: case 0x0101: case 0x0104: case 0x0105: {
        const down = message === 0x0100 || message === 0x0104
        const code = KEYS[((l >> 16) & 0xff) | ((l >> 16) & 0x100)]
        const repeated = down && (l & 0x40000000) !== 0
        if (down && !repeated && (code === 'F11' || (code === 'Enter' && message === 0x0104))) { this.setFullscreen(this.restore === null); return 0 }
        if (code) events.key(code, down, (user.GetKeyState(0x10) & 0x8000) !== 0)
        return message >= 0x0104 ? undefined : 0 // Alt and its combinations belong to Windows
      }
      case 0x0102: { // a character, or half of one
        const unit = String.fromCharCode(Number(w))
        if (/[\ud800-\udbff]/.test(unit)) this.high = unit
        else { events.character(this.high + unit); this.high = '' }
        return 0
      }
      case 0x0008: this.buttons = 0; events.blur(); return 0
      case 0x0020: // which cursor
        if ((l & 0xffff) !== 1) return
        user.SetCursor(events.hand() ? this.handCursor : this.arrowCursor)
        return 1
      case 0x0005: if (w !== 1) events.resized(); return 0
      case 0x02e0: { // moved to a monitor with another pixel density
        const r = new Int32Array(new Uint8Array(toBytes(l as Pointer, 16)).buffer)
        user.SetWindowPos(window, null, r[0], r[1], r[2] - r[0], r[3] - r[1], 0x14)
        events.resized()
        return 0
      }
      case 0x0014: return 1 // we paint everything
      // Windows does not return from its own loop while a window is being moved.
      case 0x0231: user.SetTimer(window, 1, 10, null); return
      case 0x0232: user.KillTimer(window, 1); return
      case 0x0113: events.tick(); return 0
      case 0x0010: events.closed(); return 0
    }
  }
}

const toBytes = (p: Pointer, size: number): Uint8Array => new Uint8Array(toArrayBuffer(p, 0, size)).slice()
