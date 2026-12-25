// Mixes voices in software, for hosts whose system only takes finished samples.

import type { Channel, Effect, Process } from './effects'
import { processOf } from './effects'
import type { Sound, Sounding, SoundOut, Voice } from './sound'

class Playing implements Voice {
  at = 0
  done = false
  /** Volume right now, which follows `target` smoothly so that changes do not click. */
  level: number
  target: number
  step = 1 / 256
  ending = false
  pan: number
  /** How fast it plays, and how fast it did when the last samples were mixed. */
  speed: number
  before: number
  /** Loudness of both sides when the last samples were mixed. */
  gains: [number, number] | null = null
  private held = false
  /** Closes for a pause, and opens after it, so that neither clicks. */
  gate = 1
  constructor(readonly sound: Sound, readonly options: Sounding, readonly rate: number) {
    this.level = this.target = options.volume
    this.pan = options.pan
    this.speed = this.before = options.rate
  }
  setVolume(volume: number, seconds = 0): void {
    if (this.ending) return
    this.target = volume
    this.step = seconds > 0 ? Math.max(1e-9, Math.abs(volume - this.level) / (seconds * this.rate)) : 1 / 256
  }
  get time(): number { return this.at / (this.sound.wave ? 1 : this.sound.rate) }
  seek(seconds: number): void {
    const { sound } = this, to = Math.max(0, seconds)
    this.at = sound.wave ? to : this.options.loop ? to % sound.seconds * sound.rate : to * sound.rate
    this.gate = 0
  }
  pause(): void { this.held = true }
  resume(): void { this.held = false }
  get standing(): boolean { return this.held && this.gate === 0 }
  /** The gate one sample later. */
  open(): number { return (this.gate = this.held ? Math.max(0, this.gate - 1 / 256) : Math.min(1, this.gate + 1 / 256)) }
  setPan(pan: number): void { this.pan = pan }
  setRate(rate: number): void { this.speed = Math.max(0, rate) }
  stop(fade = 0.02): void {
    if (this.standing) { this.done = true; return }
    this.ending = true
    this.target = 0
    this.step = Math.max(this.level, 1e-6) / Math.max(1, fade * this.rate)
  }
}

/** One channel while it is heard. */
class Bus {
  readonly block: Float32Array
  private made: readonly Effect[] = []
  private processes: Process[] = []
  private volume: number
  /** Samples of silence. An echo has to end before nobody works on it any more. */
  private silent = 0
  constructor(readonly channel: Channel, readonly into: Bus | null, size: number, private rate: number) {
    this.block = new Float32Array(size)
    this.volume = channel.volume.peek()
  }
  finish(out: Float32Array | null): void {
    const { block, channel } = this, effects = channel.effects
    if (effects !== this.made) { this.made = effects; this.processes = effects.map((e) => processOf(e, this.rate)) }
    for (const p of this.processes) p.run(block)
    const volume = channel.volume.peek(), step = (volume - this.volume) / (block.length / 2)
    let v = this.volume, loudest = 0
    for (let i = 0; i < block.length; i += 2) {
      loudest = Math.max(loudest, block[i], -block[i])
      const l = block[i] * v, r = block[i + 1] * v
      if (out) { out[i] += l; out[i + 1] += r } else { block[i] = l; block[i + 1] = r }
      v += step
    }
    this.volume = volume
    this.silent = loudest > 1e-5 ? 0 : this.silent + block.length / 2
  }
  get asleep(): boolean { return this.silent > this.rate * 6 }
}

export class Mixer implements SoundOut {
  private voices: Playing[] = []
  /** Whatever goes into another one comes before it. */
  private buses: Bus[] = []
  private main: Channel | null = null
  constructor(readonly rate = 44_100) {}
  get playing(): number { return this.voices.length }

  open(main: Channel): void { this.main = main }

  play(sound: Sound, options: Sounding): Voice {
    const v = new Playing(sound, options, this.rate)
    this.voices.push(v)
    return v
  }

  private busOf(channel: Channel, size: number): Bus {
    const found = this.buses.find((b) => b.channel === channel)
    if (found) return found
    const next = channel.through ?? (channel === this.main ? null : this.main)
    const into = next && this.busOf(next, size), bus = new Bus(channel, into, size, this.rate)
    this.buses.splice(into ? this.buses.indexOf(into) : this.buses.length, 0, bus)
    return bus
  }

  /** Fill `out` with the next samples: left, right, left, right. */
  mix(out: Float32Array): void {
    out.fill(0)
    // The size of a block belongs to the speakers, so it stays the same.
    if (this.buses.length && this.buses[0].block.length !== out.length) this.buses = []
    for (const b of this.buses) b.block.fill(0)
    for (const v of this.voices) if (!v.standing && !v.done) this.add(v, v.options.through ? this.busOf(v.options.through, out.length).block : out)
    this.voices = this.voices.filter((v) => !v.done)
    for (const b of this.buses) b.finish(b.into ? b.into.block : out)
    if (this.buses.some((b) => b.asleep)) this.buses = this.buses.filter((b) => !b.asleep || this.voices.some((v) => v.options.through === b.channel) || this.buses.some((c) => c.into === b))
    // Bend loud peaks instead of cutting them off.
    for (let i = 0; i < out.length; i++) { const x = out[i]; if (x > 0.8 || x < -0.8) out[i] = Math.sign(x) * (0.8 + 0.2 * Math.tanh((Math.abs(x) - 0.8) / 0.2)) }
  }

  private add(v: Playing, out: Float32Array): void {
    const { channels, wave } = v.sound
    const left = channels?.[0] ?? NOTHING
    const right = channels?.[1] ?? left
    const { length } = left
    const scale = wave ? 1 / this.rate : v.sound.rate / this.rate
    let step = v.before * scale
    const faster = (v.speed - v.before) * scale / (out.length / 2)
    v.before = v.speed
    // Equal power, so that a sound does not get quieter in the middle.
    const angle = (v.pan + 1) * Math.PI / 4
    const toL = Math.cos(angle) * Math.SQRT2, toR = Math.sin(angle) * Math.SQRT2
    let [gl, gr] = v.gains ?? [toL, toR]
    // Not from one sample to the next, which would crackle.
    const stepL = (toL - gl) / (out.length / 2), stepR = (toR - gr) / (out.length / 2)
    v.gains = [toL, toR]
    for (let i = 0; i < out.length; i += 2) {
      if (!wave && v.at >= length) {
        if (!v.options.loop || !length) { v.done = true; break }
        v.at %= length
      }
      if (v.level !== v.target) v.level = v.level < v.target ? Math.min(v.target, v.level + v.step) : Math.max(v.target, v.level - v.step)
      if (v.ending && v.level === 0) { v.done = true; break }
      const loud = v.level * v.open()
      if (v.standing) break
      if (wave) {
        const y = wave(v.at, step) * loud
        out[i] += y * gl
        out[i + 1] += y * gr
      } else {
        const a = Math.floor(v.at), t = v.at - a
        const b = a + 1 < length ? a + 1 : v.options.loop ? 0 : a
        out[i] += (left[a] + (left[b] - left[a]) * t) * loud * gl
        out[i + 1] += (right[a] + (right[b] - right[a]) * t) * loud * gr
      }
      v.at += step
      step += faster
      gl += stepL
      gr += stepR
    }
  }
}
const NOTHING = new Float32Array(0)
