// Reads OGG files with Vorbis sound, for systems that cannot do it themselves.
// Written after the Vorbis I specification. Names follow it where they help to compare.

const bitsFor = (v: number): number => 32 - Math.clz32(v)
class Broken extends Error { constructor(what: string) { super(`This OGG file is broken: ${what}`) } }

/** Reads numbers of any width, lowest bit first. */
class Bits {
  at = 0
  readonly end: number
  constructor(private data: Uint8Array) { this.end = data.length * 8 }
  get over(): boolean { return this.at > this.end }
  /** Up to 24 bits, without going on. After the end come zeros. */
  peek(count: number): number {
    const { data } = this, i = this.at >> 3
    const v = (data[i] ?? 0) | (data[i + 1] ?? 0) << 8 | (data[i + 2] ?? 0) << 16 | (data[i + 3] ?? 0) << 24
    return (v >>> (this.at & 7)) & ((1 << count) - 1)
  }
  read(count: number): number {
    if (count > 24) { const low = this.read(16); return low + this.read(count - 16) * 65536 }
    const v = this.peek(count)
    this.at += count
    return v
  }
  flag(): boolean { return this.read(1) === 1 }
  float(): number {
    const mantissa = this.read(21), exponent = this.read(10), minus = this.flag()
    return (minus ? -mantissa : mantissa) * 2 ** (exponent - 788)
  }
}

/** The packets of the first Vorbis stream, and how many samples there are in total. */
function unpack(file: Uint8Array): { packets: Uint8Array[]; total: number } {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
  const packets: Uint8Array[] = []
  let serial = -1, total = 0, parts: Uint8Array[] = []
  for (let at = 0; at + 27 <= file.length;) {
    if (view.getUint32(at) !== 0x4f676753) throw new Broken('a page does not start where it should')
    const mine = view.getUint32(at + 14, true), count = file[at + 26], first = at + 27 + count
    let body = first
    const lengths = file.subarray(at + 27, first)
    const size = lengths.reduce((s, v) => s + v, 0)
    if (serial < 0 && isVorbis(file.subarray(body), 1)) serial = mine
    if (mine === serial) {
      // Not finished on the page before, but this one does not go on with it.
      if (!(file[at + 5] & 1)) parts = []
      for (const length of lengths) {
        parts.push(file.subarray(body, body + length))
        body += length
        if (length === 255) continue
        packets.push(parts.length === 1 ? parts[0] : join(parts))
        parts = []
      }
      const samples = view.getUint32(at + 6, true) + view.getInt32(at + 10, true) * 2 ** 32
      if (samples >= 0) total = samples
    }
    at = first + size
  }
  if (serial < 0) throw new Error('Only OGG files with Vorbis sound can be read, not Opus or others')
  return { packets, total }
}
const isVorbis = (p: Uint8Array, kind: number) => p[0] === kind && String.fromCharCode(...p.subarray(1, 7)) === 'vorbis'
function join(parts: Uint8Array[]): Uint8Array {
  const all = new Uint8Array(parts.reduce((s, p) => s + p.length, 0))
  let at = 0
  for (const p of parts) { all.set(p, at); at += p.length }
  return all
}

const FAST = 10

/** Words of different length, and the numbers that each stands for. */
class Codebook {
  readonly dimensions: number
  private entries: number
  /** For the next bits: which entry it is and how long its word, or 0 if it is longer than that. */
  private fast = new Int32Array(1 << FAST)
  /** Pairs: where to go with a 0 and with a 1. Below 0 is an entry. */
  private tree: number[] = [0, 0]
  /** All numbers of all entries. */
  readonly vectors: Float32Array | null = null

