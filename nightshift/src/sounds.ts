import { synth, type Audio, type PlayOptions, type Sound } from 'glyde'
import { settings } from './store'

const TAU = Math.PI * 2
const sine = (f: number, t: number) => Math.sin(TAU * f * t)
const note = (n: number) => 440 * 2 ** ((n - 69) / 12)
const fall = (t: number, speed: number) => (t < 0 ? 0 : Math.min(1, t * 200) * Math.exp(-t * speed))
/** Noise without the sharp part. */
const soft = (cut: number) => { let last = 0; return () => (last += (Math.random() * 2 - 1 - last) * cut) }
/** A tune, one note after another. */
const tune = (notes: number[], every: number, speed: number, t: number) => notes.reduce((s, n, i) => (n && t >= i * every ? s + (sine(note(n), t) + sine(note(n) * 2, t) * 0.3) * fall(t - i * every, speed) : s), 0)

const thud = soft(0.08), air = soft(0.25), snap = soft(0.7)
export const sounds = {
  step: synth(0.12, (t) => thud() * fall(t, 45) * 2.4 + sine(95, t) * fall(t, 50) * 0.35),
  dash: synth(0.3, (t) => air() * Math.sin(Math.min(1, t / 0.3) * Math.PI) * 0.8),
  take: synth(0.7, (t) => tune([76, 81, 88], 0.07, 7, t) * 0.22),
  door: synth(1, (t) => tune([57, 64, 69, 76], 0.1, 4, t) * 0.17),
  hmm: synth(0.35, (t) => sine(note(57) + t * 260, t) * fall(t, 9) * 0.3),
  seen: synth(0.7, (t) => tune([75, 81], 0.06, 6, t) * 0.32),
  caught: synth(1.1, (t) => tune([64, 60, 57, 51], 0.14, 5, t) * 0.3),
  zap: synth(0.5, (t) => Math.sign(sine(160 - t * 120, t)) * fall(t, 9) * 0.16 + snap() * fall(t, 14) * 0.4),
  won: synth(1.9, (t) => tune([57, 61, 64, 69, 73, 76], 0.13, 3.2, t) * 0.17),
  move: synth(0.06, (t) => sine(620, t) * fall(t, 60) * 0.25),
}

/** A plucked bass on tiptoes. 0 is a rest. */
const BASS = [45, 0, 48, 0, 50, 51, 52, 0, 45, 0, 43, 0, 45, 0, 0, 0, 41, 0, 45, 0, 47, 48, 50, 0, 40, 0, 44, 0, 47, 0, 52, 0]
const LEAD = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 69, 0, 72, 71, 69, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 68, 0, 71, 0, 0, 0]
const walk = (beat: number, seconds: number, extra: (i: number, at: number) => number) => synth(beat * BASS.length, (t) => {
  const i = Math.min(BASS.length - 1, Math.floor(t / beat)), at = t - i * beat
  // Each note ends with its beat, so the loop has no seam.
  const end = Math.min(1, (beat - at) * 60)
  const pluck = (n: number, speed: number) => (n ? (sine(note(n), at) + sine(note(n) * 2, at) * 0.5 * Math.exp(-at * 12) + sine(note(n) * 3, at) * 0.2 * Math.exp(-at * 20)) * fall(at, speed) : 0)
  return (pluck(BASS[i], seconds) * 0.4 + pluck(LEAD[i], 7) * 0.13 + extra(i, at)) * end
})
export const music = {
  calm: walk(0.3, 6, (i, at) => (i % 8 === 4 ? snap() * fall(at, 60) * 0.35 : 0)),
  chase: walk(0.15, 9, (i, at) => (i % 2 ? snap() * fall(at, 80) * 0.22 : sine(120 - at * 500, at) * fall(at, 22) * 0.5) + Math.sign(sine(note(BASS[i & ~3] + 24), at)) * fall(at, 16) * 0.05),
}
export const allSounds: Sound[] = [...Object.values(music), ...Object.values(sounds)]

export function sound(audio: Audio, name: keyof typeof sounds, options: PlayOptions = {}): void {
  const volume = settings.peek().sound * (options.volume ?? 1)
  if (volume > 0) audio.play(sounds[name], { ...options, volume })
}
export const playMusic = (audio: Audio, name: keyof typeof music, fade?: number): void => audio.music(music[name], { volume: settings.peek().music, fade })
