import { synth, type Audio, type PlayOptions, type Sound } from 'glyde'
import { settings } from './store'

const TAU = Math.PI * 2
const sine = (f: number, t: number) => Math.sin(TAU * f * t)
const note = (n: number) => 440 * 2 ** ((n - 69) / 12)
const fall = (t: number, speed: number) => (t < 0 ? 0 : Math.min(1, t * 200) * Math.exp(-t * speed))
const soft = (cut: number) => { let last = 0; return () => (last += (Math.random() * 2 - 1 - last) * cut) }
const low = soft(0.06), mid = soft(0.25), high = soft(0.75)

export const sounds = {
  move: synth(0.05, (t) => sine(430, t) * fall(t, 70) * 0.25),
  tap: synth(0.1, (t) => sine(240 - t * 500, t) * fall(t, 45) * 0.5 + mid() * fall(t, 80) * 0.4),
  take: synth(0.12, (t) => mid() * fall(t, 40) * 0.7 + sine(330, t) * fall(t, 50) * 0.2),
  deal: synth(0.6, (t) => (sine(note(76), t) * fall(t, 9) + sine(note(83), t) * fall(t - 0.09, 8)) * 0.22 + high() * (fall(t, 60) + fall(t - 0.06, 60)) * 0.3),
  no: synth(0.35, (t) => (sine(150, t) + sine(158, t)) * fall(t, 12) * 0.25),
  bell: synth(1.2, (t) => (sine(1240, t) + sine(1860, t) * 0.5 + sine(3110, t) * 0.25) * fall(t, 5) * 0.13),
  good: synth(1, (t) => [64, 67, 71, 76].reduce((s, n, i) => s + sine(note(n), t) * fall(t - i * 0.08, 5), 0) * 0.17),
  bad: synth(1, (t) => [55, 51, 46].reduce((s, n, i) => s + sine(note(n), t) * fall(t - i * 0.14, 5), 0) * 0.22),
  solder: synth(0.3, (t) => high() * fall(t, 14) * 0.35),
  spark: synth(0.25, (t) => high() * (t * 60 % 1 < 0.5 ? 1 : 0.2) * fall(t, 14) * 0.7),
  screw: synth(0.08, (t) => sine(900 + 300 * sine(40, t), t) * fall(t, 50) * 0.12 + mid() * fall(t, 60) * 0.3),
  snap: synth(0.35, (t) => high() * fall(t, 45) + low() * fall(t - 0.02, 16) * 2),
  hammer: synth(0.6, (t) => (sine(1180, t) * 0.5 + sine(2790, t) * 0.4 + sine(640, t) * 0.4) * fall(t, 12) * 0.28 + low() * fall(t, 30) * 2),
  hiss: synth(1, (t) => high() * fall(t, 4) * 0.6),
  pour: synth(0.12, (t) => high() * Math.sin(Math.PI * t / 0.12) * 0.12),
  stitch: synth(0.07, (t) => mid() * fall(t, 60) * 0.6),
  sizzle: synth(0.8, (t) => high() * fall(t, 5) * (0.5 + 0.5 * Math.random()) * 0.5),
  bubble: synth(0.14, (t) => sine(300 + t * 2200, t) * fall(t, 28) * 0.18),
  step: synth(0.09, (t) => low() * fall(t, 40) * 2.2),
  rummage: synth(0.3, (t) => mid() * (0.5 + 0.5 * sine(17, t)) * Math.sin(Math.PI * t / 0.3) * 0.5),
  click: synth(0.02, (t) => high() * fall(t, 300) * 0.9),
  growl: synth(1.1, (t) => (sine(72 + 6 * sine(23, t), t) + low() * 3) * (0.6 + 0.4 * sine(27, t)) * Math.sin(Math.PI * t / 1.1) * 0.4),
  hurt: synth(0.4, (t) => sine(120 - t * 120, t) * fall(t, 14) * 0.7 + mid() * fall(t, 25) * 0.6),
  sleep: synth(2.4, (t) => [40, 47, 52, 55].reduce((s, n, i) => s + sine(note(n), t) * fall(t - i * 0.2, 1.8), 0) * 0.2),
  won: synth(3, (t) => [52, 59, 64, 68, 71, 76].reduce((s, n, i) => s + sine(note(n), t) * fall(t - i * 0.16, 1.6), 0) * 0.15 + low() * Math.min(1, t) * Math.exp(-t) * 0.8),
}

/** A tired bass, a few notes on something like a vibraphone, and the hum of the ventilation. Both ends fit together. */
const loop = (notes: readonly number[], bass: readonly number[], beat: number, air: number) => {
  const wind = soft(0.02), long = notes.length * beat
  return synth(long, (t) => {
    let s = wind() * air * (0.7 + 0.3 * Math.cos(TAU * t / long * 2)) + sine(Math.round(50 * long) / long, t) * 0.012
    const i = Math.floor(t / beat)
    for (let k = 0; k < 9; k++) {
      const at = t - (i - k) * beat, n = notes[(i - k + notes.length) % notes.length], b = bass[(i - k + bass.length * 9) % bass.length]
      if (n) s += (sine(note(n), at) + sine(note(n) * 4, at) * 0.18 * Math.exp(-at * 9)) * fall(at, 2.6) * (1 + 0.25 * sine(4.6, at)) * 0.085
      if (b) s += (sine(note(b), at) + sine(note(b) * 2, at) * 0.4 * Math.exp(-at * 5)) * fall(at, 2) * 0.17
    }
    return s
  })
}
export const music = {
  below: loop([64, 0, 0, 67, 0, 71, 0, 0, 69, 0, 0, 0, 0, 0, 67, 0, 64, 0, 0, 62, 0, 59, 0, 0, 60, 0, 0, 0, 0, 0, 0, 0], [40, 0, 0, 0, 47, 0, 0, 0, 45, 0, 0, 0, 52, 0, 0, 50, 36, 0, 0, 0, 43, 0, 0, 0, 45, 0, 0, 0, 47, 0, 46, 0], 0.32, 0.5),
  above: loop([0, 0, 0, 0, 63, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 58, 0, 0, 0, 0, 0, 62, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [31, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 30, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 0.42, 2.6),
}
export const allSounds: Sound[] = [...Object.values(sounds), ...Object.values(music)]

export function sound(audio: Audio, name: keyof typeof sounds, options: PlayOptions = {}): void {
  const volume = settings.peek().sound * (options.volume ?? 1)
  if (volume > 0.01) audio.play(sounds[name], { ...options, volume })
}
export const playMusic = (audio: Audio, name: keyof typeof music): void => audio.music(music[name], { volume: settings.value.music * 0.8 })
