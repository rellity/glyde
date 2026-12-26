import { Mixer } from '../sound/mixer'
import { Struct, type Pointer } from './ffi'
import { init, INIT, sdl } from './sdl'

const FRAMES = 441 // 10 ms
const QUEUE = 8
const FLOATS = 0x8120
const SPEAKERS = 0xffffffff, MICROPHONE = 0xfffffffe

const open = (device: number, channels: number, rate: number): Pointer | null => {
  if (!init(INIT.audio)) return null
  const stream = sdl().SDL_OpenAudioDeviceStream(device, new Struct(12).u32(0, FLOATS, channels, rate).bytes, null, null)
  if (stream) sdl().SDL_ResumeAudioStreamDevice(stream)
  return stream
}

/** Sends the mixer's output to the speakers in small pieces. */
export class Speaker extends Mixer {
  private stream: Pointer | null = null
  private floats = new Float32Array(FRAMES * 2)

  // A computer without speakers still has to run the game.
  open(): void { this.stream = open(SPEAKERS, 2, this.rate) }

  /** Queue what fits. Call it often. */
  pump(): void {
    if (!this.stream) return
    const piece = this.floats.byteLength
    for (let queued = sdl().SDL_GetAudioStreamQueued(this.stream); queued <= piece * (QUEUE - 1); queued += piece) {
      this.mix(this.floats)
      sdl().SDL_PutAudioStreamData(this.stream, this.floats, piece)
    }
  }

  close(): void {
    if (this.stream) sdl().SDL_DestroyAudioStream(this.stream)
    this.stream = null
  }
}

/** From the microphone. Null if there is none, or if the system does not allow it. */
export async function recordSound(seconds: number, stop?: AbortSignal): Promise<{ channels: Float32Array[]; rate: number } | null> {
  const rate = 44_100, samples = new Float32Array(Math.ceil(seconds * rate)), stream = open(MICROPHONE, 1, rate)
  if (!stream) return null
  const end = performance.now() + seconds * 1000 + 500
  let count = 0
  const take = () => { count += Math.max(0, sdl().SDL_GetAudioStreamData(stream, samples.subarray(count), (samples.length - count) * 4)) / 4 }
  while (count < samples.length && performance.now() < end && !stop?.aborted) { await new Promise((go) => setTimeout(go, 15)); if (count < samples.length) take() }
  sdl().SDL_DestroyAudioStream(stream)
  return count ? { channels: [samples.slice(0, count)], rate } : null
}
