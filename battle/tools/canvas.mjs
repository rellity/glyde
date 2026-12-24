// A small canvas for placeholder art. It writes PNG files without any library.
import { writeFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'

export class Art {
  constructor(w, h) { this.w = w; this.h = h; this.px = new Uint32Array(w * h) }
  set(x, y, c) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = c }
  get(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.px[y * this.w + x] : 0 }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c) }
  /** Filled ellipse, lit from the top left. */
  ball(cx, cy, rx, ry, base, light = base, dark = base) {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      const u = (x - cx) / rx, v = (y - cy) / ry
      if (u * u + v * v > 1) continue
      const lit = -u * 0.6 - v * 0.8
      this.set(x, y, lit > 0.45 ? light : lit < -0.4 ? dark : base)
    }
  }
  line(x0, y0, x1, y1, c, thick = 1) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1)
    for (let i = 0; i <= n; i++) this.rect(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), thick, thick, c)
  }
  poly(points, c) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      let inside = false
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [xi, yi] = points[i], [xj, yj] = points[j]
        if (yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside
      }
      if (inside) this.set(x, y, c)
    }
  }
  outline(c = 0x1a1426) {
    const old = this.px.slice()
    const at = (x, y) => (x >= 0 && y >= 0 && x < this.w && y < this.h ? old[y * this.w + x] : 0)
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (!at(x, y) && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1))) this.set(x, y, c)
    }
    return this
  }
  turned() { const o = new Art(this.w, this.h); for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) o.set(this.h - 1 - y, x, this.get(x, y)); return o }
  paste(src, ox, oy) { for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) if (src.get(x, y)) this.set(ox + x, oy + y, src.get(x, y)) }
  save(file) {
    const raw = Buffer.alloc((this.w * 4 + 1) * this.h)
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const c = this.get(x, y), at = y * (this.w * 4 + 1) + 1 + x * 4
      if (c) raw.set([c >> 16 & 255, c >> 8 & 255, c & 255, 255], at)
    }
    const chunk = (type, data) => {
      const body = Buffer.concat([Buffer.from(type), data]), size = Buffer.alloc(4), crc = Buffer.alloc(4)
      size.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(body))
      return Buffer.concat([size, body, crc])
    }
    const head = Buffer.alloc(13)
    head.writeUInt32BE(this.w, 0); head.writeUInt32BE(this.h, 4); head.set([8, 6, 0, 0, 0], 8)
    writeFileSync(file, Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]))
  }
}
