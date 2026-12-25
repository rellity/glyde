import type { Input, Keys, Player } from 'glyde'
import type { Wish } from './court'
import { ARROWS, LETTERS, SEATS, type Seat } from './store'

/** Turns the keys, gamepads and fingers of one seat into what its roller does. */
export class Controls {
  private keys: Keys[] = []
  readonly pads: Player[] = []
  constructor(input: Input, seat: Seat, all: readonly Seat[], private touch: Wish | null) {
    const mine = (name: Seat) => seat === name || (seat === 'all' && !all.includes(name))
    if (mine('letters')) this.keys.push(input.with(LETTERS))
    if (mine('arrows')) this.keys.push(input.with(ARROWS))
    for (let i = 0; i < 4; i++) if (mine(`pad${i}` as Seat)) this.pads.push(input.player(i))
    this.keys.push(...this.pads)
    if (seat !== 'all') this.touch = null
  }
  read(wish: Wish): void {
    wish.x = this.touch?.x ?? 0
    wish.y = this.touch?.y ?? 0
    wish.dash = this.touch?.dash ?? false
    for (const k of this.keys) {
      wish.x += k.axis('left', 'right')
      wish.y += k.axis('up', 'down')
      wish.dash ||= k.pressed('dash')
    }
    if (this.touch) this.touch.dash = false
  }
  /** The gamepad that this seat needs, if it is gone. */
  get lost(): string | null { return this.keys.length === 1 && this.pads.length === 1 && !this.pads[0].there ? SEATS[`pad${this.pads[0].number as 0}`] : null }
}
