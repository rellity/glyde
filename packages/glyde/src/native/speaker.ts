import { Mixer } from '../sound/mixer'
import { system, type Stream } from './system'

const FRAMES = 441 // 10 ms
const QUEUE = 8

/** Sends the mixer's output to the speakers in small pieces. */
export class Speaker extends Mixer {
  private stream: Stream | null = null
  private floats = new Float32Array(FRAMES * 2)

  // A computer without speakers still has to run the game.
  open(): void { this.stream = system().openSound(false, 2, this.rate) }

  /** Queue what fits. Call it often. */
  pump(): void {
    if (!this.stream) return
    const piece = this.floats.length
    for (let queued = system().queued(this.stream); queued <= piece * (QUEUE - 1); queued += piece) {
      this.mix(this.floats)
      system().play(this.stream, this.floats)
    }
  }

  close(): void {
    if (this.stream) system().closeSound(this.stream)
    this.stream = null
  }
}

/** From the microphone. Null if there is none, or if the system does not allow it. */
export async function recordSound(seconds: number, stop?: AbortSignal): Promise<{ channels: Float32Array[]; rate: number } | null> {
  const rate = 44_100, samples = new Float32Array(Math.ceil(seconds * rate)), stream = system().openSound(true, 1, rate)
  if (!stream) return null
  const end = performance.now() + seconds * 1000 + 500
  let count = 0
  const take = () => { count += system().heard(stream, samples.subarray(count)) }
  while (count < samples.length && performance.now() < end && !stop?.aborted) { await new Promise((go) => setTimeout(go, 15)); if (count < samples.length) take() }
  system().closeSound(stream)
  return count ? { channels: [samples.slice(0, count)], rate } : null
}
