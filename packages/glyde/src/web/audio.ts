import type { Sound, Sounding, SoundOut, Voice } from '../sound/sound'

export async function decodeSound(bytes: ArrayBuffer): Promise<{ channels: Float32Array[]; rate: number }> {
  const buffer = await new OfflineAudioContext(1, 1, 44_100).decodeAudioData(bytes)
  return { channels: Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i)), rate: buffer.sampleRate }
}

export class BrowserSound implements SoundOut {
  readonly context = new AudioContext({ latencyHint: 'interactive' })
  private main = this.context.createGain()
  private buffers = new WeakMap<Sound, AudioBuffer>()
  constructor() { this.main.connect(this.context.destination) }

  private played = false
  unlock(): void { this.played = true; if (this.context.state === 'suspended') void this.context.resume() }
  /** Nobody is looking: stand still, and go on from there later. */
  setAway(away: boolean): void {
    if (away) void this.context.suspend()
    else if (this.played) void this.context.resume()
  }
  setVolume(volume: number): void { this.main.gain.setTargetAtTime(volume, this.context.currentTime, 0.01) }

  play(sound: Sound, o: Sounding): Voice {
    const { context } = this
    // Until the player does something, the clock stands still. Music waits for that,
    // but effects would all go off at once.
    if (context.state !== 'running' && !o.loop) return { done: true, setVolume() {}, setPan() {}, setRate() {}, stop() {} }
    let buffer = this.buffers.get(sound)
    if (!buffer) {
      const channels = sound.channels!
      buffer = context.createBuffer(channels.length, Math.max(1, channels[0].length), sound.rate)
      channels.forEach((c, i) => buffer!.copyToChannel(c as Float32Array<ArrayBuffer>, i))
      this.buffers.set(sound, buffer)
    }
    const source = context.createBufferSource()
    const gain = context.createGain()
    const pan = context.createStereoPanner()
    source.buffer = buffer
    source.loop = o.loop
    source.playbackRate.value = o.rate
    gain.gain.value = o.volume
    pan.pan.value = o.pan
    source.connect(gain).connect(pan).connect(this.main)
    source.start()
    let ending = false
    const voice = {
      done: false,
      setVolume: (v: number, seconds = 0) => {
        if (ending) return
        const now = context.currentTime
        if (!seconds) { gain.gain.cancelScheduledValues(now); gain.gain.setTargetAtTime(v, now, 0.01); return }
        gain.gain.cancelScheduledValues(now)
        gain.gain.setValueAtTime(gain.gain.value, now)
        gain.gain.linearRampToValueAtTime(v, now + seconds)
      },
      setPan: (v: number) => { pan.pan.setTargetAtTime(v, context.currentTime, 0.01) },
      setRate: (v: number) => { source.playbackRate.setTargetAtTime(Math.max(0, v), context.currentTime, 0.02) },
      stop: (fade = 0.02) => {
        ending = true
        gain.gain.cancelScheduledValues(context.currentTime)
        gain.gain.setValueAtTime(gain.gain.value, context.currentTime)
        gain.gain.linearRampToValueAtTime(0, context.currentTime + fade)
        source.stop(context.currentTime + fade)
      },
    }
    source.onended = () => { voice.done = true }
    return voice
  }

  dispose(): void { void this.context.close() }
}
