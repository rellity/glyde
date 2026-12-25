import { signal } from './core/signal'
import { platform, type Film } from './platform'
import { Sheet } from './gpu/sheet'
import type { Channel } from './sound/effects'
import { SILENT, Sound, type Audio, type Voice } from './sound/sound'

export interface VideoOptions {
  loop?: boolean
  /** 0 to 1. */
  volume?: number
  /** With the volume and the effects of this channel. */
  through?: Channel
}

/** Seconds that the sound may stand still before the pictures go on without it. */
const PATIENCE = 0.3

/** Those that play. The game moves them on in every frame, and draws as long as there are any. */
export const rolling = new Set<Video>()
/** Changes when one starts or jumps. A game where nothing moves is asleep, and has to hear of it. */
export const news = signal(0)

/**
 * A film. It is a picture like a `Sheet`, so sprites, `image()`, `Mesh` and `g.image` can show it, and it needs to be in the
 * `assets` of the scene. MP4 files with H.264 and AAC play everywhere. Its sound is taken out of the file while loading, about 20 MB
 * for a minute, so it is right for scenes in between and not for whole films.
 */
export class Video extends Sheet {
  /** Is it over? */
  done = false
  private film: Film | null = null
  private track: Sound | null = null
  private audio: Audio | null = null
  private voice: Voice = SILENT
  private heard = false
  private clock = 0
  /** What the sound said last, and for how long it has said the same. */
  private last = -1
  private stuck = 0
  private how: VideoOptions = {}
  private opening: Promise<void> | null = null

  constructor(url: string) { super(url, { smooth: true }) }

  override load(): Promise<void> {
    return (this.opening ??= (async () => {
      const film = await platform().film(this.url)
      this.film = film
      film.late = () => { this.version++; news.value = news.peek() + 1 }
      Object.assign(this, { width: film.width, height: film.height, pixels: film.pixels ?? null, source: film.source ?? null })
      if (film.sound) this.track = Object.assign(new Sound(''), { ...film.sound, loading: Promise.resolve() })
      this.version++
    })().catch((error) => { this.opening = null; throw error }))
  }

  /** How long it is. */
  get seconds(): number { return this.film?.seconds ?? 0 }
  /** Where it is, in seconds. */
  get time(): number { return this.clock }
  get playing(): boolean { return rolling.has(this) }

  /**
   * From the start, or from where it was paused. Without `audio` it is silent: `video.play(this.audio)`.
   * To stop it for a while, `pause` the video. `audio.pause()` only takes its sound away.
   */
  play(audio: Audio | null = null, options: VideoOptions = {}): void {
    if (!this.film) throw new Error('This video is not loaded. Put it in `assets`, or await its load().')
    this.voice.stop()
    if (this.done) this.clock = 0
    Object.assign(this, { audio, how: options, voice: SILENT, heard: false, done: false })
    rolling.add(this)
    news.value = news.peek() + 1
  }
  pause(): void {
    if (!rolling.delete(this)) return
    this.voice.stop()
    this.voice = SILENT
    this.heard = false
    this.film?.show(this.clock, false)
  }
  /** Go to this second. */
  seek(seconds: number): void {
    this.clock = Math.max(0, Math.min(seconds, this.seconds))
    this.done = false
    if (this.voice.done) this.heard = false
    else this.voice.seek(this.clock)
    if (this.film?.show(this.clock, this.playing)) this.version++
    news.value = news.peek() + 1
  }

  /** The game calls this in every frame. */
  advance(dt: number): void {
    const { film, track, audio } = this
    if (!film) return
    // Browsers are silent until the player does something. The pictures move anyway, and the sound joins them.
    if (track && audio && !this.heard && this.clock < track.seconds - 0.05) {
      this.voice = audio.play(track, { volume: this.how.volume, through: this.how.through })
      this.heard = this.voice !== SILENT
      if (this.heard && this.clock > 0) this.voice.seek(this.clock)
    }
    if (this.heard && !this.voice.done) {
      const { time } = this.voice
      // Ears notice more than eyes, so the pictures follow the sound. But a device that is slow to start, or gone, must not hold up the game.
      if (time !== this.last) {
        if (this.stuck > PATIENCE) this.voice.seek(this.clock += dt)
        else this.clock = time
        this.stuck = 0
        this.last = this.voice.time
      } else if ((this.stuck += dt) > PATIENCE) this.clock += dt
    } else this.clock += dt
    if (this.clock >= film.seconds) {
      this.voice.stop()
      this.voice = SILENT
      this.heard = false
      if (this.how.loop) this.clock = 0
      else { this.clock = film.seconds; this.done = true; rolling.delete(this) }
    }
    if (film.show(this.clock, !this.done)) this.version++
  }
}
