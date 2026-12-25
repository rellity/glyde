import { deflateSync, inflateSync } from 'node:zlib'

/** Reads PNG files into premultiplied pixels. */
export function readPng(bytes: Uint8Array): { width: number; height: number; pixels: Uint8ClampedArray<ArrayBuffer> } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.length < 33 || view.getUint32(0) !== 0x89504e47) throw new Error('Not a PNG file. Native builds load PNG images only.')
  let width = 0, height = 0, depth = 0, type = 0
  let palette = new Uint8Array(0), clear = new Uint8Array(0)
  const data: Uint8Array[] = []
  for (let at = 8; at < bytes.length;) {
    const size = view.getUint32(at)
    const name = String.fromCharCode(...bytes.subarray(at + 4, at + 8))
    const body = bytes.subarray(at + 8, at + 8 + size)
    if (name === 'IHDR') {
      width = view.getUint32(at + 8)
      height = view.getUint32(at + 12)
      ;[depth, type] = body.subarray(8)
      if (body[12]) throw new Error('Interlaced PNG files are not supported')
      if (depth === 16) throw new Error('PNG files with 16 bits per channel are not supported')
    } else if (name === 'PLTE') palette = body.slice()
    else if (name === 'tRNS') clear = body.slice()
    else if (name === 'IDAT') data.push(body)
    else if (name === 'IEND') break
    at += size + 12
  }
  const parts = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type]!
  const raw = inflateSync(Buffer.concat(data))
  const step = Math.max(1, parts * depth / 8)
  const stride = Math.ceil(width * parts * depth / 8)
  let line = new Uint8Array(stride), above = new Uint8Array(stride)
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1)
    const filter = raw[start]
    for (let i = 0; i < stride; i++) {
      const a = i >= step ? line[i - step] : 0, b = above[i], c = i >= step ? above[i - step] : 0
      let guess = 0
      if (filter === 1) guess = a
      else if (filter === 2) guess = b
      else if (filter === 3) guess = (a + b) >> 1
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
        guess = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      line[i] = raw[start + 1 + i] + guess
    }
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4
      let r, g, b, a = 255
      if (type === 6 || type === 2) {
        [r, g, b] = line.subarray(x * step, x * step + 3)
        if (type === 6) a = line[x * 4 + 3]
        else if (clear.length && r === clear[1] && g === clear[3] && b === clear[5]) a = 0
      } else {
        const bit = x * depth * parts
        const v = depth === 8 ? line[x * step] : (line[bit >> 3] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1)
        if (type === 3) {
          r = palette[v * 3]; g = palette[v * 3 + 1]; b = palette[v * 3 + 2]
          a = clear[v] ?? 255
        } else {
          r = g = b = v * 255 / ((1 << depth) - 1)
          if (type === 4) a = line[x * 2 + 1]
          else if (clear.length && v === clear[1]) a = 0
        }
      }
      pixels[at] = r * a / 255; pixels[at + 1] = g * a / 255; pixels[at + 2] = b * a / 255; pixels[at + 3] = a
    }
    ;[line, above] = [above, line]
  }
  return { width, height, pixels }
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
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 6 })), chunk('IEND', new Uint8Array(0))])
}
