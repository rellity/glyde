import type { PadState } from '../input'
import { library, P, u32 } from './ffi'

/** Buttons in the order of browsers, by their bit. 0 stands for the triggers, which are not buttons here. */
const BITS = [0x1000, 0x2000, 0x4000, 0x8000, 0x100, 0x200, 0, 0, 0x20, 0x10, 0x40, 0x80, 1, 2, 4, 8]

/** Gamepads, read directly from Windows. */
export class XInput {
  private api = (() => { try { return library('xinput1_4.dll', { XInputGetState: [[u32, P], u32], XInputSetState: [[u32, P], u32] }) } catch { return null } })()
  private bytes = new Uint8Array(16)
  private view = new DataView(this.bytes.buffer)
  private there = [false, false, false, false]
  private look = 0

  /** When the motors have to stop. They would go on for ever. */
  private until = 0
  rumble(strength: number, until: number, only: number | null = null): void {
    const speed = Math.round(strength * 65535)
    this.until = speed ? Math.max(this.until, until) : 0
    const motors = new Uint16Array([speed, speed])
    this.there.forEach((there, i) => { if (there && (only === null || only === i)) this.api?.XInputSetState(i, motors) })
  }
  /** Call it all the time, also while the game does not get any input. */
  rest(now: number): void { if (this.until && now >= this.until) this.rumble(0, 0) }

  read(now: number): PadState[] {
    if (!this.api) return []
    // Asking for one that is not there takes long, so do it only now and then.
    const all = now >= this.look
    if (all) this.look = now + 2000
    const { view } = this
    return this.there.flatMap((there, i) => {
      if (!there && !all) return []
      this.there[i] = this.api!.XInputGetState(i, this.bytes) === 0
      if (!this.there[i]) return []
      const bits = view.getUint16(4, true)
      const buttons = BITS.map((b) => (bits & b ? 1 : 0) as number)
      buttons[6] = view.getUint8(6) / 255
      buttons[7] = view.getUint8(7) / 255
      const axis = (at: number) => Math.max(-1, view.getInt16(at, true) / 32767)
      // Up is positive here, and down in browsers.
      return [{ id: i, buttons, axes: [axis(8), -axis(10), axis(12), -axis(14)] }]
    })
  }
}
