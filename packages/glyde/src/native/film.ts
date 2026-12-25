// Films, read by Media Foundation, which comes with Windows.

import type { Film } from '../platform'
import { check, Com, fromSlot, i32, library, P, Struct, toArrayBuffer, u32, type Pointer } from './ffi'

const load = () => ({
  ...library('mfplat.dll', { MFStartup: [[u32, u32], i32], MFCreateMediaType: [[P], i32], MFCreateMFByteStreamOnStream: [[P, P], i32] }),
  ...library('mfreadwrite.dll', { MFCreateSourceReaderFromByteStream: [[P, P, P], i32] }),
  ...library('shlwapi.dll', { SHCreateMemStream: [[P, u32], P] }),
})
let api: ReturnType<typeof load> | null = null

function guid(text: string): Uint8Array {
  const h = text.replaceAll('-', ''), out = new Uint8Array(16)
  const order = [3, 2, 1, 0, 5, 4, 7, 6, 8, 9, 10, 11, 12, 13, 14, 15]
  order.forEach((from, i) => { out[i] = parseInt(h.slice(from * 2, from * 2 + 2), 16) })
  return out
}
const media = (code: string) => guid(`${code}-0000-0010-8000-00aa00389b71`)
const MAJOR = guid('48eba18e-f8c9-4687-bf11-0a74c9f96a8f'), SUBTYPE = guid('f7e34c9a-42e8-4714-b74b-cb29d72c35e5')
const FRAME_SIZE = guid('1652c33d-d6b2-4012-b834-72030849a37d'), STRIDE = guid('644b4e48-1e02-4516-b0eb-c01ca9d49ac6')
const APERTURE = guid('d7388766-18fe-48c6-a177-ee894867c8c4'), DURATION = guid('6c990d33-bb8e-477a-8598-0d5d96fcd88a')
const CHANNELS = guid('37e48bf5-645e-4c5b-89de-ada9e29b696a'), RATE = guid('5faeeae7-0290-4c31-9e8a-c534f68d9dba')
const MATRIX = guid('3e23d450-2c75-4d25-a00e-b91670d12327')
const PICTURES = 0xfffffffc, SOUND = 0xfffffffd, ALL = 0xfffffffe, FILE = 0xffffffff
/** Windows counts time in these. */
const TICKS = 10_000_000

/** Milliseconds for reading in one frame of the game. */
const BUDGET = 8

/** One track of a film. */
class Track {
  private reader: Com
  constructor(file: Uint8Array, private stream: number, major: string, sub: string) {
    const slot = new BigUint64Array(1)
    const memory = new Com(api!.SHCreateMemStream(file, file.length) as Pointer)
    check('Reading a film', api!.MFCreateMFByteStreamOnStream(memory.ptr, slot))
    const bytes = fromSlot(slot)
    const code = api!.MFCreateSourceReaderFromByteStream(bytes.ptr, null, slot)
    bytes.release()
    memory.release()
    check('Reading a film', code)
    this.reader = fromSlot(slot)
    // The other tracks would collect in memory.
    this.reader.do('Choosing a track', 4, [u32, i32], ALL, 0)
    this.reader.do('Choosing a track', 4, [u32, i32], stream, 1)
    check('Reading a film', api!.MFCreateMediaType(slot))
    const type = fromSlot(slot)
    type.do('Reading a film', 24, [P, P], MAJOR, media(major))
    type.do('Reading a film', 24, [P, P], SUBTYPE, media(sub))
    try { this.reader.do('Decoding a film', 7, [u32, P, P], stream, null, type.ptr) } finally { type.release() }
  }
  get type(): Com { return this.reader.make('The format of a film', 6, [u32], this.stream) }
  get seconds(): number {
    const value = new Struct(24)
    this.reader.do('The length of a film', 12, [u32, P, P], FILE, DURATION, value.bytes)
    return Number(new DataView(value.bytes.buffer).getBigUint64(8, true)) / TICKS
  }
  /** The next piece, or null at the end. */
  next(): { at: number; sample: Com } | null {
    const flags = new Uint32Array(1), time = new BigInt64Array(1), slot = new BigUint64Array(1)
    // Now and then it has nothing yet, and wants to be asked again.
    for (let i = 0; i < 1000; i++) {
      this.reader.do('Reading a film', 9, [u32, u32, P, P, P, P], this.stream, 0, null, flags, time, slot)
      if (slot[0]) return { at: Number(time[0]) / TICKS, sample: fromSlot(slot) }
      if (flags[0] & 3) return null
    }
    return null
  }
  seek(seconds: number): void {
    const value = new Struct(24).u32(0, 20) // a number with 64 bits
    new DataView(value.bytes.buffer).setBigInt64(8, BigInt(Math.round(seconds * TICKS)), true)
    this.reader.do('Moving in a film', 8, [P, P], new Uint8Array(16), value.bytes)
  }
}

/** Gives the bytes of a piece to `use`, and lets go of it. */
function open(sample: Com, use: (bytes: ArrayBuffer) => void): void {
  const buffer = sample.make('A piece of a film', 41, [])
  const at = new BigUint64Array(1), size = new Uint32Array(1)
  buffer.do('A piece of a film', 3, [P, P, P], at, null, size)
  try { use(toArrayBuffer(Number(at[0]) as Pointer, 0, size[0])) } finally {
    buffer.do('A piece of a film', 4, [])
    buffer.release()
    sample.release()
  }
}

/** Everything below 0 and above 255 becomes that. It starts at -512. */
const CLAMP = Uint8Array.from({ length: 1536 }, (_, i) => Math.max(0, Math.min(255, i - 512)))

/**
 * Films keep how bright each pixel is, and after that the color of every four of them. All decoders give it like that, so it is done here
 * instead of asking for a converter that not every Windows has.
 */
