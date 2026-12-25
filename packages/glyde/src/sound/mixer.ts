// Mixes voices in software, for hosts whose system only takes finished samples.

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
  setPan(pan: number): void { this.pan = pan }
  setRate(rate: number): void { this.speed = Math.max(0, rate) }
  stop(fade = 0.02): void {
    this.ending = true
    this.target = 0
    this.step = Math.max(this.level, 1e-6) / Math.max(1, fade * this.rate)
  }
}

export class Mixer implements SoundOut {
  private voices: Playing[] = []
  private volume = 1
  constructor(readonly rate = 44_100) {}
  get playing(): number { return this.voices.length }

  play(sound: Sound, options: Sounding): Voice {
    const v = new Playing(sound, options, this.rate)
    this.voices.push(v)
    return v
  }
  setVolume(volume: number): void { this.volume = volume }

  /** Fill `out` with the next samples: left, right, left, right. */
  mix(out: Float32Array): void {
    out.fill(0)
    for (const v of this.voices) {
      const { channels } = v.sound
      const left = channels![0]
      const right = channels![1] ?? left
      const { length } = left
      let step = v.before * v.sound.rate / this.rate
      const faster = (v.speed - v.before) * v.sound.rate / this.rate / (out.length / 2)
      v.before = v.speed
      // Equal power, so that a sound does not get quieter in the middle.
      const angle = (v.pan + 1) * Math.PI / 4
      const toL = Math.cos(angle) * Math.SQRT2 * this.volume, toR = Math.sin(angle) * Math.SQRT2 * this.volume
      let [gl, gr] = v.gains ?? [toL, toR]
      // Not from one sample to the next, which would crackle.
      const stepL = (toL - gl) / (out.length / 2), stepR = (toR - gr) / (out.length / 2)
      v.gains = [toL, toR]
      for (let i = 0; i < out.length; i += 2) {
        if (v.at >= length) {
          if (!v.options.loop || !length) { v.done = true; break }
          v.at %= length
        }
        if (v.level !== v.target) v.level = v.level < v.target ? Math.min(v.target, v.level + v.step) : Math.max(v.target, v.level - v.step)
        if (v.ending && v.level === 0) { v.done = true; break }
        const a = Math.floor(v.at), t = v.at - a
        const b = a + 1 < length ? a + 1 : v.options.loop ? 0 : a
        out[i] += (left[a] + (left[b] - left[a]) * t) * v.level * gl
        out[i + 1] += (right[a] + (right[b] - right[a]) * t) * v.level * gr
        v.at += step
        step += faster
        gl += stepL
        gr += stepR
      }
    }
    this.voices = this.voices.filter((v) => !v.done)
    // Bend loud peaks instead of cutting them off.
    for (let i = 0; i < out.length; i++) { const x = out[i]; if (x > 0.8 || x < -0.8) out[i] = Math.sign(x) * (0.8 + 0.2 * Math.tanh((Math.abs(x) - 0.8) / 0.2)) }
  }
}
