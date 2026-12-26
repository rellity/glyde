import { describe, expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { sourceMark } from '../packages/glyde/src/native/cpp/build'
import { system } from '../packages/glyde/src/native/system'

const NATIVE = join(import.meta.dir, '../packages/glyde/src/native')

test('the add-on for Windows was built from the code that is here', async () => {
  expect(Buffer.from(await Bun.file(join(NATIVE, 'system.win32-x64.node')).arrayBuffer()).includes(await sourceMark())).toBe(true)
})

/** Of every function: what C++ gives, and what TypeScript believes. */
test('both sides know the same functions', async () => {
  const cpp = await Bun.file(join(NATIVE, 'cpp/system.cpp')).text(), ts = await Bun.file(join(NATIVE, 'system.ts')).text()
  const given = [...cpp.matchAll(/\bADD\((\w+)\);/g)].map((m) => m[1]).sort()
  const known = [...ts.slice(ts.indexOf('interface System {'), ts.indexOf('export interface TrackFormat')).matchAll(/^ {2}(\w+)\(/gm)].map((m) => m[1]).sort()
  expect(given).toEqual(known)
})

const here = process.platform === 'win32' || existsSync(process.env.GLYDE_SYSTEM ?? join(NATIVE, `system.${process.platform}-${process.arch}.node`))
describe.skipIf(!here)('the add-on', () => {
  const s = here ? system() : null!, any = s as any
  test('says what is wrong, instead of crashing', () => {
    expect(() => s.windowSize()).toThrow('There is no window')
    expect(() => s.stopGpu()).not.toThrow()
    expect(() => s.makeTexture(1, 1, false)).toThrow('The graphics card is not ready')
    expect(() => any.play({}, new Float32Array(1))).toThrow('play: This has to be another kind of handle')
    expect(() => any.decode('text')).toThrow('decode: This has to be a list of bytes')
    expect(() => any.fitWindow(-1, 1, 1)).toThrow('a whole number that is not too large')
    expect(() => any.fitWindow(1, NaN, 1)).toThrow('a whole number that is not too large')
    expect(() => any.fitWindow()).toThrow('a number')
    expect(() => s.setIcon(2, 2, new Uint8Array(3))).toThrow()
    expect(() => s.openFont('/nowhere.ttf', 0, 10)).toThrow('The font /nowhere.ttf cannot be read')
    expect(() => s.openFont(new Uint8Array(10), 0, 10)).toThrow('cannot be read')
  })
  test('does not mix up handles, and knows which are gone', () => {
    const stream = s.openSound(false, 2, 44_100)
    if (!stream) return // a computer without sound
    expect(() => any.freeCursor(stream)).toThrow('another kind of handle')
    s.play(stream, new Float32Array(20))
    s.closeSound(stream)
    expect(() => s.queued(stream)).toThrow('released already')
    expect(() => s.closeSound(stream)).toThrow('released already')
  })
  test('reads MP3', async () => {
    const { channels, rate } = s.decode(await Bun.file(join(import.meta.dir, 'sound/src/tone.mp3')).bytes())
    expect([rate, channels.length, channels[0].length]).toEqual([44_100, 2, 44_100])
    expect(Math.max(...channels[0])).toBeGreaterThan(0.1)
    expect(() => s.decode(new Uint8Array(100))).toThrow('This is no sound')
  })
})
