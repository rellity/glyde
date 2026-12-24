import { isReactive, type Readable } from './core/signal'

/** A pointer in world coordinates, with its place on screen as well. */
export interface Pointer { id: number; x: number; y: number; screenX: number; screenY: number; button: number }

/**
 * Names for what the player can do, each with the keys and gamepad buttons for
 * it: `{ jump: ['Space', 'PadA'] }`. Start the names with a small letter.
 */
export type Actions = Readonly<Record<string, readonly string[]>>

/** From here on a stick or trigger counts as pressed. */
const DOWN = 0.5
const NONE: Actions = {}

/**
 * Keys by their place, such as `KeyW` and `ArrowLeft`, gamepad buttons such as
 * `PadA` and `StickLeft`, and the actions of the scene.
 */
export class Input {
  /** The scene sets this from its own `actions`. */
  actions: Actions = NONE
  private held = new Map<string, number>()
  /** Seconds of simulation since a key went down. */
  private ages = new Map<string, number>()

  private codes(name: string): readonly string[] {
    const codes = this.actions[name]
    if (codes) return codes
    // Keys start with a capital, so this is a typing mistake that would otherwise never be noticed.
    if (/^[a-z]/.test(name) && !this.held.has(name) && !this.ages.has(name) && this.actions !== NONE && Object.keys(this.actions).length) {
      throw new Error(`There is no action \`${name}\`. There is ${Object.keys(this.actions).join(', ')}.`)
    }
    return NOTHING
  }
  private each(name: string, test: (code: string) => boolean): boolean { return this.codes(name).some(test) || test(name) }

  /** Is it held? */
  down(name: string): boolean { return this.each(name, (c) => (this.held.get(c) ?? 0) >= DOWN) }
  /**
   * Did it go down since the last step? With `within`, also if that was a
   * moment ago, such as 0.1 seconds. That forgives a jump pressed too early.
   */
  pressed(name: string, within = 0): boolean { return this.each(name, (c) => (this.ages.get(c) ?? Infinity) <= within + 1e-9) }
  /** From 0 to 1. Sticks and triggers can be in between. */
  value(name: string): number { return this.codes(name).reduce((most, c) => Math.max(most, this.held.get(c) ?? 0), this.held.get(name) ?? 0) }
  /** From -1 to 1, for example `axis('left', 'right')`. */
  axis(negative: string, positive: string): number { return this.value(positive) - this.value(negative) }
  /** Does this key belong to the action? For `keyDown` of a scene. */
  is(code: string, action: string): boolean { return this.codes(action).includes(code) }

  /** Hold a key or an action down. Buttons on a touch screen can do this. */
  press(code: string, value = 1): void {
    if (value >= DOWN && (this.held.get(code) ?? 0) < DOWN) this.ages.set(code, 0)
    this.held.set(code, value)
  }
  release(code: string): void { this.held.delete(code) }
  /** What shakes, set by the game. */
  shaker: ((strength: number, seconds: number) => void) | null = null
  /** Shake the gamepad, with a strength from 0 to 1. Nothing happens if the player uses something else. */
  rumble(strength: number, seconds = 0.15): void { this.shaker?.(Math.max(0, Math.min(1, strength)), seconds) }
  clear(): void { this.held.clear(); this.ages.clear() }
  /** A press lasts until a step has seen it, even if some frames have no step. */
  endStep(dt: number): void {
    for (const [code, age] of this.ages) {
      if (age > 1) this.ages.delete(code)
      else this.ages.set(code, age + dt)
    }
  }
}
const NOTHING: readonly string[] = []

export const actionsOf = (from: Actions | Readable<Actions>): Actions => (isReactive(from) ? (from as Readable<Actions>).value : from as Actions)

/** One gamepad, as the platform reports it: 17 buttons in the order of browsers, and two sticks. */
export interface PadState { buttons: readonly number[]; axes: readonly number[] }

const BUTTONS = ['PadA', 'PadB', 'PadX', 'PadY', 'PadL1', 'PadR1', 'PadL2', 'PadR2', 'PadSelect', 'PadStart', 'PadL3', 'PadR3', 'PadUp', 'PadDown', 'PadLeft', 'PadRight', 'PadHome']
const STICKS = [['StickLeft', 'StickRight', 'StickUp', 'StickDown'], ['Stick2Left', 'Stick2Right', 'Stick2Up', 'Stick2Down']]
/** What moves through menus. */
const MENU: Record<string, string> = {
  PadUp: 'ArrowUp', PadDown: 'ArrowDown', PadLeft: 'ArrowLeft', PadRight: 'ArrowRight',
  StickUp: 'ArrowUp', StickDown: 'ArrowDown', StickLeft: 'ArrowLeft', StickRight: 'ArrowRight', PadA: 'Enter',
}
/** Sticks never rest exactly in the middle. */
const DEAD = 0.18

/** Turns the state of all gamepads into changes. They play together, as if they were one. */
export class Pads {
  private values = new Map<string, number>()
  /** Presses that went to a menu. The game does not see them. */
  private taken = new Set<string>()
  private repeat = new Map<string, number>()
  constructor(private send: (code: string, value: number) => void, private menu: (key: string) => boolean) {}

  update(pads: readonly PadState[], now: number): void {
    const next = new Map<string, number>()
    const add = (code: string, value: number) => { if (value > 0) next.set(code, Math.max(next.get(code) ?? 0, Math.min(1, value))) }
    for (const { buttons, axes } of pads) {
      BUTTONS.forEach((code, i) => add(code, buttons[i] ?? 0))
      STICKS.forEach(([left, right, up, down], i) => {
        const x = axes[i * 2] ?? 0, y = axes[i * 2 + 1] ?? 0
        const far = Math.hypot(x, y)
        if (far < DEAD) return
        // Starts at 0 at the edge of the dead part, so that slow movements work.
        const k = Math.min(1, (far - DEAD) / (1 - DEAD)) / far
        add(x < 0 ? left : right, Math.abs(x) * k)
        add(y < 0 ? up : down, Math.abs(y) * k)
      })
    }
    for (const code of new Set([...this.values.keys(), ...next.keys()])) {
      const before = this.values.get(code) ?? 0, value = next.get(code) ?? 0
      const key = MENU[code]
      if (key && value >= DOWN) {
        const due = this.repeat.get(code)
        if (before < DOWN) {
          if (this.menu(key)) { this.taken.add(code); this.repeat.set(code, now + 420) }
        } else if (key !== 'Enter' && due !== undefined && now >= due) { this.menu(key); this.repeat.set(code, now + 130) }
      }
      if (value === before) continue
      if (!this.taken.has(code)) this.send(code, value)
      else if (value < DOWN) { this.taken.delete(code); this.repeat.delete(code) }
    }
    this.values = next
  }
}
