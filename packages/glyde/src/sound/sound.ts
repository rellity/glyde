import { worldPlace } from '../components'
import type { Entity } from '../ecs/world'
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

/** What a platform needs to play a sound. */
export interface Sounding { volume: number; rate: number; pan: number; loop: boolean }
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
  /** Where in the world it comes from. It gets quieter further away from the middle of the camera, comes from its side, and follows an entity. */
  at?: Entity | { x: number; y: number } | null
  /** From this far away it cannot be heard any more. For `at`. */
  reach?: number
}
export interface MusicOptions {
  volume?: number
  /** Seconds in which it takes over from the last one. */
  fade?: number
}

/** One sound that is playing. */
export interface Voice {
  readonly done: boolean
  /** At once, or slowly over some seconds. */
  setVolume(volume: number, seconds?: number): void
  /** -1 is left, 1 is right. */
  setPan(pan: number): void
  /** 2 is an octave higher. For an engine, or the wind. */
  setRate(rate: number): void
  /** Fade out over some seconds, then end. */
  stop(fade?: number): void
}

export interface SoundOut {
  play(sound: Sound, options: Sounding): Voice
  setVolume(volume: number): void
}

const SILENT: Voice = { done: true, setVolume() {}, setPan() {}, setRate() {}, stop() {} }

/** How loud something is, by how far away it is in parts of its reach. */
const loudness = (far: number) => Math.max(0, 1 - far) ** 2

/** Plays sounds. Without a host it stays silent, so scenes with sound can still be tested. */
export class Audio {
  /** Volume of everything, 0 to 1. */
  readonly volume = signal(1)
  private voices = new Map<Voice, boolean>()
  private placed = new Set<Placed>()
  private theme: { sound: Sound; voice: Voice } | null = null
  /** Who hears what is `at` a place: the camera of the scene. */
  ear: { hear(x: number, y: number): { far: number; side: number } } = { hear: (x, y) => ({ far: Math.hypot(x, y), side: x }) }
  constructor(private out: SoundOut | null = null) {
    if (out) effect(() => out.setVolume(this.volume.value))
  }

  play(sound: Sound, options: PlayOptions = {}): Voice {
    if (!this.out) return SILENT
    if (!sound.channels) throw new Error('This sound is not loaded. Put it in `assets`, or await its load().')
    for (const v of this.voices.keys()) if (v.done) this.voices.delete(v)
    const { volume = 1, rate = 1, pan = 0, loop = false, keep = false, at = null, reach = 400 } = options
    let voice: Voice
    if (at) {
      const place = new Placed(at, reach, volume, pan)
      place.heard = place.hear(this.ear)
      place.voice = this.out.play(sound, { rate, loop, ...place.heard })
      this.placed.add(place)
      // What the game sets is how loud it is right next to it.
      voice = place
    } else voice = this.out.play(sound, { volume, rate, pan, loop })
    this.voices.set(voice, keep)
    return voice
  }

  /**
   * Play this in the background, again and again, also in the next scenes. What
   * played before fades out meanwhile. The same one just goes on, so every scene
   * can say what it wants to hear. `null` for silence.
   */
  music(sound: Sound | null, { volume = 1, fade = 1 }: MusicOptions = {}): void {
    const old = this.theme
    if (old && old.sound === sound && !old.voice.done) { old.voice.setVolume(volume, fade); return }
    old?.voice.stop(fade)
    this.theme = null
    if (!sound) return
    const voice = this.play(sound, { loop: true, keep: true, volume: old ? 0 : volume })
    if (old) voice.setVolume(volume, fade)
    this.theme = { sound, voice }
  }

  /** Sounds with a place, and whoever hears them, have moved. The game calls this in every frame. */
  follow(): void {
    for (const p of this.placed) {
      if (p.done || p.ending) { this.placed.delete(p); continue }
      const { volume, pan } = p.hear(this.ear)
      if (volume !== p.heard.volume) p.voice.setVolume(volume)
      if (pan !== p.heard.pan) p.voice.setPan(pan)
      p.heard = { volume, pan }
    }
  }

  /** Stop what belongs to a scene. The game calls this when it ends. */
  endScene(): void {
    for (const [v, keep] of this.voices) if (!keep) { v.stop(0.25); this.voices.delete(v) }
  }
}

/** A voice that comes from somewhere in the world. */
class Placed implements Voice {
  voice: Voice = SILENT
  /** What the voice was told last. */
  heard = { volume: 0, pan: 0 }
  private x = 0
  private y = 0
  ending = false
  constructor(private at: Entity | { x: number; y: number }, private reach: number, private volume: number, private pan: number) {}
  get done(): boolean { return this.voice.done }
  setVolume(volume: number): void { this.volume = volume }
  setPan(pan: number): void { this.pan = pan }
  setRate(rate: number): void { this.voice.setRate(rate) }
  stop(fade?: number): void { this.ending = true; this.voice.stop(fade) }
  hear(ear: Audio['ear']): { volume: number; pan: number } {
    const { at } = this
    // After its entity is gone, it still comes from where that was.
    if (!('alive' in at)) { this.x = at.x; this.y = at.y } else if (at.alive) { const place = worldPlace(at); this.x = place.x; this.y = place.y }
    const { far, side } = ear.hear(this.x, this.y)
    const pan = Math.max(-0.9, Math.min(0.9, this.pan + side / this.reach * 1.5))
    return { volume: this.volume * loudness(far / this.reach), pan }
  }
}
