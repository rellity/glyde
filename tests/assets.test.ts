import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { clip, column, Font, Label, Sheet, slice, Sprite, text, type Clip } from '../packages/glyde/src'
import { aseprite } from '../packages/glyde/src/aseprite'
import { KIND, Quads, STRIDE } from '../packages/glyde/src/gpu/quads'
import { facesOf, fontInfo } from '../packages/glyde/src/native/ttf'
import { readPng } from '../packages/glyde/src/native/png'
import { readAseprite } from '../packages/glyde/src/tool/aseprite'
import { build } from '../packages/glyde/src/tool/build'
import { layout } from '../packages/glyde/src/ui/layout'
import { paintUI } from '../packages/glyde/src/ui/paint'
import { setMeasurer } from '../packages/glyde/src/ui/text'
import { writeAseprite, type Art } from './aseprite'

beforeAll(() => setMeasurer({ width: (t) => t.length * 10, baseline: () => 18 }))
const read = (o: Art) => readAseprite(writeAseprite(o))
/** The pixels of a frame as text, one letter each. */
const show = (d: ReturnType<typeof readAseprite>, frame: number) => {
  const { pixels, width } = readPng(d.png)
  const left = frame * d.frameWidth % width, top = Math.floor(frame * d.frameWidth / width) * d.frameHeight
  return Array.from({ length: d.frameHeight }, (_, y) => Array.from({ length: d.frameWidth }, (_, x) => {
    const [r, g, b, a] = pixels.subarray(((top + y) * width + left + x) * 4)
    return !a ? '.' : r > 200 && g > 200 ? 'w' : r > 200 ? 'r' : g > 200 ? 'g' : b > 200 ? 'b' : '?'
  }).join('')).join('/')
}
const red = [255, 0, 0, 255], green = [0, 255, 0, 255], blue = [0, 0, 255, 255]
const fill = (n: number, c: number[]) => Array.from({ length: n }, () => c).flat()

