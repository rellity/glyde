import { effect, read, untrack } from '../core/signal'
import { crushed, FLAT, limits, MAX_ECHO, roomSound, type Channel, type Effect } from '../sound/effects'
import { SILENT, type Sound, type Sounding, type SoundOut, type Voice } from '../sound/sound'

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
  /** Everything goes through this one in the end. */
  private last: Channel | null = null
  private inputs = new WeakMap<Channel, GainNode>()
  open(main: Channel): void { this.last = main }
  private into(channel: Channel): GainNode {
    let input = this.inputs.get(channel)
    if (!input) {
      const next = channel.through ?? (channel === this.last ? null : this.last)
      this.inputs.set(channel, (input = channelNodes(this.context, channel, next ? this.into(next) : this.main)))
    }
    return input
  }

  play(sound: Sound, o: Sounding): Voice {
    const { context } = this
    // Until the player does something, the clock stands still. Music waits for that,
    // but effects would all go off at once.
    if (context.state !== 'running' && !o.loop && !sound.wave) return SILENT
    const gain = context.createGain()
    const pan = context.createStereoPanner()
    gain.gain.value = o.volume
    pan.pan.value = o.pan
    gain.connect(pan).connect(this.into(o.through ?? this.last!))
    const source = sound.wave ? new Made(context, sound.wave, o.rate, gain) : new Taken(context, this.bufferOf(sound), o, gain)
    let ending = false
    return {
      get done() { return source.done },
      get time() { return source.time },
      seek: (seconds) => { if (!ending) source.seek(Math.max(0, seconds)) },
      pause: () => { if (!ending) source.pause() },
      resume: () => { if (!ending) source.resume() },
      setVolume: (v: number, seconds = 0) => {
        if (ending) return
        const now = context.currentTime
        if (!seconds) { gain.gain.cancelScheduledValues(now); gain.gain.setTargetAtTime(v, now, 0.01); return }
        gain.gain.cancelScheduledValues(now)
        gain.gain.setValueAtTime(gain.gain.value, now)
        gain.gain.linearRampToValueAtTime(v, now + seconds)
      },
      setPan: (v: number) => { pan.pan.setTargetAtTime(v, context.currentTime, 0.01) },
      setRate: (v: number) => source.setRate(Math.max(0, v)),
      stop: (fade = 0.02) => {
        ending = true
        gain.gain.cancelScheduledValues(context.currentTime)
        gain.gain.setValueAtTime(gain.gain.value, context.currentTime)
        gain.gain.linearRampToValueAtTime(0, context.currentTime + fade)
        source.stop(fade)
      },
    }
  }

  private bufferOf(sound: Sound): AudioBuffer {
    let buffer = this.buffers.get(sound)
    if (!buffer) {
      const channels = sound.channels!
      buffer = this.context.createBuffer(channels.length, Math.max(1, channels[0].length), sound.rate)
      channels.forEach((c, i) => buffer!.copyToChannel(c as Float32Array<ArrayBuffer>, i))
      this.buffers.set(sound, buffer)
    }
    return buffer
  }

  dispose(): void { void this.context.close() }
}

/** What both kinds of sources can do. */
interface Source {
  readonly done: boolean
  readonly time: number
  seek(seconds: number): void
  pause(): void
  resume(): void
  setRate(rate: number): void
  stop(fade: number): void
}

