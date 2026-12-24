// Every sound is made here from a formula, so the game needs no sound files.

import { synth, type Sound } from 'glyde'
import type { Skill } from './data'

const TAU = Math.PI * 2
const sine = (f: number, t: number) => Math.sin(TAU * f * t)
const triangle = (f: number, t: number) => 1 - 4 * Math.abs(((f * t) % 1) - 0.5)
const square = (f: number, t: number) => ((f * t) % 1 < 0.5 ? 1 : -1)
const noise = () => Math.random() * 2 - 1
/** Quick start, then dying away. */
const pluck = (t: number, decay: number) => (t < 0 ? 0 : Math.min(1, t * 200) * Math.exp(-t * decay))
const note = (n: number) => 440 * 2 ** ((n - 69) / 12)
/** Noise with less treble. `cut` from 0 (dull) to 1 (all of it). */
const soft = () => {
  let last = 0
  return (cut: number) => (last += (noise() - last) * cut)
}
/** The end fades, so that it does not click. */
const make = (seconds: number, wave: (t: number) => number): Sound => synth(seconds, (t) => wave(t) * Math.min(1, (seconds - t) * 50))
const chimes = (notes: number[], gap: number, decay: number, wave = sine): Sound =>
  make(notes.length * gap + 3 / decay, (t) => notes.reduce((sum, n, i) => sum + wave(note(n), t) * pluck(t - i * gap, decay), 0) * 0.35)

const wind = soft(), blade = soft(), rubble = soft(), boom = soft(), rise = soft(), storm = soft()

export const sounds = {
  pick: chimes([76, 83], 0.05, 22, triangle),
  hit: make(0.22, (t) => sine(150 * Math.exp(-t * 14) + 45, t) * pluck(t, 16) + noise() * pluck(t, 60) * 0.5),
  boom: make(1.1, (t) => sine(90 * Math.exp(-t * 5) + 32, t) * pluck(t, 3.5) + boom(0.12) * pluck(t, 5) * 1.4),
  riser: make(1.35, (t) => rise(0.05 + t * 0.4) * (t / 1.35) ** 2 * 0.7 + triangle(110 * 2 ** (t * 1.4), t) * t * 0.22),
  rise: make(1.6, (t) => [50, 57, 62, 65].reduce((s, n, i) => s + sine(note(n) * (1 + Math.sin(t * 30 + i) * 0.003), t), 0) * 0.2 * Math.sin(Math.PI * t / 1.6)),
  fanfare: chimes([67, 72, 76, 79, 76, 79, 84], 0.13, 4, triangle),
}

export const effects: Partial<Record<Skill['effect'], Sound>> = {
  slash: make(0.2, (t) => blade(0.25 + t * 3) * Math.sin(Math.PI * t / 0.2) * 0.9),
  bite: make(0.16, (t) => (square(190 - t * 700, t) * 0.4 + noise() * 0.3) * pluck(t, 24)),
  rock: make(0.6, (t) => rubble(0.1) * pluck(t, 7) * 2.4),
  fire: make(0.75, (t) => wind(0.14) * Math.sin(Math.PI * Math.min(1, t / 0.75)) * 1.6),
  inferno: make(1, (t) => wind(0.1) * Math.sin(Math.PI * t) * 2.2 + sine(55, t) * 0.3 * Math.sin(Math.PI * t)),
  meteor: make(1.3, (t) => sine(620 * Math.exp(-t * 1.6), t) * 0.16 * Math.sin(Math.PI * t / 1.3) + wind(0.08) * t * 1.5),
  ice: chimes([96, 91, 98, 93, 100], 0.07, 9),
  bolt: make(0.6, (t) => storm(0.7) * pluck(t, 9) * (0.5 + 0.5 * square(43, t)) + sine(60, t) * pluck(t, 8) * 0.5),
  holy: chimes([72, 76, 79, 84], 0.06, 5),
  dawn: chimes([60, 67, 72, 76, 79, 84, 88], 0.09, 3),
  heal: chimes([76, 79, 83, 88], 0.08, 7),
}

// Eight bars in D minor: a bass, a running melody, and drums.
const BEAT = 60 / 132
const BARS = [[38, 62, 65, 69], [38, 62, 65, 69], [34, 62, 65, 70], [36, 60, 64, 67], [38, 62, 65, 69], [41, 60, 65, 69], [43, 62, 67, 70], [33, 61, 64, 69]]
const LINE = [1, 2, 3, 2, 1, 3, 2, 3]
const LENGTH = BARS.length * 4 * BEAT
const hat = soft()
export const music = synth(LENGTH, (t) => {
  const half = t / (BEAT / 2)
  const step = Math.floor(half)
  const bar = BARS[Math.floor(step / 8) % BARS.length]
  const now = (half - step) * BEAT / 2
  // Notes end within their own step, so the loop has no seam.
  const gate = Math.min(1, (BEAT / 2 - now) * 80)
  const bass = triangle(note(bar[0]) * (step % 4 === 3 ? 2 : 1), t) * pluck(now, 5) * 0.5
  const lead = square(note(bar[LINE[step % 8]] + 12), t) * pluck(now, 9) * 0.13 + sine(note(bar[LINE[step % 8]]), t) * pluck(now, 6) * 0.2
  const kick = step % 4 === 0 ? sine(110 * Math.exp(-now * 22) + 40, now) * pluck(now, 13) * 0.8 : 0
  const snare = step % 4 === 2 ? noise() * pluck(now, 22) * 0.28 : 0
  const tick = (noise() - hat(0.5)) * pluck(now, 70) * 0.12
  return (bass + lead + kick + snare + tick) * gate * 0.8
})

export const allSounds = [music, ...Object.values(sounds), ...Object.values(effects)]