describe('Aseprite', () => {
  test('layers, linked pictures, places outside, and what is hidden', () => {
    const d = read({
      width: 4, height: 2,
      layers: [{ name: 'back' }, { name: 'group', group: true, hidden: true }, { name: 'inside', level: 1 }, { name: 'front' }, { name: 'photo', reference: true }],
      frames: [
        { cels: [{ layer: 0, w: 4, h: 2, pixels: fill(8, red) }, { layer: 2, w: 1, h: 1, pixels: blue }, { layer: 3, x: 3, y: -1, w: 3, h: 2, pixels: fill(6, green) }] },
        { ms: 250, cels: [{ layer: 0, link: 0 }, { layer: 4, w: 4, h: 2, pixels: fill(8, blue) }] },
        { cels: [{ layer: 3, x: 1, y: 1, w: 1, h: 1, pixels: green, raw: true }] },
      ],
    })
    expect([d.width, d.height, d.frameWidth, d.frameHeight]).toEqual([12, 2, 4, 2])
    expect([show(d, 0), show(d, 1), show(d, 2)]).toEqual(['rrrg/rrrr', 'rrrr/rrrr', '..../.g..'])
    expect(d.all).toEqual({ frames: [0, 1, 2], fps: 10, loop: true, times: [0.1, 0.25, 0.1] })
  })
  test('colors from a palette, old and new, and shades of grey', () => {
    const palette = [[9, 9, 9, 255], [255, 0, 0, 255], [0, 255, 0, 255]]
    const picture = { width: 3, height: 1, depth: 8, clear: 0, palette, layers: [{ name: 'a' }], frames: [{ cels: [{ layer: 0, w: 3, h: 1, pixels: [0, 1, 2] }] }] }
    expect(show(read(picture), 0)).toBe('.rg')
    expect(show(read({ ...picture, oldPalette: true }), 0)).toBe('.rg')
    // The color that means clear is a color like any other on a background.
    expect(show(read({ ...picture, layers: [{ name: 'a', background: true }] }), 0)).toBe('?rg')
    expect(show(read({ width: 2, height: 1, depth: 16, layers: [{ name: 'a' }], frames: [{ cels: [{ layer: 0, w: 2, h: 1, pixels: [255, 255, 255, 0] }] }] }), 0)).toBe('w.')
  })
  test('opacity of pictures, layers and groups, and the order by z', () => {
    const one = (o: Partial<Art>, layers: Art['layers'], cels: Art['frames'][0]['cels']) => { const p = readPng(read({ width: 1, height: 1, layers, frames: [{ cels }], ...o }).png).pixels; return [...p] }
    const cel = { w: 1, h: 1, pixels: red }
    expect(one({}, [{ name: 'a', opacity: 128 }], [{ ...cel, layer: 0, opacity: 128 }])[3]).toBe(64)
    expect(one({ flags: 0 }, [{ name: 'a', opacity: 128 }], [{ ...cel, layer: 0 }])[3]).toBe(255)
    const group = [{ name: 'g', group: true, opacity: 128 }, { name: 'a', level: 1 }]
    expect(one({ flags: 3 }, group, [{ ...cel, layer: 1 }])[3]).toBe(128)
    expect(one({ flags: 1 }, group, [{ ...cel, layer: 1 }])[3]).toBe(255)
    expect(one({}, [{ name: 'a' }, { name: 'b', opacity: 128 }], [{ ...cel, layer: 0 }, { ...cel, layer: 1, pixels: blue }])).toEqual([127, 0, 128, 255])
    const two = [{ name: 'a' }, { name: 'b' }]
    expect(one({}, two, [{ ...cel, layer: 0, z: 1 }, { ...cel, layer: 1, pixels: blue }])[0]).toBe(255)
    expect(one({}, two, [{ ...cel, layer: 0 }, { ...cel, layer: 1, pixels: blue }])[0]).toBe(0)
  })
  test('tags become clips', () => {
    const frames = Array.from({ length: 5 }, (_, i) => ({ ms: i < 3 ? 100 : 50 * i, cels: [] }))
    const { clips } = read({
      width: 1, height: 1, layers: [{ name: 'a' }], frames,
      tags: [{ name: 'run', from: 0, to: 2 }, { name: 'back', from: 0, to: 2, way: 1 }, { name: 'sway', from: 0, to: 2, way: 2 }, { name: 'yaws', from: 0, to: 2, way: 3 }, { name: 'hit', from: 2, to: 4, repeat: 1 }, { name: 'nod', from: 0, to: 2, way: 2, repeat: 2 }, { name: 'zwei', from: 0, to: 1, repeat: 2 }],
    })
    expect(clips.run).toEqual({ frames: [0, 1, 2], fps: 10, loop: true })
    expect([clips.back.frames, clips.sway.frames, clips.yaws.frames]).toEqual([[2, 1, 0], [0, 1, 2, 1], [2, 1, 0, 1]])
    expect(clips.hit).toEqual({ frames: [2, 3, 4], fps: 10, loop: false, times: [0.1, 0.15, 0.2] })
    expect([clips.nod.frames, clips.nod.loop, clips.zwei.frames]).toEqual([[0, 1, 2, 1, 0], false, [0, 1, 0, 1]])
  })
  test('many frames go into several rows', () => {
    const d = read({ width: 600, height: 1, layers: [{ name: 'a' }], frames: Array.from({ length: 5 }, (_, i) => ({ cels: [{ layer: 0, x: i, w: 1, h: 1, pixels: green }] })) })
    expect([d.width, d.height]).toEqual([1800, 2])
    for (let i = 0; i < 5; i++) expect(show(d, i).indexOf('g')).toBe(i)
    const s = Object.assign(new Sheet('', { frameWidth: 600, frameHeight: 1 }), { width: d.width, height: d.height })
    expect(s.rect(4)).toEqual([600, 1, 1200, 2])
  })
  test('says what cannot be used', () => {
    const one = (layer: object) => () => read({ width: 1, height: 1, layers: [{ name: 'Glow', ...layer }], frames: [{ cels: [] }] })
    expect(one({ blend: 16 })).toThrow('"Glow" has the blend mode "addition"')
    expect(one({ tiles: true })).toThrow('made of tiles')
    expect(one({ blend: 16, hidden: true })).not.toThrow()
    expect(() => readAseprite(new Uint8Array(200))).toThrow('not a file of Aseprite')
    expect(() => readAseprite(writeAseprite({ width: 1, height: 1, layers: [], frames: [{}, {}] }).subarray(0, 180))).toThrow('damaged')
    const art = aseprite('hero.aseprite', 'x', 1, 1, clip([0]), { run: clip([0]) })
    expect(art.clips.run.frames).toEqual([0])
    expect(() => art.clips.fly).toThrow('hero.aseprite has no tag "fly". It has: run.')
  })
})