  constructor(bits: Bits) {
    if (bits.read(24) !== 0x564342) throw new Broken('no codebook where one should be')
    const dimensions = (this.dimensions = bits.read(16)), entries = (this.entries = bits.read(24))
    const lengths = new Uint8Array(entries)
    if (bits.flag()) {
      let length = bits.read(5) + 1
      for (let i = 0; i < entries; length++) {
        const count = bits.read(bitsFor(entries - i))
        if (i + count > entries || length > 32) throw new Broken('a codebook has too many words')
        lengths.fill(length, i, i + count)
        i += count
      }
    } else {
      const sparse = bits.flag()
      for (let i = 0; i < entries; i++) if (!sparse || bits.flag()) lengths[i] = bits.read(5) + 1
    }
    this.assign(lengths)

    const kind = bits.read(4)
    if (kind > 2) throw new Broken('a codebook of an unknown kind')
    if (!kind) return
    const min = bits.float(), delta = bits.float(), width = bits.read(4) + 1, sums = bits.flag()
    let values = entries * dimensions
    if (kind === 1) {
      values = Math.floor(entries ** (1 / dimensions))
      while ((values + 1) ** dimensions <= entries) values++
      while (values ** dimensions > entries) values--
    }
    const numbers = Float64Array.from({ length: values }, () => bits.read(width))
    const vectors = (this.vectors = new Float32Array(entries * dimensions))
    for (let e = 0; e < entries; e++) {
      let last = 0, divide = 1
      for (let d = 0; d < dimensions; d++) {
        const v = numbers[kind === 1 ? Math.floor(e / divide) % values : e * dimensions + d] * delta + min + last
        vectors[e * dimensions + d] = v
        if (sums) last = v
        divide *= values
      }
    }
  }

  /** Words are not in the file, only their lengths. Each gets the first one that is free. */
  private assign(lengths: Uint8Array): void {
    const next = new Float64Array(33)
    for (let e = 0; e < lengths.length; e++) {
      const length = lengths[e]
      if (!length) continue
      let word = next[length]
      if (word >= 2 ** length) throw new Broken('a codebook has too many words')
      this.put(word, length, e)
      for (let i = length; i > 0; i--) {
        if (next[i] % 2) { next[i] = i === 1 ? next[1] + 1 : next[i - 1] * 2; break }
        next[i]++
      }
      for (let i = length + 1; i < 33; i++) {
        if (Math.floor(next[i] / 2) !== word) break
        word = next[i]
        next[i] = next[i - 1] * 2
      }
    }
  }
  private put(word: number, length: number, entry: number): void {
    const { tree } = this
    let node = 0, turned = 0
    for (let i = length - 1; i >= 0; i--) {
      const bit = Math.floor(word / 2 ** i) % 2
      if (length <= FAST) turned |= bit << (length - 1 - i)
      if (i === 0) tree[node + bit] = -1 - entry
      else {
        if (!tree[node + bit]) { tree[node + bit] = tree.length; tree.push(0, 0) }
        node = tree[node + bit]
      }
    }
    if (length <= FAST) for (let i = turned; i < 1 << FAST; i += 1 << length) this.fast[i] = entry * 64 + length
  }

  /** The next entry, or -1 after the end. */
  next(bits: Bits): number {
    const quick = this.fast[bits.peek(FAST)]
    if (quick) {
      bits.at += quick & 63
      return bits.over ? -1 : quick >> 6
    }
    let node = 0
    do {
      node = this.tree[node + bits.read(1)]
      if (!node || bits.over) return -1
    } while (node > 0)
    return -1 - node
  }
}

/** The rough shape of the spectrum, as a line through some points. */
class Floor {
  private classOf: number[]
  private classes: { size: number; bits: number; book: number; books: number[] }[] = []
  private scale: number
  private xs: number[]
  private order: number[]
  private low: number[] = [0, 0]
  private high: number[] = [0, 0]
  readonly ys: Int32Array
  private final: Int32Array
  private used: Uint8Array

