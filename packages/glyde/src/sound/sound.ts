import { placeOf, present, type At } from '../thing'
import { platform } from '../platform'
import { Channel } from './effects'

/** A sound: a file, or samples made by `synth`. */
export class Sound {
  channels: Float32Array[] | null = null
  rate = 44_100
  private loading: Promise<void> | null = null
  /** For one without an end: it is asked for every sample while it plays. */
  wave: ((t: number, dt: number) => number) | null = null
  constructor(readonly url: string, private make: (() => Promise<Float32Array>) | null = null) {}

  load(): Promise<void> {
    return (this.loading ??= (async () => {
      if (this.wave) return
      if (this.make) this.channels = [await this.make()]
      else Object.assign(this, await platform().sound(this.url))
    })().catch((error) => {
      this.loading = null // so that it can be tried again
      throw error
    }))
  }
  get seconds(): number { return this.wave ? Infinity : this.channels ? this.channels[0].length / this.rate : 0 }
}

/**
 * A sound from a formula: `wave` gives the sample at `t` seconds, from -1 to 1.
 * `synth(Infinity, …)` never ends and is made while it plays, so it can use what changes in the game.
 * `dt` is the time from one sample to the next.
 */
export function synth(seconds: number, wave: (t: number, dt: number) => number): Sound {
  if (seconds === Infinity) return Object.assign(new Sound(''), { wave })
  const sound: Sound = new Sound('', () => making = making.catch(() => {}).then(async () => {
    const out = new Float32Array(Math.ceil(seconds * sound.rate))
    for (let i = 0; i < out.length; i++) {
      if (!(i & 255) && performance.now() > rest) {
        await new Promise((go) => setTimeout(go))
        rest = performance.now() + SLICE
      }
      out[i] = wave(i / sound.rate, 1 / sound.rate)
    }
    return out
  }))
  return sound
}
/** Music takes a second to work out, or several on a phone. The splash has to go on meanwhile, so it happens in between its frames. */
const SLICE = 10
let rest = 0
/** One after the other: together they would take a slice each. */
let making: Promise<Float32Array> = Promise.resolve(new Float32Array())

/**
 * Record from the microphone. `null` if there is none, or if the player does not allow it.
 * Browsers ask the player the first time. Give it the signal of an `AbortController` to stop earlier.
 */
export async function record(seconds: number, stop?: AbortSignal): Promise<Sound | null> {
  const taken = await platform().record(seconds, stop)
  return taken && Object.assign(new Sound(''), { ...taken, loading: Promise.resolve() })
}

/** What a platform needs to play a sound. */
export interface Sounding { volume: number; rate: number; pan: number; loop: boolean; through?: Channel }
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
  /** With the volume and the effects of this channel. */
  through?: Channel
  /** Where in the world it comes from. It gets quieter further away from the middle of the camera, comes from its side, and follows it if it moves. */
  at?: At | null
  /** From this far away it cannot be heard any more. For `at`. */
  reach?: number
}
export interface MusicOptions {
  volume?: number
  /** Seconds in which it takes over from the last one. */
  fade?: number
  through?: Channel
}

/** One sound that is playing. */
export interface Voice {
  readonly done: boolean
  /** Seconds from its start. In a loop they start again. */
  readonly time: number
  /** Go on from here. */
  seek(seconds: number): void
  pause(): void
  resume(): void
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
  /** Everything goes through this one in the end. */
  open(main: Channel): void
}

export const SILENT: Voice = { done: true, time: 0, seek() {}, pause() {}, resume() {}, setVolume() {}, setPan() {}, setRate() {}, stop() {} }

/** How loud something is, by how far away it is in parts of its reach. */
const loudness = (far: number) => Math.max(0, 1 - far) ** 2

