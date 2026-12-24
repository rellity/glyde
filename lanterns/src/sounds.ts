import { synth } from 'glyde'

const TAU = Math.PI * 2
const soft = (cut: number) => { let last = 0; return () => (last += (Math.random() * 2 - 1 - last) * cut) }
const fall = (t: number, speed: number) => (t < 0 ? 0 : Math.min(1, t * 200) * Math.exp(-t * speed))
const bell = (f: number, t: number) => (t < 0 ? 0 : (Math.sin(TAU * f * t) + Math.sin(TAU * f * 2.76 * t) * 0.3 * Math.exp(-t * 4)) * fall(t, 2.2))
const low = soft(0.02), mid = soft(0.3), high = soft(0.75)
const LONG = 8
export const sounds = {
  step: synth(0.16, (t) => (mid() * 0.8 + high() * 0.35) * fall(t, 26) * (0.6 + 0.4 * Math.sin(t * 700)) * 0.6),
  land: synth(0.25, (t) => mid() * fall(t, 18) * 1.2),
  light: synth(2.4, (t) => (bell(523, t) + bell(659, t - 0.14) + bell(784, t - 0.28)) * 0.13 + high() * fall(t, 9) * 0.12),
  dawn: synth(5, (t) => [262, 330, 392, 523, 659, 784].reduce((s, f, i) => s + bell(f, t - i * 0.3), 0) * 0.1),
  // It has to end as it begins, because it goes round.
  wind: synth(LONG, (t) => low() * (1.4 + Math.sin(t / LONG * TAU) + 0.5 * Math.sin(t / LONG * TAU * 3)) * 0.9),
}
