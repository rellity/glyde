// MP3 files, decoded by the codec that comes with Windows.

import { i32, library, P, Struct, u32, u64, type Pointer } from './ffi'

const load = () => library('msacm32.dll', {
  acmStreamOpen: [[P, P, P, P, P, u64, u64, u32], u32], acmStreamPrepareHeader: [[P, P, u32], u32], acmStreamConvert: [[P, P, u32], u32],
  acmStreamUnprepareHeader: [[P, P, u32], u32], acmStreamClose: [[P, u32], i32],
})
let api: ReturnType<typeof load> | null = null

const RATES = [44_100, 48_000, 32_000]
const KILOBITS = { 1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], 2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160] }

interface Frame { rate: number; channels: number; bits: number; size: number; samples: number; data: number }
/** The start of a piece, or null if there is none here. */
function frameAt(b: Uint8Array, at: number): Frame | null {
  if (b[at] !== 0xff || (b[at + 1] & 0xe6) !== 0xe2) return null // layer 3 only
  const version = b[at + 1] >> 3 & 3, first = version === 3 // 1 does not exist, 0 is "2.5"
  const kilobits = KILOBITS[first ? 1 : 2][b[at + 2] >> 4], rate = RATES[b[at + 2] >> 2 & 3] / (first ? 1 : version === 2 ? 2 : 4)
  if (version === 1 || !kilobits || !rate) return null
  const mono = b[at + 3] >> 6 === 3, bits = kilobits * 1000
  return {
    rate, channels: mono ? 1 : 2, bits, samples: first ? 1152 : 576, size: Math.floor((first ? 144 : 72) * bits / rate) + (b[at + 2] >> 1 & 1),
    data: at + 4 + (first ? (mono ? 17 : 32) : mono ? 9 : 17),
  }
}

/** Where the sound begins and ends in the file, and in what comes out of the decoder. */
export function lookAtMp3(b: Uint8Array): { start: number; end: number; frame: Frame; skip: number; length: number } | null {
  let at = 0, end = b.length
  const says = (i: number, text: string) => [...text].every((c, k) => b[i + k] === c.charCodeAt(0))
  while (says(at, 'ID3')) at += 10 + (b[at + 6] << 21 | b[at + 7] << 14 | b[at + 8] << 7 | b[at + 9])
  if (says(end - 128, 'TAG')) end -= 128
  // Two in a row, because one could be by chance.
  for (const stop = Math.min(end, at + 65_536); at < stop; at++) {
    const frame = frameAt(b, at)
    if (!frame || (at + frame.size < end && !frameAt(b, at + frame.size))) continue
    const { data } = frame
    if (!says(data, 'Xing') && !says(data, 'Info')) return { start: at, end, frame, skip: 0, length: Infinity }
    // The first piece can be a note from the encoder instead of sound: how much silence it had to add.
    const has = b[data + 7]
    const count = has & 1 ? (b[data + 8] << 24 | b[data + 9] << 16 | b[data + 10] << 8 | b[data + 11]) >>> 0 : 0
    const note = data + 8 + (has & 1 ? 4 : 0) + (has & 2 ? 4 : 0) + (has & 4 ? 100 : 0) + (has & 8 ? 4 : 0)
    const lame = b[note] !== 0
    const before = lame ? b[note + 21] << 4 | b[note + 22] >> 4 : 0, after = lame ? (b[note + 22] & 15) << 8 | b[note + 23] : 0
    // Every decoder adds 529 of its own.
    return { start: at + frame.size, end, frame, skip: lame ? before + 529 : 0, length: count && lame ? count * frame.samples - before - after : Infinity }
  }
  return null
}

export function readMp3(b: Uint8Array): { channels: Float32Array[]; rate: number } {
  const found = lookAtMp3(b)
  if (!found) throw new Error('This MP3 file has no sound in it')
  const { start, end, frame: { rate, channels: count, bits, size }, skip, length } = found
  api ??= load()
  const from = new Struct(30), to = new Struct(18)
  const words = (s: Struct, at: number, ...v: number[]) => v.forEach((x, i) => new DataView(s.bytes.buffer).setUint16(at + i * 2, x, true))
  words(from, 0, 0x55, count); from.u32(4, rate, bits / 8); words(from, 12, 1, 0, 12, 1); from.u32(20, 2); words(from, 24, size, 1, 1393)
  words(to, 0, 1, count); to.u32(4, rate, rate * count * 2); words(to, 12, count * 2, 16)
  const slot = new BigUint64Array(1)
  if (api.acmStreamOpen(slot, null, from.bytes, to.bytes, null, 0, 0, 4) !== 0) throw new Error('This Windows cannot read MP3 files. Use OGG or WAV, which work everywhere.')
  const stream = Number(slot[0]) as Pointer

  const input = new Uint8Array(32_768), output = new Int16Array(262_144)
  // What was not used is at a place of its own, because the codec keeps the address.
  const header = new Struct(184).u32(0, 184).ptr(16, input).u32(24, input.length).ptr(40, output).u32(48, output.byteLength)
  const parts: Int16Array[] = []
  let at = start, rest = 0, total = 0
  api.acmStreamPrepareHeader(stream, header.bytes, 0)
  for (let flags = 0x10; ; flags = 0) {
    const fresh = Math.min(input.length - rest, end - at)
    input.set(b.subarray(at, at + fresh), rest)
    at += fresh
    const last = at >= end
    header.u32(24, rest + fresh).u32(28, 0).u32(52, 0)
    if (api.acmStreamConvert(stream, header.bytes, flags | (last ? 0x20 : 4)) !== 0) break
    const used = header.getU32(28), made = header.getU32(52)
    if (made) { parts.push(output.slice(0, made / 2)); total += made / 2 }
    rest = rest + fresh - used
    input.copyWithin(0, used, used + rest)
    if (!made && (!used || last)) break
    if (last && !rest) break
  }
  header.u32(24, input.length).u32(48, output.byteLength)
  api.acmStreamUnprepareHeader(stream, header.bytes, 0)
  api.acmStreamClose(stream, 0)

  const frames = Math.max(0, Math.min(length, total / count - skip))
  const channels = Array.from({ length: count }, () => new Float32Array(frames))
  let i = -skip * count
  for (const part of parts) for (const v of part) {
    if (i >= 0 && i < frames * count) channels[i % count][(i / count) | 0] = v / 32768
    i++
  }
  return { channels, rate }
}
