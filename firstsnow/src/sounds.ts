import { synth, type Audio, type PlayOptions, type Sound } from 'glyde'
import { settings } from './store'

const TAU = Math.PI * 2
const sine = (f: number, t: number) => Math.sin(TAU * f * t)
const note = (n: number) => 440 * 2 ** ((n - 69) / 12)
const fall = (t: number, speed: number) => (t < 0 ? 0 : Math.min(1, t * 200) * Math.exp(-t * speed))
/** Noise without the sharp part. */
const soft = (cut: number) => { let last = 0; return () => (last += (Math.random() * 2 - 1 - last) * cut) }
/** A plucked string. */
const pluck = (n: number, t: number, speed: number) => (n ? (sine(note(n), t) + sine(note(n) * 2, t) * 0.4 * Math.exp(-t * 6) + sine(note(n) * 3, t) * 0.18 * Math.exp(-t * 12)) * fall(t, speed) : 0)
const tune = (notes: number[], every: number, speed: number, t: number) => notes.reduce((s, n, i) => (t >= i * every ? s + pluck(n, t - i * every, speed) : s), 0)

const low = soft(0.07), mid = soft(0.25), high = soft(0.7)
export const sounds = {
  step: synth(0.13, (t) => mid() * fall(t, 38) * 0.9 + high() * fall(t - 0.03, 60) * 0.12),
  plank: synth(0.12, (t) => low() * fall(t, 40) * 2 + sine(130, t) * fall(t, 45) * 0.4),
  bend: synth(0.6, (t) => (Math.sin(TAU * (38 + t * 30) * t) > 0.86 ? mid() : 0) * Math.sin(Math.min(1, t / 0.6) * Math.PI) * 0.9),
  shot: synth(0.35, (t) => sine(150 - t * 160, t) * fall(t, 16) * 0.5 + high() * fall(t, 30) * 0.3 + mid() * fall(t - 0.05, 12) * 0.25),
  // The crack, and how it rolls through the valley.
  rifle: synth(2.2, (t) => Math.max(-1, Math.min(1, high() * fall(t, 34) * 2.6 + low() * fall(t, 9) * 5 + sine(62 - t * 14, t) * fall(t, 9) * 0.9)) * 0.8 + low() * (fall(t - 0.32, 5) + fall(t - 0.7, 3.4) * 0.7) * 1.3),
  shotgun: synth(1.8, (t) => Math.max(-1, Math.min(1, high() * fall(t, 20) * 2.2 + low() * fall(t, 7) * 6 + sine(48, t) * fall(t, 8)) ) * 0.8 + low() * fall(t - 0.35, 4) * 1.2),
  loaded: synth(0.2, (t) => high() * (fall(t, 90) + fall(t - 0.09, 70)) * 0.5 + sine(620, t) * fall(t - 0.09, 60) * 0.18),
  work: synth(0.34, (t) => high() * Math.sin(Math.min(1, t / 0.34) * Math.PI) * (0.5 + 0.5 * sine(24, t)) * 0.16 + mid() * fall(t - 0.2, 30) * 0.3),
  read: synth(0.5, (t) => tune([74, 79], 0.09, 8, t) * 0.18),
  roar: synth(1.3, (t) => { const k = Math.sin(Math.min(1, t / 1.3) * Math.PI); return (Math.sign(sine(58 + 12 * sine(5, t), t)) * 0.16 + low() * 2.2 * (0.6 + 0.4 * sine(27, t))) * k }),
  growl: synth(0.9, (t) => (Math.sign(sine(92 + 9 * sine(7, t), t)) * 0.1 + mid() * 0.35 * (0.5 + 0.5 * sine(31, t))) * Math.sin(Math.min(1, t / 0.9) * Math.PI)),
  howl: synth(3, (t) => { const k = Math.sin(Math.min(1, t / 3) * Math.PI), f = 300 + 170 * Math.min(1, t * 1.6) - Math.max(0, t - 1.8) * 60; return sine(f / 1, t) * k * 0.05 + sine(f * 2, t) * k * 0.015 }),
  quack: synth(0.5, (t) => { const u = t % 0.25; return Math.sign(sine(330 - u * 300, t)) * mid() * fall(u, 14) * 0.9 }),
  thud: synth(0.25, (t) => sine(170, t) * fall(t, 32) * 0.5 + low() * fall(t, 30) * 1.6),
  hit: synth(0.3, (t) => low() * fall(t, 22) * 2.4 + sine(90, t) * fall(t, 24) * 0.5),
  down: synth(0.9, (t) => low() * fall(t, 10) * 2 + tune([52, 59], 0.1, 5, t) * 0.25),
  rustle: synth(0.7, (t) => high() * (0.5 + 0.5 * sine(9, t)) * Math.sin(Math.min(1, t / 0.7) * Math.PI) * 0.35),
  hush: synth(0.3, (t) => high() * fall(t, 18) * 0.18),
  grunt: synth(0.5, (t) => Math.sign(sine(64 + 16 * sine(19, t), t)) * Math.sin(Math.min(1, t / 0.5) * Math.PI) * 0.22 + mid() * fall(t, 6) * 0.3),
  knock: synth(0.5, (t) => low() * fall(t, 11) * 3 + sine(70, t) * fall(t, 12) * 0.6),
  pick: synth(0.25, (t) => tune([64, 71], 0.05, 14, t) * 0.28),
  hang: synth(0.8, (t) => tune([55, 62, 67], 0.08, 6, t) * 0.25),
  find: synth(1.2, (t) => tune([62, 67, 71, 74], 0.1, 4, t) * 0.2),
  door: synth(0.4, (t) => (sine(210 + 90 * sine(3, t), t) > 0.7 ? mid() : 0) * 0.5 + low() * fall(t - 0.24, 30) * 2),
  click: synth(0.08, (t) => sine(900, t) * fall(t, 70) * 0.25),
  sleep: synth(2.2, (t) => tune([67, 64, 60, 55], 0.35, 2.2, t) * 0.2),
  won: synth(2.8, (t) => tune([55, 59, 62, 67, 71, 74, 79], 0.17, 2, t) * 0.17),
  move: synth(0.06, (t) => sine(520, t) * fall(t, 60) * 0.25),
}