/** Plays sounds. Without a host it stays silent, so scenes with sound can still be tested. */
export class Audio {
  /** What everything goes through. Give it `effects` to change the whole sound of the game, such as in a pause. */
  readonly main = new Channel()
  /** Volume of everything, 0 to 1. */
  readonly volume = this.main.volume
  private voices = new Map<Voice, { keep: boolean; through: Channel }>()
  private placed = new Set<Placed>()
  private theme: { sound: Sound; voice: Voice } | null = null
  /** Who hears what is `at` a place: the camera of the scene. */
  ear: { hear(x: number, y: number): { far: number; side: number } } = { hear: (x, y) => ({ far: Math.hypot(x, y), side: x }) }
  constructor(private out: SoundOut | null = null) {
    out?.open(this.main)
  }

  play(sound: Sound, options: PlayOptions = {}): Voice {
    if (!this.out) return SILENT
    if (!sound.channels && !sound.wave) throw new Error('This sound is not loaded. Put it in `assets`, or await its load().')
    for (const v of this.voices.keys()) if (v.done) this.voices.delete(v)
    const { volume = 1, rate = 1, pan = 0, loop = false, keep = false, at = null, reach = 400, through = this.main } = options
    let voice: Voice
    if (at) {
      const place = new Placed(at, reach, volume, pan)
      place.heard = place.hear(this.ear)
      place.voice = this.out.play(sound, { rate, loop, through, ...place.heard })
      this.placed.add(place)
      // What the game sets is how loud it is right next to it.
      voice = place
    } else voice = this.out.play(sound, { volume, rate, pan, loop, through })
    this.voices.set(voice, { keep, through })
    return voice
  }

  /**
   * Play this in the background, again and again, also in the next scenes. What
   * played before fades out meanwhile. The same one just goes on, so every scene
   * can say what it wants to hear. `null` for silence.
   */
  music(sound: Sound | null, { volume = 1, fade = 1, through }: MusicOptions = {}): void {
    const old = this.theme
    if (old && old.sound === sound && !old.voice.done) { old.voice.setVolume(volume, fade); return }
    old?.voice.stop(fade)
    this.theme = null
    if (!sound) return
    const voice = this.play(sound, { loop: true, keep: true, volume: old ? 0 : volume, through })
    if (old) voice.setVolume(volume, fade)
    this.theme = { sound, voice }
  }

  /** Everything that plays stands still, or only what goes through this channel, until `resume`. What starts later is heard. */
  pause(channel?: Channel): void { for (const v of this.within(channel)) v.pause() }
  resume(channel?: Channel): void { for (const v of this.within(channel)) v.resume() }
  private within(channel?: Channel): Voice[] {
    const inside = (c: Channel | null): boolean => c !== null && (c === channel || inside(c.through))
    return [...this.voices].filter(([, { through }]) => !channel || channel === this.main || inside(through)).map(([v]) => v)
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
    for (const [v, { keep }] of this.voices) if (!keep) { v.stop(0.25); this.voices.delete(v) }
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
  constructor(private at: At, private reach: number, private volume: number, private pan: number) {}
  get done(): boolean { return this.voice.done }
  get time(): number { return this.voice.time }
  seek(seconds: number): void { this.voice.seek(seconds) }
  pause(): void { this.voice.pause() }
  resume(): void { this.voice.resume() }
  setVolume(volume: number): void { this.volume = volume }
  setPan(pan: number): void { this.pan = pan }
  setRate(rate: number): void { this.voice.setRate(rate) }
  stop(fade?: number): void { this.ending = true; this.voice.stop(fade) }
  hear(ear: Audio['ear']): { volume: number; pan: number } {
    const { at } = this
    // After its thing is gone, it still comes from where that was.
    if (present(at)) { const place = placeOf(at); this.x = place.x; this.y = place.y }
    const { far, side } = ear.hear(this.x, this.y)
    const pan = Math.max(-0.9, Math.min(0.9, this.pan + side / this.reach * 1.5))
    return { volume: this.volume * loudness(far / this.reach), pan }
  }
}
