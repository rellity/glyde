import { isReactive, signal, type Readable } from './core/signal'
import type { Audio } from './sound/sound'

/** A pointer in world coordinates, with its place on screen as well. */
export interface Pointer {
  id: number; x: number; y: number; screenX: number; screenY: number; button: number
  /** How far it came since the last time, in world units. While it is locked, only these change. */
  dx: number; dy: number
}

/** A file that was dropped on the game. `url` works wherever a file of the game does: `new Sheet(file.url)`. */
export interface DroppedFile {
  readonly name: string
  readonly size: number
  readonly url: string
  bytes(): Promise<Uint8Array<ArrayBuffer>>
  text(): Promise<string>
}

/**
 * Names for what the player can do, each with the keys and gamepad buttons for
 * it: `{ jump: ['Space', 'PadA'] }`. Start the names with a small letter.
 */
export type Actions = Readonly<Record<string, readonly string[]>>

/** From here on a stick or trigger counts as pressed. */
const DOWN = 0.5
const NONE: Actions = {}

/** What is held, and for how long. */
class Held {
  readonly values = new Map<string, number>()
  /** Seconds of simulation since a key went down. */
  readonly ages = new Map<string, number>()
  press(code: string, value: number): void {
    if (value >= DOWN && (this.values.get(code) ?? 0) < DOWN) this.ages.set(code, 0)
    this.values.set(code, value)
  }
  clear(): void { this.values.clear(); this.ages.clear() }
  endStep(dt: number): void {
    for (const [code, age] of this.ages) {
      if (age > 1) this.ages.delete(code)
      else this.ages.set(code, age + dt)
    }
  }
}
/** The input of the game, while it makes a scene, so that its fields can already use `this.input`. */
export const born: { input: Input | null; audio: Audio | null } = { input: null, audio: null }
const ofPad = (code: string) => code.startsWith('Pad') || code.startsWith('Stick')

/** Asks what the player does. `Input` hears everything, a `Player` one gamepad, and `with` other actions. */
export class Keys {
  constructor(protected held: Held, private from: () => Actions, private hears: (code: string) => boolean = () => true) {}

  private codes(name: string): readonly string[] {
    const actions = this.from(), codes = actions[name]
    if (codes) return codes
    // Keys start with a capital, so this is a typing mistake that would otherwise never be noticed.
    if (/^[a-z]/.test(name) && !this.held.values.has(name) && !this.held.ages.has(name) && actions !== NONE && Object.keys(actions).length) {
      throw new Error(`There is no action \`${name}\`. There is ${Object.keys(actions).join(', ')}.`)
    }
    return NOTHING
  }
  private each(name: string, test: (code: string) => boolean): boolean { return this.codes(name).some(test) || test(name) }
  private much(code: string): number { return this.hears(code) ? this.held.values.get(code) ?? 0 : 0 }

  /** Is it held? */
  down(name: string): boolean { return this.each(name, (c) => this.much(c) >= DOWN) }
  /**
   * Did it go down since the last step? With `within`, also if that was a
   * moment ago, such as 0.1 seconds. That forgives a jump pressed too early.
   */
  pressed(name: string, within = 0): boolean { return this.each(name, (c) => this.hears(c) && (this.held.ages.get(c) ?? Infinity) <= within + 1e-9) }
  /** From 0 to 1. Sticks and triggers can be in between. */
  value(name: string): number { return this.codes(name).reduce((most, c) => Math.max(most, this.much(c)), this.much(name)) }
  /** From -1 to 1, for example `axis('left', 'right')`. */
  axis(negative: string, positive: string): number { return this.value(positive) - this.value(negative) }
  /** Does this key belong to the action? For `keyDown` of a scene. */
  is(code: string, action: string): boolean { return this.codes(action).includes(code) }
}

/** One gamepad for itself, with the actions of the scene. */
export class Player extends Keys {
  /** Is it connected? */
  there = false
  constructor(readonly number: number, readonly own: Held, from: () => Actions, private shake: (strength: number, seconds: number, player: number) => void) { super(own, from) }
  /** Shake only this one. */
  rumble(strength: number, seconds = 0.15): void { this.shake(Math.max(0, Math.min(1, strength)), seconds, this.number) }
}

/**
 * Keys by their place, such as `KeyW` and `ArrowLeft`, gamepad buttons such as
 * `PadA` and `StickLeft`, and the actions of the scene. Everyone who plays counts.
 */
export class Input extends Keys {
  /** The scene sets this from its own `actions`. */
  actions: Actions = NONE
  /** Only the keyboard, and buttons on the screen. For games where each gamepad is somebody else. */
  readonly keyboard: Keys
  private all: Player[] = []
  private list = signal<readonly Player[]>([])
  /**
   * How a phone is held, after `game.feelMotion()`: where down is on the screen. Held upright, `y` is 1. Flat on the table both are 0,
   * and `x` is 1 with the right side down.
   */
  readonly tilt = { x: 0, y: 0 }
  /** How hard the phone is shaken right now, in m/s². More than 15 is on purpose. */
  shake = 0
  /** What shakes, set by the game. Without a player, it is whoever plays. */
  shaker: ((strength: number, seconds: number, player: number | null) => void) | null = null

  constructor() {
    super(new Held(), () => this.actions)
    this.keyboard = new Keys(this.held, () => this.actions, (code) => !ofPad(code))
  }

  /** The gamepad with this number, from 0. It can also be asked while it is not there, and then nothing is held. */
  player(number: number): Player {
    while (this.all.length <= number) this.all.push(new Player(this.all.length, new Held(), () => this.actions, (s, t, p) => this.shaker?.(s, t, p)))
    return this.all[number]
  }
  /**
   * The gamepads that are connected. An interface that reads this changes with it.
   * Browsers tell about one only after a button was pressed on it.
   */
  get players(): readonly Player[] { return this.list.value }

