import { Channel, echo, muffle, room, signal, synth, type Audio, type PlayOptions, type Sound } from 'glyde'
import { settings } from './store'

const TAU = Math.PI * 2
const sine = (f: number, t: number) => Math.sin(TAU * f * t)
const note = (n: number) => 440 * 2 ** ((n - 69) / 12)
const fall = (t: number, speed: number) => (t < 0 ? 0 : Math.min(1, t * 250) * Math.exp(-t * speed))
const soft = (cut: number) => { let last = 0; return () => (last += (Math.random() * 2 - 1 - last) * cut) }
const low = soft(0.08), mid = soft(0.25)
const bell = (n: number, t: number, speed: number) => (sine(note(n), t) + 0.4 * sine(note(n) * 2.01, t) * Math.exp(-t * 9)) * fall(t, speed)
const tune = (notes: number[], every: number, speed: number, t: number) => notes.reduce((s, n, i) => s + (t >= i * every ? bell(n, t - i * every, speed) : 0), 0)
/** A bubble: a tone that quickly rises. */
const bubble = (f: number, t: number, speed: number) => Math.sin(TAU * f * (t + t * t * 4)) * fall(t, speed)

export const sounds = {
  splash: synth(0.6, (t) => mid() * fall(t, 9) * 1.3 + bubble(210, t, 14) * 0.5 + bubble(340, t - 0.06, 18) * 0.35 + bubble(520, t - 0.13, 22) * 0.25),
  dash: synth(0.3, (t) => mid() * Math.sin(Math.min(1, t / 0.3) * Math.PI) * 1.1),
  hit: synth(0.3, (t) => sine(190 - t * 320, t) * fall(t, 16) * 0.7 + mid() * fall(t, 40)),
  take: synth(0.35, (t) => tune([79, 86], 0.06, 12, t) * 0.25),
  inPipe: synth(0.4, (t) => Math.sin(TAU * (420 * t - 480 * t * t)) * fall(t, 6) * 0.35),
  outPipe: synth(0.4, (t) => Math.sin(TAU * (150 * t + 520 * t * t)) * fall(t, 7) * 0.4),
  tick: synth(0.12, (t) => sine(880, t) * fall(t, 40) * 0.3),
  go: synth(0.6, (t) => tune([72, 79], 0, 7, t) * 0.25),
  end: synth(1, (t) => tune([79, 76, 72], 0.12, 5, t) * 0.25 + low() * fall(t, 6)),
  won: synth(2, (t) => tune([60, 64, 67, 72, 67, 72, 76, 79], 0.11, 3.5, t) * 0.2),
  move: synth(0.06, (t) => sine(600, t) * fall(t, 60) * 0.25),
}

const loop = (lead: readonly number[], bass: readonly number[], beat: number) => synth(lead.length * beat, (t) => {
  let s = 0
  const i = Math.floor(t / beat), n = lead.length
  for (let k = 0; k < 5; k++) {
    const at = t - (i - k) * beat, a = lead[(i - k + n) % n], b = bass[(i - k + n) % bass.length]
    if (a) s += bell(a, at, 8) * 0.12
    if (b) s += (sine(note(b), at) + 0.3 * sine(note(b) * 3, at) * Math.exp(-at * 20)) * fall(at, 6) * 0.26
    // A drum on each fourth beat, and a hat between them.
    const place = (i - k + n) % 4
    if (place === 0) s += sine(110 - at * 260, at) * fall(at, 22) * 0.35
    if (place === 2) s += (Math.random() * 2 - 1) * fall(at, 70) * 0.09
  }
  return s
})
export const music = {
  menu: loop([72, 0, 76, 0, 79, 0, 76, 74, 0, 72, 0, 69, 0, 72, 74, 0, 72, 0, 76, 0, 81, 0, 79, 76, 0, 74, 0, 71, 0, 67, 71, 0], [48, 0, 0, 48, 0, 0, 55, 0, 45, 0, 0, 45, 0, 0, 52, 0, 41, 0, 0, 41, 0, 0, 48, 0, 43, 0, 0, 43, 0, 0, 47, 0], 0.17),
  round: loop([76, 0, 79, 76, 0, 74, 76, 0, 72, 0, 74, 72, 0, 69, 72, 0, 74, 0, 77, 74, 0, 72, 74, 0, 71, 74, 79, 0, 77, 74, 71, 0], [45, 0, 45, 0, 0, 45, 0, 52, 41, 0, 41, 0, 0, 41, 0, 48, 38, 0, 38, 0, 0, 38, 0, 45, 43, 0, 43, 0, 0, 43, 47, 50], 0.13),
}
export const allSounds: Sound[] = [...Object.values(sounds), ...Object.values(music)]

/** The music goes behind a door while the game is paused. */
export const closed = signal(20000)
const band = new Channel({ effects: [muffle(closed)] })
/** Every arena sounds like the place that it is. */
export const PLACES: Record<string, Channel> = {
  'The court': new Channel({ effects: [room({ seconds: 0.8, mix: 0.12 })] }),
  'The pipes': new Channel({ effects: [echo({ seconds: 0.19, again: 0.35, mix: 0.3 }), room({ seconds: 1.2, mix: 0.2 })] }),
  'The cellar': new Channel({ effects: [muffle(3500), room({ seconds: 2.6, mix: 0.4 })] }),
}
export function sound(audio: Audio, name: keyof typeof sounds, options: PlayOptions = {}): void {
  const volume = settings.peek().sound * (options.volume ?? 1)
  if (volume > 0.01) audio.play(sounds[name], { ...options, volume })
}
export const playMusic = (audio: Audio, name: keyof typeof music): void => audio.music(music[name], { volume: settings.value.music * 0.6, through: band })