/** Plays samples. A node of the browser plays only once and cannot stand still, so there is a new one after each pause. */
class Taken implements Source {
  done = false
  private node: AudioBufferSourceNode | null = null
  private gate: GainNode | null = null
  /** Where it was at `since`. */
  private from = 0
  private since = 0
  private rate: number
  constructor(private context: AudioContext, private buffer: AudioBuffer, private o: Sounding, private out: AudioNode) {
    this.rate = o.rate
    this.start(0, false)
  }
  private start(from: number, soft = true): void {
    const { context, buffer, o } = this, now = context.currentTime
    const node = (this.node = context.createBufferSource()), gate = (this.gate = context.createGain())
    node.buffer = buffer
    node.loop = o.loop
    node.playbackRate.value = this.rate
    if (soft) { gate.gain.setValueAtTime(0, now); gate.gain.linearRampToValueAtTime(1, now + SOFT) }
    node.connect(gate).connect(this.out)
    this.from = o.loop ? from % buffer.duration : from
    this.since = now
    node.start(0, this.from)
    node.onended = () => { if (this.node === node) { this.done = true; this.node = null } }
  }
  private end(): void {
    const { node, gate } = this, now = this.context.currentTime
    this.node = null
    gate?.gain.cancelScheduledValues(now)
    gate?.gain.setValueAtTime(gate.gain.value, now)
    gate?.gain.linearRampToValueAtTime(0, now + SOFT)
    node?.stop(now + SOFT)
  }
  get time(): number {
    const { buffer, o } = this
    const at = this.from + (this.node ? (this.context.currentTime - this.since) * this.rate : 0)
    return o.loop ? at % buffer.duration : Math.min(at, buffer.duration)
  }
  seek(seconds: number): void {
    if (this.done) return
    if (this.node) { this.end(); this.start(seconds) } else this.from = seconds
  }
  pause(): void { if (this.node) { this.from = this.time; this.end() } }
  resume(): void { if (!this.node && !this.done) this.start(this.from) }
  setRate(rate: number): void {
    this.from = this.time
    this.since = this.context.currentTime
    this.rate = rate
    this.node?.playbackRate.setTargetAtTime(rate, this.context.currentTime, 0.02)
  }
  stop(fade: number): void { if (this.node) this.node.stop(this.context.currentTime + fade); else this.done = true }
}
/** Seconds for the start and the end of a pause, or they would click. */
const SOFT = 0.006

/** Asks a formula for the next samples, a little ahead of time. */
class Made implements Source {
  done = false
  time = 0
  private next = 0
  private queued: AudioBufferSourceNode[] = []
  private clock: ReturnType<typeof setInterval> | null = null
  private until = Infinity
  constructor(private context: AudioContext, private wave: (t: number, dt: number) => number, private rate: number, private out: AudioNode) { this.resume() }
  private fill = (): void => {
    const { context } = this, { sampleRate, currentTime } = context
    // Fallen behind, or just started.
    if (this.next < currentTime + 0.01) this.next = Math.ceil((currentTime + 0.02) * sampleRate) / sampleRate
    while (this.next < currentTime + AHEAD && !this.done) {
      const buffer = context.createBuffer(1, PIECE, sampleRate), samples = buffer.getChannelData(0), dt = this.rate / sampleRate
      for (let i = 0; i < PIECE; i++, this.time += dt) samples[i] = this.wave(this.time, dt)
      const node = context.createBufferSource()
      node.buffer = buffer
      node.connect(this.out)
      node.start(this.next)
      this.queued.push(node)
      node.onended = () => { this.queued = this.queued.filter((n) => n !== node) }
      this.next += PIECE / sampleRate
      if (this.next > this.until) this.finish()
    }
  }
  private finish(): void { this.done = true; this.pause() }
  seek(seconds: number): void { this.time = seconds }
  pause(): void { if (this.clock) clearInterval(this.clock); this.clock = null }
  resume(): void {
    if (this.clock || this.done) return
    this.clock = setInterval(this.fill, 20)
    this.fill()
  }
  setRate(rate: number): void { this.rate = rate }
  stop(fade: number): void { this.until = this.context.currentTime + fade; if (!this.clock) this.done = true }
}
const PIECE = 512
/** So much is ready, so that a slow frame is not heard. */
const AHEAD = 0.09

