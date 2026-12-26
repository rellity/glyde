// MP3 and FLAC files, decoded by SDL_mixer. WAV and OGG have readers of our own, which web workers use as well.

import { ptr, type Pointer } from './ffi'
import { lastError, mix, sdl } from './sdl'

const FLOATS = 0x8120

export function decodeSound(file: Uint8Array): { channels: Float32Array[]; rate: number } {
  const api = mix(), spec = new Int32Array(3)
  const decoder: Pointer | null = api.MIX_CreateAudioDecoder_IO(sdl().SDL_IOFromConstMem(file, file.length), true, 0)
  if (!decoder || !api.MIX_GetAudioDecoderFormat(decoder, spec)) throw new Error(lastError())
  spec[0] = FLOATS
  const [, count, rate] = spec, parts: Float32Array[] = []
  let total = 0
  for (const piece = new Float32Array(65_536 * count); ;) {
    const got = api.MIX_DecodeAudio(decoder, ptr(piece), piece.byteLength, spec) / 4
    if (got <= 0) break
    parts.push(piece.slice(0, got))
    total += got
  }
  api.MIX_DestroyAudioDecoder(decoder)
  const channels = Array.from({ length: count }, () => new Float32Array(total / count))
  let i = 0
  for (const part of parts) for (const v of part) { channels[i % count][(i / count) | 0] = v; i++ }
  return { channels, rate }
}