test('frames can have their own length', () => {
  const at = (c: Clip, times: number[]) => times.map((time) => new Sprite(null).play(c, { time }).frame)
  const c = { frames: [7, 8, 9], fps: 10, loop: true, times: [0.1, 0.5, 0.2] }
  expect(at(c, [0, 0.09, 0.1, 0.59, 0.6, 0.79, 0.8, 0.91, 8.65])).toEqual([7, 7, 8, 8, 9, 9, 7, 8, 9])
  expect(at({ ...c, loop: false }, [0.7, 5])).toEqual([9, 9])
})

describe('fonts', () => {
  const file = join(import.meta.dir, 'assets/src/jersey.ttf')
  test('their name for Windows is in the file', async () => {
    expect(fontInfo(await Bun.file(file).bytes())).toEqual({ family: 'Jersey 10', group: 'Jersey 10', weight: 400, italic: false, face: 0 })
    expect(() => fontInfo(new Uint8Array(100))).toThrow('Not a font')
  })

  /** Only the tables that say what it is. */
  test('a font file with several weights in it', () => {
    const name = 'Tiny', names = [0, 1, 18, 3, 1, 0x409, 1, name.length * 2, 0, ...[...name].map((c) => c.charCodeAt(0))]
    const axis = (tag: string, usual: number) => [tag.charCodeAt(0) << 8 | tag.charCodeAt(1), tag.charCodeAt(2) << 8 | tag.charCodeAt(3), 0, 0, usual, 0, 1000, 0, 0, 0]
    const kinds = [[400, 100], [700, 100], [700, 75], [900, 100]]
    const change = [1, 0, 16, 2, 2, 20, kinds.length, 12, ...axis('wght', 400), ...axis('wdth', 100), ...kinds.flatMap(([w, d]) => [0, 0, w, 0, d, 0])]
    const table = (tag: string, at: number, of: number[]) => [tag.charCodeAt(0) << 8 | tag.charCodeAt(1), tag.charCodeAt(2) << 8 | tag.charCodeAt(3), 0, 0, 0, at, 0, of.length * 2]
    const at = 12 + 2 * 16, all = [1, 0, 2, 0, 0, 0, ...table('name', at, names), ...table('fvar', at + names.length * 2, change), ...names, ...change]
    const file = new Uint8Array(all.flatMap((n) => [n >> 8, n & 255]))
    // Not the narrow one, and the first one once.
    expect(facesOf((from, length) => file.subarray(from, from + length)).map((f) => [f.family, f.weight, f.face])).toEqual([['Tiny', 400, 0], ['Tiny', 700, 2 << 16], ['Tiny', 900, 4 << 16]])
  })
  test('have the weight of their file, also for what is inside', () => {
    const title = new Font('./some/title-a1b2.ttf')
    expect(title.family).toBe('"glyde-title-a1b2", system-ui, sans-serif')
    const inner = text(['a', { text: 'b', weight: 900 }, { text: 'c', font: 'serif', weight: 900 }], { weight: 800 })
    const plain = text('x', { font: 'serif' })
    layout(column({ font: title, weight: 700 }, [inner, plain]), 100, 100)
    expect([inner.font.weight, ...inner.marks!.map((m) => m.font.weight)]).toEqual([400, 400, 400, 900])
    expect([plain.font.family, plain.font.weight]).toEqual(['serif', 400])
    expect(new Label('', { font: title }).font).toBe(title)
  })
})