/** The nodes for a channel. Returns the one to send sound into. */
export function channelNodes(context: BaseAudioContext, channel: Channel, out: AudioNode): GainNode {
  const input = context.createGain(), volume = context.createGain()
  volume.gain.value = channel.volume.peek()
  volume.connect(out)
  effect(() => { glide(volume.gain, channel.volume.value, context) })
  let old: AudioNode[] = []
  effect(() => {
    input.disconnect()
    for (const n of old) n.disconnect()
    old = []
    let at: AudioNode = input
    for (const e of channel.effects) at = nodesOf(context, e, at, old)
    at.connect(volume)
  })
  return input
}
/** Nothing to hear before it starts, so the first value comes at once. */
const glide = (param: AudioParam, to: number, context: BaseAudioContext) => {
  if (context.currentTime === 0) param.value = to
  else param.setTargetAtTime(to, context.currentTime, 0.01)
}

function nodesOf(context: BaseAudioContext, e: Effect, from: AudioNode, all: AudioNode[]): AudioNode {
  const keep = <T extends AudioNode>(n: T): T => { all.push(n); return n }
  const rate = context.sampleRate
  const follow = (param: AudioParam, value: () => number) => {
    param.value = untrack(value)
    effect(() => { glide(param, value(), context) })
  }
  switch (e.kind) {
    case 'muffle': case 'thin': {
      const f = keep(context.createBiquadFilter())
      f.type = e.kind === 'muffle' ? 'lowpass' : 'highpass'
      f.Q.value = FLAT
      follow(f.frequency, () => limits.hz(read(e.hz), rate))
      return from.connect(f)
    }
    case 'echo': {
      const out = keep(context.createGain()), delay = keep(context.createDelay(MAX_ECHO)), again = keep(context.createGain()), mix = keep(context.createGain())
      follow(delay.delayTime, () => limits.seconds(read(e.seconds), rate))
      follow(again.gain, () => limits.again(read(e.again)))
      follow(mix.gain, () => read(e.mix))
      from.connect(out)
      from.connect(delay)
      delay.connect(again).connect(delay)
      delay.connect(mix).connect(out)
      return out
    }
    case 'room': {
      const out = keep(context.createGain()), mix = keep(context.createGain()), walls = keep(context.createConvolver())
      walls.normalize = false
      // Both sides go in as one.
      walls.channelCount = 1
      walls.channelCountMode = 'explicit'
      effect(() => {
        const sides = roomSound(read(e.seconds), rate), buffer = context.createBuffer(2, sides[0].length, rate)
        sides.forEach((s, i) => buffer.copyToChannel(s, i))
        walls.buffer = buffer
      })
      follow(mix.gain, () => read(e.mix))
      from.connect(out)
      from.connect(walls).connect(mix).connect(out)
      return out
    }
    case 'crush': {
      const f = keep(context.createWaveShaper())
      effect(() => {
        const bits = limits.bits(read(e.bits))
        f.curve = Float32Array.from({ length: 65_537 }, (_, i) => crushed(i / 32_768 - 1, bits))
      })
      return from.connect(f)
    }
  }
}

/** From the microphone. Null if the player does not want that, or if there is none. */
export async function recordSound(seconds: number, stop?: AbortSignal): Promise<{ channels: Float32Array[]; rate: number } | null> {
  let stream: MediaStream
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }) } catch { return null }
  try {
    const recorder = new MediaRecorder(stream), parts: Blob[] = []
    recorder.ondataavailable = (e) => { parts.push(e.data) }
    const ended = new Promise<void>((resolve) => { recorder.onstop = () => resolve() })
    recorder.start()
    const end = () => { if (recorder.state !== 'inactive') recorder.stop() }
    const timer = setTimeout(end, seconds * 1000)
    if (stop?.aborted) end()
    else stop?.addEventListener('abort', end, { once: true })
    await ended
    clearTimeout(timer)
    return await decodeSound(await new Blob(parts, { type: recorder.mimeType }).arrayBuffer())
  } finally { for (const t of stream.getTracks()) t.stop() }
}
