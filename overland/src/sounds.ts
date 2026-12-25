import { synth, type Audio, type PlayOptions, type Sound } from 'glyde'
import { settings } from './store'

const TAU = Math.PI * 2
const sine = (f: number, t: number) => Math.sin(TAU * f * t)
const note = (n: number) => 440 * 2 ** ((n - 69) / 12)
const fall = (t: number, speed: number) => (t < 0 ? 0 : Math.min(1, t * 200) * Math.exp(-t * speed))
/** Noise without the sharp part. */
const soft = (cut: number) => { let last = 0; return () => (last += (Math.random() * 2 - 1 - last) * cut) }
const pluck = (n: number, t: number, speed: number) => (n ? (sine(note(n), t) + sine(note(n) * 2, t) * 0.5 * Math.exp(-t * 7) + sine(note(n) * 3, t) * 0.25 * Math.exp(-t * 14)) * fall(t, speed) : 0)
const tune = (notes: number[], every: number, speed: number, t: number) => notes.reduce((s, n, i) => (t >= i * every ? s + pluck(n, t - i * every, speed) : s), 0)
const low = soft(0.07), mid = soft(0.25), high = soft(0.7)

export const sounds = {
  // Four beats of a small motor. It repeats without a seam, because each wave fits into it.
  motor: synth(0.4, (t) => {
    const beat = (t * 20) % 1
    return (Math.exp(-beat * 5) * sine(60, t) * 0.5 + Math.max(-0.5, Math.min(0.5, sine(40, t) + sine(80, t) * 0.6 + sine(120, t) * 0.4)) * 0.4) * (0.85 + 0.15 * sine(5, t))
  }),
  thud: synth(0.22, (t) => sine(150 - t * 200, t) * fall(t, 26) * 0.5 + low() * fall(t, 28) * 1.4),
  knock: synth(0.14, (t) => sine(310, t) * fall(t, 55) * 0.3 + mid() * fall(t, 60) * 0.7),
  melon: synth(0.2, (t) => sine(180 - t * 280, t) * fall(t, 24) * 0.6),
  barrel: synth(0.4, (t) => (sine(196, t) + sine(311, t) * 0.6 + sine(523, t) * 0.3) * fall(t, 14) * 0.2),
  crack: synth(0.16, (t) => high() * (fall(t, 70) + fall(t - 0.03, 50) * 0.6) * 0.8),
  piano: synth(1.6, (t) => tune([48, 55, 61, 66], 0.015, 3, t) * 0.16),
  creak: synth(0.5, (t) => (sine(240 + 60 * sine(2.3, t), t) > 0.8 ? mid() : 0) * Math.sin(Math.min(1, t / 0.5) * Math.PI) * 0.8),
  snap: synth(0.4, (t) => high() * fall(t, 40) + low() * fall(t - 0.03, 14) * 2),
  splash: synth(0.9, (t) => mid() * fall(t, 6) * 1.2 + low() * fall(t, 5) * 1.5),
  star: synth(0.7, (t) => tune([76, 83], 0.07, 6, t) * 0.22),
  pay: synth(0.4, (t) => tune([88, 93], 0.05, 12, t) * 0.18),
  won: synth(1.8, (t) => tune([60, 64, 67, 72, 76], 0.11, 3, t) * 0.17),
  lost: synth(1.2, (t) => tune([60, 58, 55, 48], 0.16, 4, t) * 0.18),
  move: synth(0.06, (t) => sine(520, t) * fall(t, 60) * 0.25),
}

/** A banjo and a bass, going round. The end rings into the start. */
const loop = (notes: readonly number[], bass: readonly number[], beat: number) => synth(notes.length * beat, (t) => {
  let s = 0
  const i = Math.floor(t / beat)
  for (let k = 0; k < 7; k++) {
    const at = t - (i - k) * beat, n = notes[(i - k + notes.length) % notes.length], b = bass[(i - k + bass.length * 9) % bass.length]
    s += pluck(n, at, 5) * 0.11 + (b ? pluck(b, at, 3) * 0.2 : 0)
  }
  return s
})
export const music = {
  menu: loop([67, 0, 71, 74, 0, 71, 76, 74, 67, 0, 71, 74, 0, 79, 76, 74, 64, 0, 67, 71, 0, 67, 74, 71, 66, 0, 69, 74, 0, 69, 72, 69], [43, 0, 0, 0, 50, 0, 0, 0, 43, 0, 0, 0, 47, 0, 0, 0, 40, 0, 0, 0, 47, 0, 0, 0, 38, 0, 0, 0, 45, 0, 0, 0], 0.21),
  road: loop([62, 69, 74, 69, 78, 69, 74, 69, 62, 69, 74, 69, 78, 81, 74, 69, 67, 71, 74, 71, 79, 71, 74, 71, 69, 73, 76, 73, 79, 76, 73, 69], [38, 0, 0, 38, 45, 0, 0, 0, 38, 0, 0, 38, 45, 0, 42, 0, 43, 0, 0, 43, 50, 0, 0, 0, 45, 0, 0, 45, 40, 0, 45, 0], 0.15),
}
export const allSounds: Sound[] = [...Object.values(sounds), ...Object.values(music)]

export function sound(audio: Audio, name: keyof typeof sounds, options: PlayOptions = {}): void {
  const volume = settings.peek().sound * (options.volume ?? 1)
  if (volume > 0.01) audio.play(sounds[name], { ...options, volume })
}
export const playMusic = (audio: Audio, name: keyof typeof music): void => audio.music(music[name], { volume: settings.value.music * 0.7 })
