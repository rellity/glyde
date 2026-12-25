// What a channel does with sound. Each effect exists once as numbers. On Windows
// the mixer runs the code here. Browsers have nodes for the same things, which
// get the same settings, and `tests/sound.mjs` compares both.

import { read as valueOf, signal, type Signal, type Value } from '../core/signal'

/** Made by `echo`, `room`, `muffle`, `thin` and `crush`. Settings can be signals, to change them while it plays. */
export type Effect =
  | { kind: 'muffle' | 'thin'; hz: Value<number> }
  | { kind: 'echo'; seconds: Value<number>; again: Value<number>; mix: Value<number> }
  | { kind: 'room'; seconds: Value<number>; mix: Value<number> }
  | { kind: 'crush'; bits: Value<number> }

/** Takes away what is higher than this many hertz: behind a door at 900, under water at 400. */
export const muffle = (hz: Value<number>): Effect => ({ kind: 'muffle', hz })
/** Takes away what is lower than this many hertz: a telephone at 800. */
export const thin = (hz: Value<number>): Effect => ({ kind: 'thin', hz })
/** The same again after some seconds. `again` is how much of it comes once more, below 1, and `mix` how loud it is. */
export const echo = ({ seconds = 0.3, again = 0.4, mix = 0.5 }: { seconds?: Value<number>; again?: Value<number>; mix?: Value<number> } = {}): Effect => ({ kind: 'echo', seconds, again, mix })
/** The walls of a room. `seconds` is how long it takes until it is quiet: 0.5 in a cellar, 4 in a cathedral. */
export const room = ({ seconds = 1.5, mix = 0.3 }: { seconds?: Value<number>; mix?: Value<number> } = {}): Effect => ({ kind: 'room', seconds, mix })
/** Fewer steps between loud and quiet, like an old computer: 4 bits are rough, 8 only a little. */
export const crush = (bits: Value<number> = 5): Effect => ({ kind: 'crush', bits })

export interface ChannelOptions {
  /** 0 to 1, for everything that goes through it. */
  volume?: number
  /** One after the other. */
  effects?: readonly Effect[]
  /** Goes on through another one. */
  through?: Channel
}

/** Sounds that belong together, with one volume and the same effects: music, voices, everything in a cave. */
export class Channel {
  readonly volume: Signal<number>
  readonly through: Channel | null
  private list: Signal<readonly Effect[]>
  constructor({ volume = 1, effects = [], through }: ChannelOptions = {}) {
    this.volume = signal(volume)
    this.list = signal(effects)
    this.through = through ?? null
  }
  /** Set it to have other ones from now on. To change only a number, use a signal in the effect. */
  get effects(): readonly Effect[] { return this.list.value }
  set effects(to: readonly Effect[]) { this.list.value = to }
}

/** Longest echo. */
export const MAX_ECHO = 5
export const limits = {
  hz: (v: number, rate: number) => Math.max(10, Math.min(rate / 2 - 1, v)),
  // A loop in a browser takes at least one block.
  seconds: (v: number, rate: number) => Math.max(128 / rate, Math.min(MAX_ECHO, v)),
  again: (v: number) => Math.max(0, Math.min(0.95, v)),
  bits: (v: number) => Math.max(1, Math.min(16, v)),
}

/** Works on blocks of left, right, left, right. */
export interface Process { run(block: Float32Array): void }

/** Works like the filters of Web Audio, without a peak. */
class Filter implements Process {
  private state = new Float64Array(8)
  private last = -1
  private c = new Float64Array(5)
  constructor(private effect: { kind: 'muffle' | 'thin'; hz: Value<number> }, private rate: number) {}
  run(block: Float32Array): void {
    const hz = limits.hz(valueOf(this.effect.hz), this.rate), { c, state: s } = this
    if (hz !== this.last) {
      this.last = hz
      const w = 2 * Math.PI * hz / this.rate, cos = Math.cos(w), alpha = Math.sin(w) / 2 / 10 ** (FLAT / 20), a = 1 + alpha
      const b = this.effect.kind === 'muffle' ? 1 - cos : 1 + cos
      c[0] = b / 2 / a; c[1] = (this.effect.kind === 'muffle' ? b : -b) / a; c[2] = c[0]; c[3] = -2 * cos / a; c[4] = (1 - alpha) / a
    }
    for (let side = 0; side < 2; side++) {
      const at = side * 4
      let x1 = s[at], x2 = s[at + 1], y1 = s[at + 2], y2 = s[at + 3]
      for (let i = side; i < block.length; i += 2) {
        const x = block[i], y = c[0] * x + c[1] * x1 + c[2] * x2 - c[3] * y1 - c[4] * y2
        x2 = x1; x1 = x; y2 = y1; y1 = y
        block[i] = y
      }
      // Numbers close to zero would be very slow.
      s[at] = x1; s[at + 1] = x2; s[at + 2] = Math.abs(y1) < 1e-20 ? 0 : y1; s[at + 3] = Math.abs(y2) < 1e-20 ? 0 : y2
    }
  }
}
/** Decibels at the edge, which is where nothing gets louder. */
export const FLAT = 20 * Math.log10(Math.SQRT1_2)