  /** The same keys with other actions, for example for a second player at the keyboard. Keep the result. */
  with(actions: Actions): Keys { return new Keys(this.held, () => actions) }

  /** Hold a key or an action down. Buttons on a touch screen can do this. */
  press(code: string, value = 1): void { this.held.press(code, value) }
  release(code: string): void { this.held.values.delete(code) }
  /** A gamepad has changed. */
  pad(code: string, value: number, player: number): void {
    const { own } = this.player(player)
    if (value > 0) own.press(code, value)
    else own.values.delete(code)
    let most = 0
    for (const p of this.all) most = Math.max(most, p.own.values.get(code) ?? 0)
    if (most > 0) this.press(code, most)
    else this.release(code)
  }
  /** Which gamepads there are now. */
  connected(numbers: readonly number[]): void {
    for (const n of numbers) this.player(n)
    for (const p of this.all) p.there = numbers.includes(p.number)
    this.list.value = this.all.filter((p) => p.there)
  }
  /** Shake the gamepad, with a strength from 0 to 1. Nothing happens if the player uses something else. */
  rumble(strength: number, seconds = 0.15): void { this.shaker?.(Math.max(0, Math.min(1, strength)), seconds, null) }
  clear(): void { this.held.clear(); for (const p of this.all) p.own.clear() }
  /** A press lasts until a step has seen it, even if some frames have no step. */
  endStep(dt: number): void { this.held.endStep(dt); for (const p of this.all) p.own.endStep(dt) }
}
const NOTHING: readonly string[] = []

export const actionsOf = (from: Actions | Readable<Actions>): Actions => (isReactive(from) ? (from as Readable<Actions>).value : from as Actions)

/** One gamepad, as the platform reports it: 17 buttons in the order of browsers, and two sticks. `id` is what the platform calls it. */
export interface PadState { id: number; buttons: readonly number[]; axes: readonly number[] }

const BUTTONS = ['PadA', 'PadB', 'PadX', 'PadY', 'PadL1', 'PadR1', 'PadL2', 'PadR2', 'PadSelect', 'PadStart', 'PadL3', 'PadR3', 'PadUp', 'PadDown', 'PadLeft', 'PadRight', 'PadHome']
const STICKS = [['StickLeft', 'StickRight', 'StickUp', 'StickDown'], ['Stick2Left', 'Stick2Right', 'Stick2Up', 'Stick2Down']]
/** What moves through menus. */
const MENU: Record<string, string> = {
  PadUp: 'ArrowUp', PadDown: 'ArrowDown', PadLeft: 'ArrowLeft', PadRight: 'ArrowRight',
  StickUp: 'ArrowUp', StickDown: 'ArrowDown', StickLeft: 'ArrowLeft', StickRight: 'ArrowRight', PadA: 'Enter', PadB: 'Escape',
}
/** Sticks never rest exactly in the middle. */
const DEAD = 0.18

interface Slot {
  id: number
  values: Map<string, number>
  /** Presses that went to a menu. The game does not see them. */
  taken: Set<string>
  repeat: Map<string, number>
}

/** Turns the state of all gamepads into changes. Each keeps its number for as long as it is connected. */
export class Pads {
  private slots: (Slot | null)[] = []
  constructor(
    private send: (code: string, value: number, player: number) => void,
    private menu: (key: string) => boolean,
    private connected: (numbers: number[]) => void = () => {},
  ) {}

  /** What the platform calls the gamepad of a player. */
  idOf(player: number): number | undefined { return this.slots[player]?.id }

  /** With `awake` false, the player does something else, and nothing is held. */
  update(pads: readonly PadState[], now: number, awake = true): void {
    let changed = false
    this.slots.forEach((slot, i) => {
      if (!slot || pads.some((p) => p.id === slot.id)) return
      this.change(slot, i, new Map(), now)
      this.slots[i] = null
      changed = true
    })
    for (const pad of pads) {
      let i = this.slots.findIndex((s) => s?.id === pad.id)
      if (i < 0) {
        i = this.slots.indexOf(null)
        if (i < 0) i = this.slots.length
        this.slots[i] = { id: pad.id, values: new Map(), taken: new Set(), repeat: new Map() }
        changed = true
      }
    }
    // First who is there, and then what they do.
    if (changed) this.connected(this.slots.flatMap((s, i) => (s ? [i] : [])))
    this.slots.forEach((slot, i) => {
      if (slot) this.change(slot, i, awake ? valuesOf(pads.find((p) => p.id === slot.id)!) : new Map(), now)
    })
  }

  private change(slot: Slot, player: number, next: Map<string, number>, now: number): void {
    const { taken, repeat } = slot
    for (const code of new Set([...slot.values.keys(), ...next.keys()])) {
      const before = slot.values.get(code) ?? 0, value = next.get(code) ?? 0
      const key = MENU[code]
      if (key && value >= DOWN) {
        const due = repeat.get(code)
        if (before < DOWN) {
          if (this.menu(key)) { taken.add(code); repeat.set(code, now + 420) }
        } else if (key.startsWith('Arrow') && due !== undefined && now >= due) { this.menu(key); repeat.set(code, now + 130) }
      }
      if (value === before) continue
      if (!taken.has(code)) this.send(code, value, player)
      else if (value < DOWN) { taken.delete(code); repeat.delete(code) }
    }
    slot.values = next
  }
}

function valuesOf({ buttons, axes }: PadState): Map<string, number> {
  const all = new Map<string, number>()
  const add = (code: string, value: number) => { if (value > 0) all.set(code, Math.min(1, value)) }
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
  return all
}
