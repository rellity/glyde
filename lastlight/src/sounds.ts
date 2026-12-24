import { effect, synth, type Audio, type PlayOptions, type Sound, type Voice } from 'glyde'
import { settings } from './store'

const TAU = Math.PI * 2
const sine = (f: number, t: number) => Math.sin(TAU * f * t)
const note = (n: number) => 440 * 2 ** ((n - 69) / 12)
const fall = (t: number, speed: number) => (t < 0 ? 0 : Math.min(1, t * 150) * Math.exp(-t * speed))
/** Noise without the sharp part. */
const soft = (cut: number) => { let last = 0; return () => (last += (Math.random() * 2 - 1 - last) * cut) }
const make = (seconds: number, wave: (t: number) => number) => synth(seconds, (t) => wave(t) * Math.min(1, (seconds - t) * 40))

const hiss = soft(0.35), wave = soft(0.05), rush = soft(0.12)
export const sounds = {
  move: make(0.07, (t) => sine(620, t) * fall(t, 60) * 0.35),
  pick: make(0.5, (t) => (sine(note(69), t) * fall(t, 9) + sine(note(76), t) * fall(t - 0.07, 8)) * 0.4),
  burn: make(0.45, (t) => hiss() * fall(t, 9) * 0.7 + sine(300 - t * 380, t) * fall(t, 12) * 0.3),
  hit: make(1.1, (t) => sine(70 * Math.exp(-t * 2) + 28, t) * fall(t, 4) + wave() * fall(t, 4) * 2.4),
  flare: make(1.3, (t) => rush() * fall(t, 3) * 1.8 + sine(180 + t * 500, t) * fall(t, 5) * 0.35),
  horn: make(2.6, (t) => [45, 52, 57].reduce((s, n, i) => s + sine(note(n), t) / (i + 1), 0) * 0.42 * Math.min(1, t * 4) * Math.min(1, (2.6 - t) * 1.2)),
  dawn: make(2.6, (t) => [69, 73, 76, 81].reduce((s, n, i) => s + sine(note(n), t) * fall(t - i * 0.16, 2), 0) * 0.26),
}

// Four slow chords, and a bell now and then. Each chord ends inside its own bar, so the loop has no seam.
const BAR = 4.2
const CHORDS = [[45, 52, 60, 64], [41, 53, 57, 60], [48, 55, 60, 64], [43, 50, 59, 62]]
const BELLS = [76, 72, 0, 79, 0, 74, 71, 0]
const music = synth(BAR * 4, (t) => {
  const bar = Math.floor(t / BAR) % 4, now = t % BAR
  const swell = Math.sin(Math.PI * now / BAR) ** 0.7
  const pad = CHORDS[bar].reduce((s, n, i) => s + sine(note(n), t) * (1 + 0.3 * sine(0.3 + i * 0.11, t)), 0) * 0.09 * swell
  const half = Math.floor(t / (BAR / 2)), at = t % (BAR / 2), bell = BELLS[half % 8]
  return pad + (bell ? (sine(note(bell), at) + sine(note(bell) * 2.76, at) * 0.25 * Math.exp(-at * 4)) * fall(at, 2.4) * Math.min(1, (BAR / 2 - at) * 20) * 0.13 : 0)
})

export const allSounds: Sound[] = [music, ...Object.values(sounds)]

let playing: Voice | null = null
effect(() => { const { music } = settings.value; playing?.setVolume(music) })
/** One piece for the whole game, which goes on from screen to screen. */
export function startMusic(audio: Audio): void {
  if (!playing || playing.done) playing = audio.play(music, { loop: true, keep: true, volume: settings.peek().music })
}
export function sound(audio: Audio, name: keyof typeof sounds, options: PlayOptions = {}): void {
  const volume = settings.peek().sound * (options.volume ?? 1)
  if (volume > 0) audio.play(sounds[name], { ...options, volume })
}
