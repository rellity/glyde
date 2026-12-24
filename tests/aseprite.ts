// Writes .aseprite files, after the official description of the format.
import { deflateSync } from 'node:zlib'

const u8 = (...v: number[]) => Buffer.from(v.map((x) => x & 255))
const u16 = (...v: number[]) => Buffer.concat(v.map((x) => u8(x, x >> 8)))
const u32 = (...v: number[]) => Buffer.concat(v.map((x) => u8(x, x >> 8, x >> 16, x >> 24)))
const text = (s: string) => { const b = Buffer.from(s); return Buffer.concat([u16(b.length), b]) }
const chunk = (type: number, ...data: Buffer[]) => { const body = Buffer.concat(data); return Buffer.concat([u32(body.length + 6), u16(type), body]) }

interface Layer { name: string; group?: boolean; level?: number; hidden?: boolean; reference?: boolean; background?: boolean; opacity?: number; blend?: number; tiles?: boolean }
interface Cel { layer: number; x?: number; y?: number; w?: number; h?: number; /** Bytes of the color depth. */ pixels?: ArrayLike<number>; opacity?: number; z?: number; link?: number; raw?: boolean; tiles?: boolean }
export interface Art {
  width: number; height: number; depth?: number; clear?: number; flags?: number
  layers: Layer[]
  frames: { ms?: number; cels?: Cel[] }[]
  tags?: { name: string; from: number; to: number; way?: number; repeat?: number }[]
  palette?: number[][] | null; oldPalette?: boolean
}
export function writeAseprite({ width, height, depth = 32, clear = 0, flags = 1, layers, frames, tags = [], palette = null, oldPalette = false }: Art): Buffer {
  const parts = frames.map(({ ms = 100, cels = [] }, i) => {
    const chunks: Buffer[] = []
    if (i === 0) {
      chunks.push(chunk(0x2007, u16(1, 0), u32(0), Buffer.alloc(8)))
      if (palette && oldPalette) chunks.push(chunk(0x0004, u16(1), u8(0, palette.length), ...palette.map((c) => u8(...c.slice(0, 3)))))
      else if (palette) chunks.push(chunk(0x2019, u32(palette.length, 0, palette.length - 1), Buffer.alloc(8), ...palette.map((c, j) => Buffer.concat([u16(j === 1 ? 1 : 0), u8(...c), j === 1 ? text('named') : u8()]))))
      for (const l of layers) {
        chunks.push(chunk(0x2004, u16((l.hidden ? 0 : 1) | 2 | (l.background ? 8 : 0) | (l.reference ? 64 : 0), l.group ? 1 : l.tiles ? 2 : 0, l.level ?? 0, 0, 0, l.blend ?? 0), u8(l.opacity ?? 255, 0, 0, 0), text(l.name), l.tiles ? u32(0) : u8()))
      }
      if (tags.length) {
        chunks.push(chunk(0x2018, u16(tags.length), Buffer.alloc(8), ...tags.map((t) => Buffer.concat([u16(t.from, t.to), u8(t.way ?? 0), u16(t.repeat ?? 0), Buffer.alloc(6), u8(1, 2, 3, 0), text(t.name)]))))
        for (const _ of tags) chunks.push(chunk(0x2020, u32(2), u8(1, 2, 3, 255)))
      }
    }
    for (const c of cels) {
      const kind = c.link !== undefined ? 1 : c.tiles ? 3 : c.raw ? 0 : 2
      const head = [u16(c.layer, c.x ?? 0, c.y ?? 0), u8(c.opacity ?? 255), u16(kind, c.z ?? 0), Buffer.alloc(5)]
      if (c.link !== undefined) chunks.push(chunk(0x2005, ...head, u16(c.link)))
      else chunks.push(chunk(0x2005, ...head, u16(c.w ?? 0, c.h ?? 0), c.raw ? Buffer.from(c.pixels!) : deflateSync(Buffer.from(c.pixels ?? []))))
    }
    const body = Buffer.concat(chunks)
    return Buffer.concat([u32(body.length + 16), u16(0xf1fa, chunks.length, ms), u8(0, 0), u32(i % 2 ? chunks.length : 0), body])
  })
  const body = Buffer.concat(parts)
  const head = Buffer.alloc(128)
  Buffer.concat([u32(body.length + 128), u16(0xa5e0, frames.length, width, height, depth), u32(flags), u16(100), u32(0, 0), u8(clear, 0, 0, 0), u16(palette?.length ?? 0), u8(1, 1)]).copy(head)
  return Buffer.concat([head, body])
}
