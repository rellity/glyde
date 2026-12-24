// Reads .aseprite files, so that nobody has to export them. After the official
// description: https://github.com/aseprite/aseprite/blob/main/docs/ase-file-specs.md

import { deflateSync, inflateSync } from 'node:zlib'
import type { Clip } from '../gpu/sheet'

export interface Drawing { width: number; height: number; png: Uint8Array; frameWidth: number; frameHeight: number; all: Clip; clips: Record<string, Clip> }

const BLENDS = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color dodge', 'color burn', 'hard light', 'soft light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity', 'addition', 'subtract', 'divide']
/** Wide enough for most, and no graphics card has trouble with it. */
const WIDEST = 2048

interface Layer { name: string; flags: number; kind: number; level: number; blend: number; opacity: number; visible: boolean }
interface Cel { layer: number; x: number; y: number; opacity: number; z: number; width: number; height: number; pixels: Uint8Array }

export function readAseprite(bytes: Uint8Array): Drawing {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.length < 128 || v.getUint16(4, true) !== 0xa5e0) throw new Error('This is not a file of Aseprite.')
  const count = v.getUint16(6, true), width = v.getUint16(8, true), height = v.getUint16(10, true), depth = v.getUint16(12, true)
  const flags = v.getUint32(14, true), speed = v.getUint16(18, true), clear = bytes[28]
  const size = depth / 8
  const layers: Layer[] = []
  const frames: Cel[][] = []
  const times: number[] = []
  const tags: { from: number; to: number; way: number; repeat: number; name: string }[] = []
  const palette = new Uint8Array(1024)
  let modern = false

  const text = (at: number) => new TextDecoder().decode(bytes.subarray(at + 2, at + 2 + v.getUint16(at, true)))
  const cel = (at: number, end: number, index: number): Cel | null => {
    const layer = v.getUint16(at, true), kind = v.getUint16(at + 7, true)
    const place = { layer, x: v.getInt16(at + 2, true), y: v.getInt16(at + 4, true), opacity: bytes[at + 6], z: v.getInt16(at + 9, true) }
    const data = at + 16
    if (kind === 1) {
      const from = v.getUint16(data, true)
      const same = frames[from]?.find((c) => c.layer === layer)
      // Linking to an empty one is an empty one.
      return same && from !== index ? { ...same, opacity: place.opacity, z: place.z } : null
    }
    // Tiles are reported below, if anybody can see them.
    if (kind === 3) return { ...place, width: 0, height: 0, pixels: new Uint8Array(0) }
    if (kind !== 0 && kind !== 2) throw new Error(`It has a picture of a kind that is not known yet (${kind}).`)
    const w = v.getUint16(data, true), h = v.getUint16(data + 2, true)
    const raw = bytes.subarray(data + 4, end)
    const pixels = kind === 0 ? raw : new Uint8Array(inflateSync(raw))
    if (pixels.length < w * h * size) throw new Error('It is damaged: a picture is too short.')
    return { ...place, width: w, height: h, pixels }
  }

  let at = 128
  for (let f = 0; f < count; f++) {
    if (at + 16 > bytes.length || v.getUint16(at + 4, true) !== 0xf1fa) throw new Error('It is damaged: a frame is missing.')
    const end = at + v.getUint32(at, true)
    const chunks = v.getUint32(at + 12, true) || v.getUint16(at + 6, true)
    times.push((v.getUint16(at + 8, true) || speed || 100) / 1000)
    const cels: Cel[] = []
    frames.push(cels)
    let c = at + 16
    for (let i = 0; i < chunks; i++) {
      const next = c + v.getUint32(c, true), kind = v.getUint16(c + 4, true), d = c + 6
      if (kind === 0x2004) {
        layers.push({ flags: v.getUint16(d, true), kind: v.getUint16(d + 2, true), level: v.getUint16(d + 4, true), blend: v.getUint16(d + 10, true), opacity: bytes[d + 12], name: text(d + 16), visible: true })
      } else if (kind === 0x2005) {
        const found = cel(d, next, f)
        if (found) cels.push(found)
      } else if (kind === 0x2018) {
        let t = d + 10
        for (let j = v.getUint16(d, true); j > 0; j--) {
          tags.push({ from: v.getUint16(t, true), to: v.getUint16(t + 2, true), way: bytes[t + 4], repeat: v.getUint16(t + 5, true), name: text(t + 17) })
          t += 19 + v.getUint16(t + 17, true)
        }
      } else if (kind === 0x2019) {
        modern = true
        let p = d + 20
        for (let j = v.getUint32(d + 4, true); j <= v.getUint32(d + 8, true); j++) {
          if (j < 256) palette.set(bytes.subarray(p + 2, p + 6), j * 4)
          p += 6 + (v.getUint16(p, true) & 1 ? 2 + v.getUint16(p + 6, true) : 0)
        }
      } else if ((kind === 0x0004 || kind === 0x0011) && !modern) {
        let p = d + 2, color = 0
        for (let j = v.getUint16(d, true); j > 0; j--) {
          color += bytes[p]
          const n = bytes[p + 1] || 256
          p += 2
          for (let k = 0; k < n; k++, p += 3, color++) for (let o = 0; o < 4; o++) palette[color * 4 + o] = o === 3 ? 255 : kind === 4 ? bytes[p + o] : Math.round(bytes[p + o] * 255 / 63)
        }
      }
      c = next
    }
    at = end
  }

  // Whatever is in a hidden group is hidden too, and as clear as the group.
  const groups: Layer[] = []
  for (const l of layers) {
    groups.length = l.level
    const parent = groups[l.level - 1]
    if (!(flags & 1)) l.opacity = 255
    if (l.kind === 1 && !(flags & 2)) { l.opacity = 255; l.blend = 0 }
    l.visible = (l.flags & 1) !== 0 && !(l.flags & 64) && (parent?.visible ?? true)
    if (l.visible && l.blend) throw new Error(`The layer "${l.name}" has the blend mode "${BLENDS[l.blend] ?? l.blend}". Only "normal" works: merge it with the layers below it, or hide it.`)
    if (l.visible && l.kind === 2) throw new Error(`The layer "${l.name}" is made of tiles. Turn it into a normal layer, or hide it.`)
    if (l.kind === 1) groups[l.level] = l
  }

  /** One frame, with straight alpha. */
  const compose = (cels: Cel[], groupsOf: number[][]): Float64Array => {
    const out = new Float64Array(width * height * 4)
    const order = cels.filter((c) => layers[c.layer]?.visible).sort((a, b) => a.layer + a.z - b.layer - b.z || a.z - b.z)
    for (const c of order) {
      const layer = layers[c.layer]
      let strength = c.opacity / 255 * layer.opacity / 255
      for (const g of groupsOf[c.layer]) strength *= layers[g].opacity / 255
      for (let y = Math.max(0, -c.y); y < c.height && y + c.y < height; y++) for (let x = Math.max(0, -c.x); x < c.width && x + c.x < width; x++) {
        const from = (y * c.width + x) * size, to = ((y + c.y) * width + x + c.x) * 4
        let r, g, b, a
        if (size === 4) [r, g, b, a] = [c.pixels[from], c.pixels[from + 1], c.pixels[from + 2], c.pixels[from + 3]]
        else if (size === 2) { r = g = b = c.pixels[from]; a = c.pixels[from + 1] }
        else {
          const i = c.pixels[from]
          if (i === clear && !(layer.flags & 8)) continue
          ;[r, g, b, a] = [palette[i * 4], palette[i * 4 + 1], palette[i * 4 + 2], palette[i * 4 + 3]]
        }
        const above = a / 255 * strength
        if (above <= 0) continue
        const below = out[to + 3], all = above + below * (1 - above)
        out[to] = (r * above + out[to] * below * (1 - above)) / all
        out[to + 1] = (g * above + out[to + 1] * below * (1 - above)) / all
        out[to + 2] = (b * above + out[to + 2] * below * (1 - above)) / all
        out[to + 3] = all
      }
    }
    return out
  }
  const inside: number[][] = []
  const open: number[] = []
  layers.forEach((l, i) => { open.length = l.level; inside.push(open.filter((g) => g !== undefined)); if (l.kind === 1) open[l.level] = i })

  const columns = Math.max(1, Math.min(count, Math.floor(WIDEST / width)))
  const w = columns * width, h = Math.ceil(count / columns) * height
  const pixels = new Uint8Array(w * h * 4)
  frames.forEach((cels, f) => {
    const picture = compose(cels, inside)
    const left = f % columns * width, top = Math.floor(f / columns) * height
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4, to = ((top + y) * w + left + x) * 4
      for (let o = 0; o < 3; o++) pixels[to + o] = Math.round(picture[from + o])
      pixels[to + 3] = Math.round(picture[from + 3] * 255)
    }
  })

  /** Frames of different lengths need their times. Most have only one. */
  const clipOf = (list: number[], loop: boolean): Clip => {
    const own = list.map((f) => times[f])
    const fps = 1 / own[0]
    return own.every((t) => t === own[0]) ? { frames: list, fps, loop } : { frames: list, fps, loop, times: own }
  }
  const clips: Record<string, Clip> = {}
  for (const { from, to, way, repeat, name } of tags) {
    const there = Array.from({ length: to - from + 1 }, (_, i) => from + i)
    if (way & 1) there.reverse()
    if (way < 2) { clips[name] = clipOf(repeat ? Array.from({ length: repeat }, () => there).flat() : there, !repeat); continue }
    // Back and forth, without showing the ends twice.
    const back = there.slice(0, -1).reverse()
    if (!repeat) { clips[name] = clipOf([...there, ...back.slice(0, -1)], true); continue }
    const list = [...there]
    for (let i = 1; i < repeat; i++) list.push(...(i % 2 ? back : there.slice(1)))
    clips[name] = clipOf(list, false)
  }
  return { width: w, height: h, png: writePng(w, h, pixels), frameWidth: width, frameHeight: height, all: clipOf(times.map((_, i) => i), true), clips }
}

/** RGBA with straight alpha. */
export function writePng(width: number, height: number, pixels: Uint8Array): Uint8Array {
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) raw.set(pixels.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1)
  const chunk = (name: string, data: Uint8Array) => {
    const out = Buffer.alloc(data.length + 12)
    out.writeUInt32BE(data.length, 0)
    out.write(name, 4, 'latin1')
    out.set(data, 8)
    out.writeUInt32BE(Number(Bun.hash.crc32(out.subarray(4, data.length + 8))), data.length + 8)
    return out
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4)
  head[8] = 8; head[9] = 6
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', new Uint8Array(0))])
}