  constructor(bits: Bits, private books: Codebook[]) {
    if (bits.read(16) !== 1) throw new Error('This OGG file was made with a very old encoder. Save it again with a new one')
    this.classOf = Array.from({ length: bits.read(5) }, () => bits.read(4))
    for (let i = 0; i <= Math.max(-1, ...this.classOf); i++) {
      const size = bits.read(3) + 1, wide = bits.read(2), book = wide ? bits.read(8) : -1
      this.classes.push({ size, bits: wide, book, books: Array.from({ length: 1 << wide }, () => bits.read(8) - 1) })
    }
    this.scale = bits.read(2) + 1
    const range = bits.read(4)
    this.xs = [0, 1 << range]
    for (const c of this.classOf) for (let i = 0; i < this.classes[c].size; i++) this.xs.push(bits.read(range))
    const { xs } = this
    this.order = xs.map((_, i) => i).sort((a, b) => xs[a] - xs[b])
    for (let i = 2; i < xs.length; i++) {
      let low = 0, high = 1
      for (let j = 0; j < i; j++) {
        if (xs[j] < xs[i] && xs[j] > xs[low]) low = j
        if (xs[j] > xs[i] && xs[j] < xs[high]) high = j
      }
      this.low.push(low)
      this.high.push(high)
    }
    this.ys = new Int32Array(xs.length)
    this.final = new Int32Array(xs.length)
    this.used = new Uint8Array(xs.length)
  }

  private get range(): number { return [256, 128, 86, 64][this.scale - 1] }

  /** Reads the points of one channel into `ys`. False if it is silent. */
  read(bits: Bits, ys: Int32Array): boolean {
    if (!bits.flag()) return false
    const { range, books } = this
    ys[0] = bits.read(bitsFor(range - 1))
    ys[1] = bits.read(bitsFor(range - 1))
    let at = 2
    for (const c of this.classOf) {
      const { size, bits: wide, book, books: own } = this.classes[c]
      let which = wide ? books[book].next(bits) : 0
      if (which < 0) return false
      for (let i = 0; i < size; i++) {
        const b = own[which & ((1 << wide) - 1)]
        which >>= wide
        const y = b >= 0 ? books[b].next(bits) : 0
        if (y < 0) return false
        ys[at++] = y
      }
    }
    return true
  }

  /** Multiplies a spectrum with the line. */
  apply(ys: Int32Array, out: Float32Array, n: number): void {
    const { xs, low, high, final, used, range, scale } = this
    final[0] = ys[0]; final[1] = ys[1]
    used.fill(0); used[0] = used[1] = 1
    for (let i = 2; i < xs.length; i++) {
      const a = low[i], b = high[i]
      const guess = point(xs[a], final[a], xs[b], final[b], xs[i])
      const y = ys[i], above = range - guess, below = guess, room = Math.min(above, below) * 2
      if (!y) { final[i] = guess; continue }
      used[a] = used[b] = used[i] = 1
      if (y >= room) final[i] = above > below ? y - below + guess : guess - y + above - 1
      else final[i] = y & 1 ? guess - ((y + 1) >> 1) : guess + (y >> 1)
    }
    let x0 = 0, y0 = final[0] * scale
    for (const i of this.order) {
      if (!used[i] || i === 0) continue
      const x1 = xs[i], y1 = final[i] * scale
      line(x0, y0, x1, y1, out, n)
      x0 = x1; y0 = y1
    }
    if (x0 < n) line(x0, y0, n, y0, out, n)
  }
}
const point = (x0: number, y0: number, x1: number, y1: number, x: number): number => {
  const off = Math.trunc(Math.abs(y1 - y0) * (x - x0) / (x1 - x0))
  return y1 < y0 ? y0 - off : y0 + off
}
/** 140 dB in 256 steps. */
const LOUD = Float32Array.from({ length: 256 }, (_, i) => 10 ** ((i - 255) * 140 / 256 / 20))
/** In whole numbers, so that every decoder makes the same line. */
function line(x0: number, y0: number, x1: number, y1: number, out: Float32Array, n: number): void {
  const dx = x1 - x0
  if (dx <= 0) return
  const base = Math.trunc((y1 - y0) / dx), more = Math.abs(y1 - y0) - Math.abs(base) * dx, side = y1 < y0 ? base - 1 : base + 1
  let y = y0, error = 0
  for (let x = x0, end = Math.min(x1, n); x < end; x++) {
    out[x] *= LOUD[y & 255]
    error += more
    if (error >= dx) { error -= dx; y += side } else y += base
  }
}

