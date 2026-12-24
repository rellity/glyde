/** Reads uncompressed WAV files: 8, 16, 24 or 32 bit, or 32 bit float. */
export function readWav(bytes: Uint8Array): { channels: Float32Array[]; rate: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const name = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4))
  if (bytes.length < 12 || name(0) !== 'RIFF' || name(8) !== 'WAVE') throw new Error('Not a WAV file. Native builds play WAV files only.')
  let format = 0, count = 0, rate = 0, bits = 0
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = view.getUint32(at + 4, true)
    const body = at + 8
    if (name(at) === 'fmt ') {
      format = view.getUint16(body, true)
      count = view.getUint16(body + 2, true)
      rate = view.getUint32(body + 4, true)
      bits = view.getUint16(body + 14, true)
      if (format === 0xfffe) format = view.getUint16(body + 24, true) // the real format of an extensible header
    } else if (name(at) === 'data') {
      const width = bits / 8
      const read = format === 3 && bits === 32 ? (p: number) => view.getFloat32(p, true)
        : format !== 1 ? null
        : bits === 8 ? (p: number) => (view.getUint8(p) - 128) / 128
        : bits === 16 ? (p: number) => view.getInt16(p, true) / 32768
        : bits === 24 ? (p: number) => ((view.getInt8(p + 2) << 16) | view.getUint16(p, true)) / 8388608
        : bits === 32 ? (p: number) => view.getInt32(p, true) / 2147483648 : null
      if (!read || !count) throw new Error(`This kind of WAV file is not supported (format ${format}, ${bits} bit)`)
      const frames = Math.floor(Math.min(size, bytes.length - body) / (width * count))
      const channels = Array.from({ length: count }, (_, c) => {
        const out = new Float32Array(frames)
        for (let i = 0; i < frames; i++) out[i] = read(body + (i * count + c) * width)
        return out
      })
      return { channels, rate }
    }
    at = body + size + (size & 1)
  }
  throw new Error('This WAV file has no sound in it')
}