describe('slices', () => {
  const sheet = Object.assign(new Sheet('x'), { width: 30, height: 20 })
  const paint = (w: number, h: number, dpr = 1, options = {}) => {
    const q = new Quads()
    const root = column({ width: 1000, height: 1000 }, [column({ width: w, height: h, fill: slice(sheet, [4, 6], { scale: 2, ...options }) })])
    layout(root, 1000, 1000)
    paintUI(root, q, null as never, dpr, () => {})
    return Array.from({ length: q.count }, (_, i) => { const f = q.floats.subarray(i * STRIDE, (i + 1) * STRIDE); return { left: f[0] - f[2], top: f[1] - f[3], right: f[0] + f[2], bottom: f[1] + f[3], uv: [...f.subarray(8, 12)], kind: f[20] } })
  }
  test('corners keep their size', () => {
    const q = paint(100, 60)
    expect(q.length).toBe(9)
    expect(q[0]).toEqual({ left: 0, top: 0, right: 12, bottom: 8, uv: [0, 0, 6, 4], kind: KIND.sprite })
    expect(q[4]).toEqual({ left: 12, top: 8, right: 88, bottom: 52, uv: [6, 4, 24, 16], kind: KIND.sprite })
    expect(q[8].uv).toEqual([24, 16, 30, 20])
  })
  test('there are no gaps on screens of any density, and small boxes get small corners', () => {
    for (const dpr of [1, 1.25, 1.5, 2.6]) for (const [w, h] of [[77, 33], [10, 60], [5, 5]]) {
      let area = 0
      const q = paint(w, h, dpr)
      for (const p of q) { area += (p.right - p.left) * (p.bottom - p.top); for (const v of [p.left, p.top, p.right, p.bottom]) expect(v).toBe(Math.round(v)) }
      expect(area).toBe(Math.round(w * dpr) * Math.round(h * dpr))
    }
  })
})

describe('building', () => {
  let folder = ''
  afterAll(() => rm(folder, { recursive: true, force: true }))
  const make = async (main: string, files: Record<string, Uint8Array> = {}) => {
    folder ||= await mkdtemp(join(tmpdir(), 'glyde-assets-'))
    await Bun.write(join(folder, 'src/main.ts'), main)
    for (const [name, bytes] of Object.entries(files)) await Bun.write(join(folder, 'src', name), bytes)
    return build({ root: folder, target: 'web', dev: true })
  }
  const failure = (p: Promise<unknown>) => p.then(() => '', (e) => (e instanceof AggregateError ? e.errors.join() : String(e)))
  const hero = writeAseprite({ width: 2, height: 2, layers: [{ name: 'a' }], frames: [{ cels: [{ layer: 0, w: 1, h: 1, pixels: red }] }, {}], tags: [{ name: 'run', from: 0, to: 1 }] })
  test('a drawing gives a picture and its clips', async () => {
    const { files } = await make(`import hero from './hero.aseprite'\nimport font from './a.ttf'\nexport default class { main() { console.log(hero.clips.run, font) } }`, { 'hero.aseprite': hero, 'a.ttf': new Uint8Array(4) })
    const names = [...files.keys()]
    const png = names.find((n) => /^hero-\w+\.png$/.test(n))
    expect(png).toBeDefined()
    expect(names.some((n) => /^a-\w+\.ttf$/.test(n))).toBe(true)
    expect(readPng(new Uint8Array(await files.get(png!)!.arrayBuffer())).width).toBe(4)
    expect(await files.get('game.js')!.text()).toContain(png!)
  })
  test('says which file is wrong', async () => {
    expect(await failure(make(`import a from './b.aseprite'\nexport default class { main() { console.log(a) } }`, { 'b.aseprite': new Uint8Array(300) }))).toContain('b.aseprite: This is not a file of Aseprite')
    expect(await failure(make(`import a from './b.woff2'\nexport default class { main() { console.log(a) } }`, { 'b.woff2': new Uint8Array(3) }))).toContain('Use the .ttf or .otf file')
  })
})