/** The fine part of the spectrum. */
class Residue {
  private kind: number
  private begin: number
  private end: number
  private size: number
  private count: number
  private book: Codebook
  private books: (Codebook | null)[][]
  constructor(bits: Bits, all: Codebook[]) {
    this.kind = bits.read(16)
    if (this.kind > 2) throw new Broken('a residue of an unknown kind')
    this.begin = bits.read(24)
    this.end = bits.read(24)
    this.size = bits.read(24) + 1
    this.count = bits.read(6) + 1
    this.book = all[bits.read(8)]
    const used = Array.from({ length: this.count }, () => { const low = bits.read(3); return low | (bits.flag() ? bits.read(5) << 3 : 0) })
    this.books = used.map((u) => Array.from({ length: 8 }, (_, i) => (u >> i & 1 ? all[bits.read(8)] : null)))
  }

  /** Then even a silent channel is part of it. */
  get together(): boolean { return this.kind === 2 }

  read(bits: Bits, outs: Float32Array[], n: number): void {
    if (this.kind !== 2) { this.decode(bits, outs, n); return }
    // All channels in turns, as if they were one.
    const count = outs.length, one = (this.woven.length === n * count ? this.woven : (this.woven = new Float32Array(n * count))).fill(0)
    this.decode(bits, [one], n * count)
    for (let c = 0; c < count; c++) for (let i = 0, j = c, out = outs[c]; i < n; i++, j += count) out[i] = one[j]
  }
  private woven = new Float32Array(0)

  private decode(bits: Bits, outs: Float32Array[], n: number): void {
    const { size, book, count, books, kind } = this
    const begin = Math.min(this.begin, n), end = Math.min(this.end, n)
    const parts = Math.floor((end - begin) / size), words = book.dimensions
    const kinds = outs.map(() => new Uint8Array(parts + words))
    for (let pass = 0; pass < 8; pass++) {
      for (let part = 0; part < parts;) {
        if (!pass) for (const k of kinds) {
          let v = book.next(bits)
          if (v < 0) return
          for (let i = words - 1; i >= 0; i--) { k[part + i] = v % count; v = Math.floor(v / count) }
        }
        for (let i = 0; i < words && part < parts; i++, part++) for (let c = 0; c < outs.length; c++) {
          const b = books[kinds[c][part]][pass]
          if (!b) continue
          const { dimensions: d, vectors } = b, out = outs[c]
          if (!vectors) throw new Broken('a codebook without numbers')
          let at = begin + part * size
          if (kind === 0) {
            const step = Math.floor(size / d)
            for (let s = 0; s < step; s++) {
              const e = b.next(bits)
              if (e < 0) return
              for (let j = 0; j < d; j++) out[at + s + j * step] += vectors[e * d + j]
            }
          } else for (const stop = at + size; at < stop;) {
            const e = b.next(bits)
            if (e < 0) return
            for (let j = 0, v = e * d; j < d; j++) out[at++] += vectors[v++]
          }
        }
      }
    }
  }
}

