import type { PadState } from '../input'
import type { Pointer } from './ffi'
import { idsFrom, init, INIT, sdl } from './sdl'

/** Buttons in the order of browsers, by their number in SDL. The triggers are not buttons here. */
const BUTTONS = [0, 1, 2, 3, 9, 10, -1, -1, 4, 6, 7, 8, 11, 12, 13, 14]
const LEFT_TRIGGER = 4, RIGHT_TRIGGER = 5

/** All kinds of gamepads, with the buttons of an Xbox controller. */
export class Gamepads {
  private open = new Map<number, Pointer>()
  private there = false

  start(): void { this.there = init(INIT.gamepad) }

  rumble(strength: number, seconds: number, only: number | null = null): void {
    const speed = Math.round(strength * 65535)
    for (const [id, pad] of this.open) if (only === null || only === id) sdl().SDL_RumbleGamepad(pad, speed, speed, Math.round(seconds * 1000))
  }
  /** Nobody plays now. */
  rest(): void { this.rumble(0, 0) }

  read(): PadState[] {
    if (!this.there) return []
    const api = sdl(), ids = idsFrom((count) => api.SDL_GetGamepads(count))
    for (const [id, pad] of this.open) if (!ids.includes(id)) { api.SDL_CloseGamepad(pad); this.open.delete(id) }
    return ids.flatMap((id) => {
      let pad = this.open.get(id)
      if (!pad) {
        pad = api.SDL_OpenGamepad(id) as Pointer | null ?? undefined
        if (!pad) return []
        this.open.set(id, pad)
      }
      const axis = (number: number) => Math.max(-1, api.SDL_GetGamepadAxis(pad, number) / 32767)
      const buttons = BUTTONS.map((b) => (b >= 0 && api.SDL_GetGamepadButton(pad, b) ? 1 : 0) as number)
      buttons[6] = axis(LEFT_TRIGGER)
      buttons[7] = axis(RIGHT_TRIGGER)
      return [{ id, buttons, axes: [axis(0), axis(1), axis(2), axis(3)] }]
    })
  }
}
