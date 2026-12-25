import { Mixer } from '../sound/mixer'
import { library, P, Struct, u32, type Pointer } from './ffi'

const FRAMES = 441 // 10 ms
const QUEUE = 8
const DONE = 1

/** Sends the mixer's output to the speakers in small pieces. */
export class WaveOut extends Mixer {
  private api = library('winmm.dll', {
    waveOutOpen: [[P, u32, P, P, P, u32], u32], waveOutPrepareHeader: [[P, P, u32], u32], waveOutWrite: [[P, P, u32], u32],
    waveOutReset: [[P], u32], waveOutClose: [[P], u32], timeBeginPeriod: [[u32], u32],
  })
  private device: Pointer | null = null
  private pieces: { header: Struct; samples: Int16Array }[] = []
  private floats = new Float32Array(FRAMES * 2)
  private next = 0

  open(): void {
    // Windows would otherwise wake us only every 16 ms.
    this.api.timeBeginPeriod(1)
    const format = new Struct(20)
    new DataView(format.bytes.buffer).setUint32(0, 1 | (2 << 16), true) // PCM, two channels
    format.u32(4, this.rate, this.rate * 4, 4 | (16 << 16))
    const out = new BigUint64Array(1)
    // A computer without speakers still has to run the game.
    if (this.api.waveOutOpen(out, 0xffffffff, format.bytes, null, null, 0) !== 0) return
    this.device = Number(out[0]) as Pointer
    for (let i = 0; i < QUEUE; i++) {
      const samples = new Int16Array(FRAMES * 2)
      const header = new Struct(48).ptr(0, samples).u32(8, samples.byteLength)
      this.api.waveOutPrepareHeader(this.device, header.bytes, 48)
      this.pieces.push({ header, samples })
    }
  }

  /** Queue what fits. Call it often. */
  pump(): void {
    if (!this.device) return
    for (let i = 0; i < QUEUE; i++) {
      const { header, samples } = this.pieces[this.next]
      const flags = header.getU32(24)
      const queued = (flags & 16) !== 0
      if (queued && !(flags & DONE)) return
      this.mix(this.floats)
      for (let s = 0; s < samples.length; s++) samples[s] = this.floats[s] * 32767
      this.api.waveOutWrite(this.device, header.bytes, 48)
      this.next = (this.next + 1) % QUEUE
    }
  }

  close(): void {
    if (!this.device) return
    this.api.waveOutReset(this.device)
    this.api.waveOutClose(this.device)
    this.device = null
  }
}

/** From the microphone. Null if there is none, or if Windows does not allow it. */
export async function recordSound(seconds: number, stop?: AbortSignal): Promise<{ channels: Float32Array[]; rate: number } | null> {
  const api = library('winmm.dll', {
    waveInOpen: [[P, u32, P, P, P, u32], u32], waveInPrepareHeader: [[P, P, u32], u32], waveInUnprepareHeader: [[P, P, u32], u32], waveInAddBuffer: [[P, P, u32], u32],
    waveInStart: [[P], u32], waveInReset: [[P], u32], waveInClose: [[P], u32],
  })
  const rate = 44_100, samples = new Int16Array(Math.ceil(seconds * rate)), format = new Struct(20), slot = new BigUint64Array(1)
  format.u32(0, 1 | (1 << 16), rate, rate * 2, 2 | (16 << 16))
  if (api.waveInOpen(slot, 0xffffffff, format.bytes, null, null, 0) !== 0) return null
  const device = Number(slot[0]) as Pointer
  const header = new Struct(48).ptr(0, samples).u32(8, samples.byteLength)
  api.waveInPrepareHeader(device, header.bytes, 48)
  api.waveInAddBuffer(device, header.bytes, 48)
  api.waveInStart(device)
  const end = performance.now() + seconds * 1000 + 500
  while (!(header.getU32(24) & DONE) && performance.now() < end && !stop?.aborted) await new Promise((go) => setTimeout(go, 15))
  api.waveInReset(device)
  const count = header.getU32(12) / 2
  api.waveInUnprepareHeader(device, header.bytes, 48)
  api.waveInClose(device)
  return count ? { channels: [Float32Array.from(samples.subarray(0, count), (v) => v / 32768)], rate } : null
}
