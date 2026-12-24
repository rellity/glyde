import { clip, noise, shader, Sheet, smoothstep, synth, mix } from 'glyde'
import spritesPng from '../art/sprites.png'
import tilesPng from '../art/tiles.png'

const size = { frameWidth: 16, frameHeight: 16 }
export const tiles = new Sheet(tilesPng, size)
export const sprites = new Sheet(spritesPng, size)

export const idle = clip([0, 1], 3), run = clip([2, 3, 4, 5], 14), jump = clip([6]), hurt = clip([7])
export const slide = clip([8, 9], 4), shine = clip([10, 11, 12, 11], 8), fire = clip([17, 18], 9)
export const FRAME = { crate: 13, spring: 14, sprung: 15, cold: 16 }

/** Two rows of hills. `value` is where the camera is, and the far row moves less. */
export const hills = shader(({ x, y, width, height, value }) => {
  const wide = width / height
  const sky = mix('#6fa9b8', '#f0d9b5', smoothstep(0.1, 0.75, y))
  const far = 0.52 + noise(x * wide * 3 + value * 0.0016, 1.5) * 0.2
  const near = 0.66 + noise(x * wide * 4 + value * 0.0042, 7.5) * 0.2
  const edge = 1.5 / height
  const back = mix(sky, mix('#86a9a8', '#b9bfa6', smoothstep(0.5, 1, y)), smoothstep(far - edge, far + edge, y))
  return mix(back, mix('#5b8587', '#86a08c', smoothstep(0.6, 1.1, y)), smoothstep(near - edge, near + edge, y))
})

const TAU = Math.PI * 2
/** A tone that slides from one height to another. */
const slip = (from: number, to: number, seconds: number, loud = 0.3) =>
  synth(seconds, (t) => Math.sin(TAU * (from * t + (to - from) * t * t / 2 / seconds)) * loud * (1 - t / seconds))
export const sounds = {
  jump: slip(260, 520, 0.14, 0.22),
  land: synth(0.08, (t) => (Math.random() * 2 - 1) * 0.18 * Math.exp(-t * 60)),
  spark: synth(0.28, (t) => Math.sin(TAU * (t < 0.07 ? 988 : 1319) * t) * 0.2 * Math.exp(-t * 9)),
  hurt: slip(420, 90, 0.35, 0.35),
  squash: slip(300, 120, 0.12, 0.35),
  spring: slip(180, 760, 0.25, 0.3),
  light: synth(0.6, (t) => (Math.sin(TAU * 392 * t) + Math.sin(TAU * 587 * t)) * 0.13 * Math.min(1, t * 20) * Math.exp(-t * 5)),
  won: synth(1.6, (t) => { const n = [392, 494, 587, 784][Math.min(3, Math.floor(t / 0.16))]; return (Math.sin(TAU * n * t) + Math.sin(TAU * n * 2 * t) * 0.3) * 0.22 * Math.exp(-Math.max(0, t - 0.48) * 3) }),
}