export function colors(large: boolean): (from: Uint8Array, stride: number, rows: number, to: Uint32Array, width: number, height: number) => void {
  // In parts of 65536. Bright goes from 16 to 235 in films.
  const [red, greenU, greenV, blue] = large ? [117489, 13975, 34925, 138438] : [104597, 25675, 53279, 132201]
  return (from, stride, rows, to, width, height) => {
    for (let y = 0; y < height; y += 2) {
      const bright = y * stride, below = y + 1 < height ? stride : 0, color = (rows + (y >> 1)) * stride
      const row = y * width, next = below ? width : 0
      for (let x = 0; x < width; x += 2) {
        const u = from[color + x] - 128, v = from[color + x + 1] - 128
        // The half is for rounding, and 512 is where the table starts.
        const r = red * v + 33587200, g = 33587200 - greenU * u - greenV * v, b = blue * u + 33587200
        const at = bright + x, put = row + x, more = x + 1 < width ? 1 : 0
        let l = (from[at] - 16) * 76309
        to[put] = 0xff000000 | CLAMP[(b + l) >> 16] << 16 | CLAMP[(g + l) >> 16] << 8 | CLAMP[(r + l) >> 16]
        l = (from[at + more] - 16) * 76309
        to[put + more] = 0xff000000 | CLAMP[(b + l) >> 16] << 16 | CLAMP[(g + l) >> 16] << 8 | CLAMP[(r + l) >> 16]
        l = (from[at + below] - 16) * 76309
        to[put + next] = 0xff000000 | CLAMP[(b + l) >> 16] << 16 | CLAMP[(g + l) >> 16] << 8 | CLAMP[(r + l) >> 16]
        l = (from[at + below + more] - 16) * 76309
        to[put + next + more] = 0xff000000 | CLAMP[(b + l) >> 16] << 16 | CLAMP[(g + l) >> 16] << 8 | CLAMP[(r + l) >> 16]
      }
    }
  }
}

/** All of the sound. It rests in between, so that the window still answers. */
async function soundOf(file: Uint8Array): Promise<Film['sound']> {
  let track: Track
  try { track = new Track(file, SOUND, '73647561', '00000003') } catch { return null } // it has none
  const { type } = track, n = new Uint32Array(1)
  type.do('The sound of a film', 7, [P, P], CHANNELS, n); const count = n[0]
  type.do('The sound of a film', 7, [P, P], RATE, n); const rate = n[0]
  type.release()
  const parts: Float32Array[] = []
  let total = 0, rest = performance.now()
  for (let piece = track.next(); piece; piece = track.next()) {
    open(piece.sample, (bytes) => { const part = new Float32Array(bytes.slice(0)); parts.push(part); total += part.length })
    if (performance.now() - rest > 10) { await new Promise((r) => setImmediate(r)); rest = performance.now() }
  }
  // More than two are for a cinema. The first two are left and right.
  const channels = Array.from({ length: Math.min(2, count) }, () => new Float32Array(Math.floor(total / count)))
  let i = 0
  for (const part of parts) for (let k = 0; k + count <= part.length; k += count, i++) channels.forEach((c, n) => { c[i] = part[k + n] })
  return { channels, rate }
}

export async function windowsFilm(url: string, file: Uint8Array): Promise<Film> {
  let track: Track
  try {
    if (!api) { api = load(); check('Starting Media Foundation', api.MFStartup(0x20070, 0)) }
    track = new Track(file, PICTURES, '73646976', '3231564e')
  } catch (cause) {
    throw new Error(`Windows cannot play ${url}. MP4 files with H.264 and AAC play everywhere, except on editions of Windows without its media features.`, { cause })
  }
  const { type } = track, two = new BigUint64Array(1), one = new Int32Array(1), area = new Struct(16)
  type.do('The size of a film', 8, [P, P], FRAME_SIZE, two)
  const across = Number(two[0] >> 32n), down = Number(two[0] & 0xffffffffn)
  const stride = type.call(7, [P, P], i32, STRIDE, one) >= 0 && one[0] > 0 ? one[0] : across
  const said = type.call(7, [P, P], i32, MATRIX, one) >= 0 ? one[0] : 0
  // The codec wants sizes that can be divided by 16, so there can be rows that nobody should see.
  const cut = type.call(15, [P, P, u32, P], i32, APERTURE, area.bytes, 16, null) >= 0 && area.getI32(8) > 0
  const width = cut ? area.getI32(8) : across, height = cut ? area.getI32(12) : down
  type.release()

  const pixels = new Uint8ClampedArray(width * height * 4), out = new Uint32Array(pixels.buffer)
  // Large pictures have other colors than small ones, unless the film says so itself.
  const convert = colors(said ? said === 1 : height >= 720)
  const paint = (sample: Com) => open(sample, (bytes) => convert(new Uint8Array(bytes), stride, down, out, width, height))
  const first = track.next()
  if (!first) throw new Error(`There are no pictures in ${url}`)
  paint(first.sample)
  let at = first.at, next = track.next()
  return {
    width, height, seconds: track.seconds, sound: await soundOf(file), pixels,
    show(time) {
      if (time < at - 0.001 || time > at + 2) {
        next?.sample.release()
        track.seek(time)
        next = track.next()
        at = -1
      }
      // Pictures that are late already are not worth painting.
      let now: Com | null = null
      const until = performance.now() + BUDGET
      while (next && (next.at <= time + 0.001 || at < 0)) {
        now?.release()
        now = next.sample
        at = Math.max(0, next.at)
        next = track.next()
        // Too slow for this film. Better an old picture than a game that stands still.
        if (performance.now() > until && at >= 0) break
      }
      if (now) paint(now)
      return now !== null
    },
  }
}