class Echo implements Process {
  private line: Float32Array
  private at = 0
  private delay = -1
  constructor(private effect: Extract<Effect, { kind: 'echo' }>, private rate: number) { this.line = new Float32Array(Math.ceil(rate * MAX_ECHO + 2) * 2) }
  run(block: Float32Array): void {
    const { line, effect, rate } = this, size = line.length / 2
    const again = limits.again(valueOf(effect.again)), mix = valueOf(effect.mix)
    const to = limits.seconds(valueOf(effect.seconds), rate) * rate
    let delay = this.delay < 0 ? to : this.delay
    // Slides to a new length, like a tape.
    const slide = (to - delay) / (block.length / 2)
    for (let i = 0; i < block.length; i += 2) {
      const back = this.at - delay + size, a = Math.floor(back), t = back - a, p = a % size * 2, q = (a + 1) % size * 2
      const l = line[p] + (line[q] - line[p]) * t, r = line[p + 1] + (line[q + 1] - line[p + 1]) * t
      line[this.at * 2] = quiet(block[i] + l * again)
      line[this.at * 2 + 1] = quiet(block[i + 1] + r * again)
      block[i] += l * mix
      block[i + 1] += r * mix
      this.at = (this.at + 1) % size
      delay += slide
    }
    this.delay = to
  }
}
const quiet = (v: number) => (v < 1e-15 && v > -1e-15 ? 0 : v)

/** Lengths in samples at 44,100 a second, without a common beat. After Schroeder, Moorer and "Freeverb". */
const COMBS = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617]
const PASSES = [556, 441, 341, 225]
const APART = 23
const DAMP = 0.2

class Room implements Process {
  private combs: { line: Float32Array; at: number; low: number; back: number }[][]
  private passes: { line: Float32Array; at: number }[][]
  private seconds = -1
  private level = 0
  /** `wet` leaves out the sound itself. */
  constructor(private effect: Extract<Effect, { kind: 'room' }>, private rate: number, private wet = false) {
    const long = (n: number, side: number) => new Float32Array(Math.round((n + side * APART) * rate / 44_100))
    this.combs = [0, 1].map((s) => COMBS.map((n) => ({ line: long(n, s), at: 0, low: 0, back: 0 })))
    this.passes = [0, 1].map((s) => PASSES.map((n) => ({ line: long(n, s), at: 0 })))
  }
  run(block: Float32Array): void {
    const seconds = Math.max(0.05, valueOf(this.effect.seconds)), mix = this.wet ? 1 : valueOf(this.effect.mix)
    if (seconds !== this.seconds) {
      this.seconds = seconds
      let power = 0
      // Each has lost 60 decibels after that time.
      for (const side of this.combs) for (const c of side) { c.back = 10 ** (-3 * c.line.length / this.rate / seconds); power += 1 / (1 - c.back ** 2) }
      // As loud as the sound itself, however long it takes.
      this.level = 1 / Math.sqrt(power / 2)
    }
    const { level } = this
    for (let i = 0; i < block.length; i += 2) {
      const x = (block[i] + block[i + 1]) / 2 * level
      for (let side = 0; side < 2; side++) {
        let sum = 0
        for (const c of this.combs[side]) {
          const y = c.line[c.at]
          sum += y
          c.low = quiet(y * (1 - DAMP) + c.low * DAMP)
          c.line[c.at] = x + c.low * c.back
          if (++c.at === c.line.length) c.at = 0
        }
        for (const p of this.passes[side]) {
          const y = p.line[p.at], out = y - sum * 0.5
          p.line[p.at] = quiet(sum + out * 0.5)
          if (++p.at === p.line.length) p.at = 0
          sum = out
        }
        block[i + side] = (this.wet ? 0 : block[i + side]) + sum * mix
      }
    }
  }
}
/** What a room makes out of a single click. That is all a browser needs to know about it. */
export function roomSound(seconds: number, rate: number): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const length = Math.ceil((Math.max(0.05, seconds) * 1.1 + 0.05) * rate), block = new Float32Array(length * 2)
  block[0] = block[1] = 1
  new Room({ kind: 'room', seconds, mix: 1 }, rate, true).run(block)
  const sides = [new Float32Array(length), new Float32Array(length)] as [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>]
  for (let i = 0; i < length; i++) { sides[0][i] = block[i * 2]; sides[1][i] = block[i * 2 + 1] }
  return sides
}

/** A step of `crush`. */
export const crushed = (x: number, bits: number): number => { const steps = 2 ** (bits - 1); return Math.round(Math.max(-1, Math.min(1, x)) * steps) / steps }
class Crush implements Process {
  constructor(private effect: Extract<Effect, { kind: 'crush' }>) {}
  run(block: Float32Array): void {
    const bits = limits.bits(valueOf(this.effect.bits))
    for (let i = 0; i < block.length; i++) block[i] = crushed(block[i], bits)
  }
}

export function processOf(effect: Effect, rate: number): Process {
  switch (effect.kind) {
    case 'muffle': case 'thin': return new Filter(effect, rate)
    case 'echo': return new Echo(effect, rate)
    case 'room': return new Room(effect, rate)
    case 'crush': return new Crush(effect)
  }
}
