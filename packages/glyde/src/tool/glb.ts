// What the build does with a model. Reading it here finds mistakes before the game runs.

import { decode } from 'jpeg-js'
import { basename, join, resolve } from 'node:path'
import { openGlb, readGlb } from '../space/glb'
import { readPng } from '../native/png'
import { writePng } from './aseprite'

/** Code that makes the Figure. `url` is code too. */
export function figureCode(path: string, bytes: Uint8Array, url: string): string {
  try {
    const { height, clips } = readGlb(bytes)
    const seconds: Record<string, number> = Object.fromEntries(clips.map((c) => [c.name, c.seconds]))
    return `import { figure } from ${JSON.stringify(join(resolve(import.meta.dir, '..'), 'space/figure.ts'))}\nexport default /* @__PURE__ */ figure(${JSON.stringify(basename(path))}, ${url}, ${height}, ${JSON.stringify(seconds)})\n`
  } catch (error) { throw new Error(`${basename(path)}: ${(error as Error).message}`) }
}

/** The native engine reads only PNG, so other pictures inside of the file become that. */
export function forWindows(name: string, bytes: Uint8Array): Uint8Array {
  const { json, data } = openGlb(bytes)
  const parts: Uint8Array[] = [data]
  let end = data.length, changed = false
  const pad = () => { const n = -end & 3; if (n) { parts.push(new Uint8Array(n)); end += n } }
  for (const image of json.images ?? []) {
    const v = json.bufferViews![image.bufferView!], from = v.byteOffset ?? 0, raw = data.slice(from, from + v.byteLength)
    if (raw[0] === 0x89) {
      try { readPng(raw); continue } catch (error) { throw new Error(`${name}: ${(error as Error).message}`) }
    }
    if (raw[0] !== 0xff || raw[1] !== 0xd8) throw new Error(`${name}: it has a picture that Windows builds cannot read. Export it with PNG or JPEG.`)
    const { width, height, data: pixels } = decode(raw, { useTArray: true, maxMemoryUsageInMB: 2048 })
    const png = writePng(width, height, pixels)
    pad()
    image.bufferView = json.bufferViews!.push({ byteOffset: end, byteLength: png.length }) - 1
    image.mimeType = 'image/png'
    parts.push(png)
    end += png.length
    changed = true
  }
  if (!changed) return bytes
  pad()
  json.buffers![0].byteLength = end
  return packGlb(json, Buffer.concat(parts))
}

/** The two halves of a .glb file together again. */
export function packGlb(json: unknown, data: Uint8Array): Uint8Array {
  const text = Buffer.from(JSON.stringify(json)), head = Buffer.concat([text, Buffer.alloc(-text.length & 3, 32)]), body = Buffer.concat([data, Buffer.alloc(-data.length & 3)])
  const words = (...v: number[]) => { const b = Buffer.alloc(v.length * 4); v.forEach((n, i) => b.writeUInt32LE(n, i * 4)); return b }
  return new Uint8Array(Buffer.concat([words(0x46546c67, 2, 28 + head.length + body.length, head.length, 0x4e4f534a), head, words(body.length, 0x004e4942), body]))
}