/** From a spectrum of n / 2 to n samples, by way of a complex FFT of a quarter of that. */
export class Inverse {
  private m: number
  private twist: Float64Array
  private turns: Float64Array
  private order: Uint32Array
  private re: Float64Array
  private im: Float64Array
  constructor(readonly n: number) {
    const m = (this.m = n / 2), q = m / 2
    this.twist = new Float64Array(q * 2)
    this.turns = new Float64Array(q)
    this.order = new Uint32Array(q)
    for (let i = 0; i < q; i++) {
      const a = -Math.PI * (8 * i + 1) / (8 * m)
      this.twist[i * 2] = Math.cos(a); this.twist[i * 2 + 1] = Math.sin(a)
      this.order[i] = (this.order[i >> 1] >> 1) | (i & 1 ? q >> 1 : 0)
    }
    for (let i = 0; i < q / 2; i++) { const a = -2 * Math.PI * i / q; this.turns[i * 2] = Math.cos(a); this.turns[i * 2 + 1] = Math.sin(a) }
    this.re = new Float64Array(q)
    this.im = new Float64Array(q)
  }
  run(x: Float32Array, out: Float32Array): void {
    const { m, twist, turns, order, re, im } = this, q = m / 2
    for (let i = 0; i < q; i++) {
      const a = x[2 * i], b = x[m - 1 - 2 * i], c = twist[i * 2], s = twist[i * 2 + 1], to = order[i]
      re[to] = a * c - b * s
      im[to] = a * s + b * c
    }
    for (let half = 1; half < q; half *= 2) {
      const step = q / half // twice as far, because pairs are stored
      for (let from = 0; from < q; from += half * 2) for (let i = from, t = 0; i < from + half; i++, t += step) {
        const j = i + half, c = turns[t], s = turns[t + 1]
        const a = re[j] * c - im[j] * s, b = re[j] * s + im[j] * c
        re[j] = re[i] - a; im[j] = im[i] - b
        re[i] += a; im[i] += b
      }
    }
    // u[2k] and u[m - 1 - 2k], written to where the four quarters of the result want them.
    const h = m / 2
    const put = (i: number, v: number) => {
      if (i >= h) out[i - h] = v
      else out[i + 3 * h] = -v
      out[3 * h - 1 - i] = -v
    }
    for (let k = 0; k < q; k++) {
      const c = twist[k * 2], s = twist[k * 2 + 1]
      put(2 * k, re[k] * c - im[k] * s)
      put(m - 1 - 2 * k, -(re[k] * s + im[k] * c))
    }
  }
}

const slope = (n: number): Float32Array => Float32Array.from({ length: n / 2 }, (_, i) => Math.sin(Math.PI / 2 * Math.sin((i + 0.5) / n * Math.PI) ** 2))