/** A guitar at the fire, slow. 0 is a rest. The end rings into the start, so that nobody hears where it begins again. */
const loop = (notes: readonly number[], bass: readonly number[], beat: number, extra: (t: number) => number) => {
  const all = notes.length * beat
  return synth(all, (t) => {
    let s = 0
    const i = Math.floor(t / beat)
    for (let k = 0; k < 7; k++) {
      const n = notes[(i - k + notes.length) % notes.length], b = bass[(i - k + bass.length * 9) % bass.length], at = t - (i - k) * beat
      s += pluck(n, at, 1.9) * 0.15 + (b ? pluck(b, at, 1.4) * 0.2 : 0)
    }
    return s + extra(t) * Math.min(1, t * 2, (all - t) * 2)
  })
}
const wind = soft(0.02), cricket = (t: number) => (sine(1.3, t) > 0.3 && sine(17, t) > 0 ? sine(4200, t) * 0.006 : 0)
export const music = {
  day: loop([67, 0, 71, 0, 74, 0, 71, 69, 67, 0, 64, 0, 67, 0, 0, 0, 64, 0, 67, 0, 72, 0, 71, 67, 69, 0, 66, 0, 62, 0, 0, 0], [43, 0, 0, 0, 50, 0, 0, 0, 40, 0, 0, 0, 47, 0, 0, 0, 48, 0, 0, 0, 43, 0, 0, 0, 50, 0, 0, 0, 45, 0, 0, 0], 0.42, (t) => wind() * (0.5 + 0.3 * sine(0.15, t))),
  night: loop([0, 0, 64, 0, 0, 0, 67, 0, 0, 0, 71, 0, 0, 0, 0, 0, 0, 0, 62, 0, 0, 0, 66, 0, 0, 0, 59, 0, 0, 0, 0, 0], [40, 0, 0, 0, 0, 0, 0, 0, 36, 0, 0, 0, 0, 0, 0, 0, 43, 0, 0, 0, 0, 0, 0, 0, 38, 0, 0, 0, 0, 0, 0, 0], 0.5, (t) => wind() * 0.5 + cricket(t)),
}
export const allSounds: Sound[] = [...Object.values(music), ...Object.values(sounds)]

export function sound(audio: Audio, name: keyof typeof sounds, options: PlayOptions = {}): void {
  const volume = settings.peek().sound * (options.volume ?? 1)
  if (volume > 0) audio.play(sounds[name], { ...options, volume })
}
export const playMusic = (audio: Audio, name: keyof typeof music, seconds?: number): void => audio.music(music[name], { volume: settings.peek().music, fade: seconds })
