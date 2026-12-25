import { beforeAll, describe, expect, test } from 'bun:test'
import { Audio, Channel, crush, echo, muffle, room, signal, synth, thin } from '../packages/glyde/src'
import { lookAtMp3 } from '../packages/glyde/src/native/mp3'
import { Mixer } from '../packages/glyde/src/sound/mixer'
import { readVorbis } from '../packages/glyde/src/sound/vorbis'

const RATE = 44_100
const ones = synth(0.1, () => 0.5), hum = synth(4, (t) => Math.sin(t * 440 * Math.PI * 2) * 0.5), hiss = synth(1, (t) => ((Math.sin(t * 91_234.7) * 43_758.5) % 1) * 0.5)
beforeAll(async () => { await Promise.all([ones, hum, hiss].map((s) => s.load())) })
const setup = () => {
  const mixer = new Mixer(RATE), audio = new Audio(mixer), block = new Float32Array(882)
  /** Everything that is heard in this time. */
  const hear = (seconds: number) => {
    const all: number[] = []
    for (let i = 0; i < Math.round(seconds * 100); i++) { mixer.mix(block); for (let j = 0; j < 882; j += 2) all.push(block[j]) }
    return all
  }
  return { mixer, audio, hear }
}
const size = (a: number[]) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length)

describe('channels', () => {
  test('have a volume for all that goes through, also through each other', () => {
    const { audio, hear } = setup(), all = new Channel({ volume: 0.5 }), music = new Channel({ through: all })
    audio.play(hum, { through: music })
    const loud = size(hear(0.1))
    expect(loud).toBeCloseTo(0.5 / Math.SQRT2 / 2, 2)
    music.volume.value = 0.5
    hear(0.02)
    expect(size(hear(0.1))).toBeCloseTo(loud / 2, 2)
    audio.volume.value = 0
    hear(0.02)
    expect(size(hear(0.1))).toBe(0)
  })
  test('an effect works on one channel, and on everything in `main`', () => {
    const { audio, hear } = setup(), wall = new Channel({ effects: [muffle(100)] })
    const v = audio.play(hum, { through: wall })
    hear(0.1)
    expect(size(hear(0.1))).toBeLessThan(0.03)
    v.stop()
    hear(0.1)
    audio.play(hum)
    expect(size(hear(0.1))).toBeGreaterThan(0.3)
    audio.main.effects = [muffle(100)]
    hear(0.1)
    expect(size(hear(0.1))).toBeLessThan(0.03)
    audio.main.effects = []
    hear(0.05)
    expect(size(hear(0.1))).toBeGreaterThan(0.3)
  })
  test('a setting can be a signal', () => {
    const { audio, hear } = setup(), hz = signal(10_000), door = new Channel({ effects: [muffle(hz)] })
    audio.play(hum, { through: door })
    expect(size(hear(0.1))).toBeGreaterThan(0.3)
    hz.value = 60
    hear(0.1)
    expect(size(hear(0.1))).toBeLessThan(0.02)
  })
  test('pause and go on, one or all', () => {
    const { audio, hear } = setup(), voices = new Channel()
    const a = audio.play(hum, { through: voices }), b = audio.play(hum)
    hear(0.1)
    audio.pause(voices)
    hear(0.1)
    const at = a.time
    hear(0.1)
    expect([a.time === at, b.time > 0.29]).toEqual([true, true])
    audio.pause()
    hear(0.05)
    expect(size(hear(0.1))).toBe(0)
    audio.resume()
    hear(0.1)
    expect(a.time).toBeCloseTo(at + 0.1, 1)
  })
})

describe('effects', () => {
  test('low and high', () => {
    for (const [effect, low, high] of [[muffle(900), 1, 0], [thin(900), 0, 1]] as const) {
      const { audio, hear } = setup(), c = new Channel({ effects: [effect] })
      const tone = (hz: number) => { const v = audio.play(synth(Infinity, (t) => Math.sin(t * hz * Math.PI * 2) * 0.5), { through: c }); hear(0.1); const s = size(hear(0.2)) * Math.SQRT2 * 2; v.stop(); hear(0.1); return s }
      expect(tone(60)).toBeCloseTo(low, 1)
      expect(tone(12_000)).toBeCloseTo(high, 1)
    }
  })
  test('an echo comes again, quieter each time, and then the mixer rests', () => {
    const { audio, hear } = setup(), click = synth(0.001, () => 0.5), c = new Channel({ effects: [echo({ seconds: 0.1, again: 0.5, mix: 1 })] })
    void click.load()
    return click.load().then(() => {
      audio.play(click, { through: c })
      const all = hear(0.45), peak = (s: number) => Math.max(...all.slice(s * RATE - 100, s * RATE + 200))
      expect([peak(0.1), peak(0.2), peak(0.3), peak(0.25)].map((v) => +v.toFixed(3))).toEqual([0.5, 0.25, 0.125, 0])
    })
  })
  test('a room gets quiet in its time, however large', () => {
    for (const seconds of [0.4, 2]) {
      const { audio, hear } = setup(), c = new Channel({ effects: [room({ seconds, mix: 1 })] })
      const v = audio.play(hiss, { through: c, loop: true })
      hear(seconds)
      const dry = 0.29, wet = size(hear(0.3))
      expect(wet / dry).toBeGreaterThan(0.8); expect(wet / dry).toBeLessThan(2)
      v.stop()
      hear(seconds)
      // 60 decibels, about.
      expect(size(hear(0.1)) / wet).toBeLessThan(0.004)
    }
  })
  test('few bits', () => {
    const { audio, hear } = setup()
    audio.play(hum, { through: new Channel({ effects: [crush(3)] }) })
    hear(0.02)
    expect(new Set(hear(0.1).map((v) => +v.toFixed(3))).size).toBe(5)
  })
})