/** Takes a while for long music, so it stops now and then to let the window live. */
export async function readVorbis(file: Uint8Array): Promise<{ channels: Float32Array[]; rate: number }> {
  const { packets, total } = unpack(file)
  const [head, , setup] = packets
  if (!setup || !isVorbis(setup, 5)) throw new Broken('it has no header')
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength)
  const count = head[11], rate = view.getUint32(12, true)
  const sizes = [1 << (head[28] & 15), 1 << (head[28] >> 4)]
  if (!count || !rate || sizes[0] < 64 || sizes[1] > 8192 || sizes[0] > sizes[1]) throw new Broken('its header makes no sense')

  const bits = new Bits(setup)
  bits.at = 7 * 8
  const many = <T>(width: number, make: () => T): T[] => Array.from({ length: bits.read(width) + 1 }, make)
  const books = many(8, () => new Codebook(bits))
  many(6, () => bits.read(16))
  const floors = many(6, () => new Floor(bits, books))
  const residues = many(6, () => new Residue(bits, books))
  const mappings = many(6, () => {
    if (bits.read(16)) throw new Broken('a mapping of an unknown kind')
    const parts = bits.flag() ? bits.read(4) + 1 : 1, wide = bitsFor(count - 1)
    const pairs = bits.flag() ? many(8, () => [bits.read(wide), bits.read(wide)] as const) : []
    bits.read(2)
    const part = Array.from({ length: count }, () => (parts > 1 ? bits.read(4) : 0))
    const uses = Array.from({ length: parts }, () => { bits.read(8); return { floor: floors[bits.read(8)], residue: residues[bits.read(8)] } })
    return { pairs, part, uses }
  })
  const modes = many(6, () => { const long = bits.read(1); bits.read(32); return { long, mapping: mappings[bits.read(8)] } })
  if (bits.over) throw new Broken('its header ends too early')

  const inverse = sizes.map((n) => new Inverse(n)), slopes = sizes.map(slope)
  const channels = Array.from({ length: count }, () => new Float32Array(total))
  const spectra = channels.map(() => new Float32Array(sizes[1] / 2))
  const heights = channels.map(() => new Int32Array(70))
  const loud = channels.map(() => false)
  const now = channels.map(() => new Float32Array(sizes[1]))
  /** The second half of the block before, which the next one is added to. */
  const tail = channels.map(() => new Float32Array(sizes[1] / 2))
  let before = 0, written = 0, pause = performance.now() + 12

  for (let p = 3; p < packets.length && written < total; p++) {
    if (performance.now() > pause) { await new Promise((go) => setTimeout(go)); pause = performance.now() + 12 }
    const b = new Bits(packets[p])
    if (!packets[p].length || b.flag()) continue
    const mode = modes[b.read(bitsFor(modes.length - 1))]
    if (!mode) continue
    const { long, mapping } = mode, n = sizes[long], half = n / 2
    const longBefore = long ? b.read(1) : 0, longAfter = long ? b.read(1) : 0
    for (let c = 0; c < count; c++) loud[c] = mapping.uses[mapping.part[c]].floor.read(b, heights[c])
    const heard = loud.slice()
    for (const [m, a] of mapping.pairs) if (heard[m] || heard[a]) heard[m] = heard[a] = true
    for (const s of spectra) s.fill(0, 0, half)
    mapping.uses.forEach(({ residue }, i) => {
      const outs = spectra.filter((_, c) => mapping.part[c] === i && (residue.together || heard[c]))
      const any = heard.some((h, c) => h && mapping.part[c] === i)
      if (any && outs.length) residue.read(b, outs, half)
    })
    for (let i = mapping.pairs.length - 1; i >= 0; i--) {
      const [m, a] = mapping.pairs[i], M = spectra[m], A = spectra[a]
      for (let k = 0; k < half; k++) {
        const x = M[k], y = A[k]
        if (x > 0) { if (y > 0) A[k] = x - y; else { A[k] = x; M[k] = x + y } }
        else if (y > 0) A[k] = x + y
        else { A[k] = x; M[k] = x - y }
      }
    }
    const rise = slopes[long && longBefore ? 1 : 0], fall = slopes[long && longAfter ? 1 : 0]
    const start = n / 4 - rise.length / 2, end = n * 3 / 4 - fall.length / 2
    for (let c = 0; c < count; c++) {
      const y = now[c]
      if (loud[c]) {
        mapping.uses[mapping.part[c]].floor.apply(heights[c], spectra[c], half)
        inverse[long].run(spectra[c], y)
        y.fill(0, 0, start)
        for (let i = 0; i < rise.length; i++) y[start + i] *= rise[i]
        for (let i = 0; i < fall.length; i++) y[end + i] *= fall[fall.length - 1 - i]
        y.fill(0, end + fall.length, n)
      } else y.fill(0, 0, n)
      if (before) {
        const length = Math.min((before + n) / 4, total - written), shift = (n - before) / 4, out = channels[c], old = tail[c]
        for (let i = 0; i < length; i++) out[written + i] = (i < before / 2 ? old[i] : 0) + (i + shift >= 0 ? y[i + shift] : 0)
      }
      tail[c].set(y.subarray(half, n))
    }
    if (before) written += (before + n) / 4
    before = n
  }
  return { channels: written < total ? channels.map((c) => c.subarray(0, written)) : channels, rate }
}
