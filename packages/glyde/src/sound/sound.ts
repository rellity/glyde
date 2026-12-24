import { effect, signal } from '../core/signal'
import { platform } from '../platform'

/** A sound: a file, or samples made by `synth`. */
export class Sound {
  channels: Float32Array[] | null = null
  rate = 44_100
  private loading: Promise<void> | null = null
  constructor(readonly url: string, private make: (() => Float32Array) | null = null) {}

  load(): Promise<void> {
    return (this.loading ??= (async () => {
      if (this.make) this.channels = [this.make()]
      else Object.assign(this, await platform().sound(this.url))
    })().catch((error) => {
      this.loading = null // so that it can be tried again
      throw error
    }))
  }
  get seconds(): number { return this.channels ? this.channels[0].length / this.rate : 0 }
}

/** A sound from a formula: `wave` gives the sample at `t` seconds, from -1 to 1. */
export function synth(seconds: number, wave: (t: number) => number): Sound {
  const sound: Sound = new Sound('', () => {
    const out = new Float32Array(Math.ceil(seconds * sound.rate))
    for (let i = 0; i < out.length; i++) out[i] = wave(i / sound.rate)
    return out
  })
  return sound
}

export interface PlayOptions {
  /** 0 to 1. */
  volume?: number
  /** 2 is an octave higher and twice as fast. */
  rate?: number
  /** -1 is left, 1 is right. */
  pan?: number
  loop?: boolean
  /** Go on when the scene changes. */
  keep?: boolean
}

/** One sound that is playing. */
export interface Voice {
  readonly done: boolean
  setVolume(volume: number): void
  /** Fade out over some seconds, then end. */
  stop(fade?: number): void
}

export interface SoundOut {
  play(sound: Sound, options: Required<PlayOptions>): Voice
  setVolume(volume: number): void
}

const SILENT: Voice = { done: true, setVolume() {}, stop() {} }

/** Plays sounds. Without a host it stays silent, so scenes with sound can still be tested. */
export class Audio {
  /** Volume of everything, 0 to 1. */
  readonly volume = signal(1)
  private voices = new Map<Voice, boolean>()
  constructor(private out: SoundOut | null = null) {
    if (out) effect(() => out.setVolume(this.volume.value))
  }

  play(sound: Sound, options: PlayOptions = {}): Voice {
    if (!this.out) return SILENT
    if (!sound.channels) throw new Error('This sound is not loaded. Put it in `assets`, or await its load().')
    for (const v of this.voices.keys()) if (v.done) this.voices.delete(v)
    const voice = this.out.play(sound, { volume: 1, rate: 1, pan: 0, loop: false, keep: false, ...options })
    this.voices.set(voice, options.keep ?? false)
    return voice
  }

  /** Stop what belongs to a scene. The game calls this when it ends. */
  endScene(): void {
    for (const [v, keep] of this.voices) if (!keep) { v.stop(0.25); this.voices.delete(v) }
  }
}