describe('one voice', () => {
  test('knows its time, and can be anywhere in it', () => {
    const { audio, hear } = setup(), v = audio.play(hum)
    hear(0.5)
    expect(v.time).toBeCloseTo(0.5, 2)
    v.setRate(2); hear(0.5)
    expect(v.time).toBeCloseTo(1.5, 1)
    v.seek(3.9); hear(0.2)
    expect(v.done).toBe(true)
    const loop = audio.play(hum, { loop: true })
    loop.seek(5)
    hear(0.1)
    expect(loop.time).toBeCloseTo(1.1, 2)
  })
  test('neither a pause nor its end clicks', () => {
    const { audio, hear } = setup(), v = audio.play(synth(Infinity, () => 0.5))
    const all = hear(0.05); v.pause(); all.push(...hear(0.05)); v.resume(); all.push(...hear(0.05)); v.stop(); all.push(...hear(0.05))
    let jump = 0
    for (let i = 1; i < all.length; i++) jump = Math.max(jump, Math.abs(all[i] - all[i - 1]))
    expect(jump).toBeLessThan(0.005)
    expect([v.done, all.at(-1)]).toEqual([true, 0])
  })
  test('an endless one is made while it plays', () => {
    const { audio, hear } = setup()
    let level = 0.1
    const engine = synth(Infinity, () => level)
    expect(engine.seconds).toBe(Infinity)
    const v = audio.play(engine)
    expect(hear(0.05).at(-1)).toBeCloseTo(0.1)
    level = 0.4
    expect(hear(0.05).at(-1)).toBeCloseTo(0.4)
    v.setRate(3); hear(0.01)
    const at = v.time; hear(0.1)
    expect(v.time - at).toBeCloseTo(0.3, 2)
  })
  test('nothing works on silence', () => {
    const { audio, mixer, hear } = setup()
    audio.play(ones, { through: new Channel({ effects: [room()] }) })
    hear(0.1)
    expect((mixer as unknown as { buses: unknown[] }).buses.length).toBe(2)
    hear(9)
    expect((mixer as unknown as { buses: unknown[] }).buses.length).toBe(0)
  })
})

describe('files', () => {
  const file = (name: string) => Bun.file(`tests/sound/src/${name}`).bytes()
  test('OGG', async () => {
    const { channels, rate } = await readVorbis(await file('tone.ogg'))
    expect([channels.length, channels[0].length, rate]).toEqual([2, RATE, RATE])
    // The right side is a plain tone.
    let off = 0
    for (let i = 1000; i < 43_000; i++) off = Math.max(off, Math.abs(channels[1][i] - 0.4 * Math.sin(2 * Math.PI * 330 * i / RATE)))
    expect(off).toBeLessThan(0.02)
  })
  test('a broken OGG file says so, and one that is cut off still gives something', async () => {
    const good = await file('tone.ogg')
    expect(readVorbis(new Uint8Array(100))).rejects.toThrow('This OGG file is broken')
    expect(readVorbis(good.slice(0, 58))).rejects.toThrow('This OGG file is broken')
    for (let i = 5000; i < 9000; i += 3) good[i] ^= 0x55
    // Whatever it makes of that, it comes to an end.
    await readVorbis(good).catch(() => {})
  })
  test('where the sound is in an MP3 file', async () => {
    const mp3 = await file('tone.mp3'), found = lookAtMp3(mp3)!
    expect(found).toMatchObject({ skip: 1105, length: RATE, frame: { rate: RATE, channels: 2, bits: 96_000 } })
    // With a title in front of it.
    const tagged = new Uint8Array(mp3.length + 30)
    tagged.set([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 20]); tagged.set(mp3, 30)
    expect(lookAtMp3(tagged)!.start).toBe(found.start + 30)
    expect(lookAtMp3(new Uint8Array(3000))).toBeNull()
  })
})
