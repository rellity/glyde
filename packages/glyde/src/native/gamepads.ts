import type { PadState } from '../input'
import { system, type Gamepad } from './system'

/** Buttons in the order of browsers, by their number in SDL. The triggers are not buttons here. */
const BUTTONS = [0, 1, 2, 3, 9, 10, -1, -1, 4, 6, 7, 8, 11, 12, 13, 14]
const LEFT_TRIGGER = 4, RIGHT_TRIGGER = 5

/** All kinds of gamepads, with the buttons of an Xbox controller. */
export class Gamepads {
  private open = new Map<number, Gamepad>()
  private there = false

  start(): void { this.there = system().startGamepads() }

  rumble(strength: number, seconds: number, only: number | null = null): void {
    for (const [id, pad] of this.open) if (only === null || only === id) system().rumble(pad, strength, seconds)
  }
  /** Nobody plays now. */
  rest(): void { this.rumble(0, 0) }

  read(): PadState[] {
    if (!this.there) return []
    const ids = system().gamepads()
    for (const [id, pad] of this.open) if (!ids.includes(id)) { system().closeGamepad(pad); this.open.delete(id) }
    return ids.flatMap((id) => {
      let pad = this.open.get(id)
      if (!pad) {
        pad = system().openGamepad(id) ?? undefined
        if (!pad) return []
        this.open.set(id, pad)
      }
      const down = system().gamepadButtons(pad), axes = system().gamepadAxes(pad)
      const buttons = BUTTONS.map((b) => (down[b] ? 1 : 0) as number)
      buttons[6] = axes[LEFT_TRIGGER]
      buttons[7] = axes[RIGHT_TRIGGER]
      return [{ id, buttons, axes: axes.slice(0, 4) }]
    })
  }
}
