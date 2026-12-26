// Films, read by Media Foundation, which comes with Windows.

import type { Film } from '../platform'
import { system, type Piece, type TrackFormat } from './system'

/** Milliseconds for reading in one frame of the game. */
const BUDGET = 8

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
  const track = system().openTrack(file, false)
  if (!track) return null
  const { channels: count, rate } = system().trackFormat(track), parts: Float32Array[] = []
  let total = 0, rest = performance.now()
  for (let next = system().nextPiece(track); next; next = system().nextPiece(track)) {
    const part = new Float32Array(system().pieceBytes(next.piece, true)!.buffer)
    parts.push(part)
    total += part.length
    if (performance.now() - rest > 10) { await new Promise((r) => setImmediate(r)); rest = performance.now() }
  }
  system().closeTrack(track)
  // More than two are for a cinema. The first two are left and right.
  const channels = Array.from({ length: Math.min(2, count) }, () => new Float32Array(Math.floor(total / count)))
  let i = 0
  for (const part of parts) for (let k = 0; k + count <= part.length; k += count, i++) channels.forEach((c, n) => { c[i] = part[k + n] })
  return { channels, rate }
}

export async function windowsFilm(url: string, file: Uint8Array): Promise<Film> {
  let track, format: TrackFormat
  try {
    track = system().openTrack(file, true)
    if (!track) throw new Error('It has no pictures')
    format = system().trackFormat(track)
  } catch (cause) {
    throw new Error(`Windows cannot play ${url}. MP4 files with H.264 and AAC play everywhere, except on editions of Windows without its media features.`, { cause })
  }
  const { width, height, stride, rows, matrix, seconds } = format, film = track
  const pixels = new Uint8ClampedArray(width * height * 4), out = new Uint32Array(pixels.buffer)
  // Large pictures have other colors than small ones, unless the film says so itself.
  const convert = colors(matrix ? matrix === 1 : height >= 720)
  const paint = (piece: Piece) => convert(system().pieceBytes(piece, true)!, stride, rows, out, width, height)
  const forget = (piece?: Piece) => { if (piece) system().pieceBytes(piece, false) }
  const first = system().nextPiece(film)
  if (!first) throw new Error(`There are no pictures in ${url}`)
  paint(first.piece)
  let at = first.at, next = system().nextPiece(film)
  return {
    width, height, seconds, sound: await soundOf(file).catch(() => null), pixels,
    show(time) {
      if (time < at - 0.001 || time > at + 2) {
        forget(next?.piece)
        system().seekTrack(film, time)
        next = system().nextPiece(film)
        at = -1
      }
      // Pictures that are late already are not worth painting.
      let now: Piece | undefined
      const until = performance.now() + BUDGET
      while (next && (next.at <= time + 0.001 || at < 0)) {
        forget(now)
        now = next.piece
        at = Math.max(0, next.at)
        next = system().nextPiece(film)
        // Too slow for this film. Better an old picture than a game that stands still.
        if (performance.now() > until && at >= 0) break
      }
      if (now) paint(now)
      return now !== undefined
    },
  }
}
