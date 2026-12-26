import { beforeAll, describe, expect, test } from 'bun:test'
import { Canvas, Circle, color, curved, Drawing, grid, isometric, Mesh, Pen, Rect, Scene, Sheet } from '../packages/glyde/src'
import type { Atlas } from '../packages/glyde/src/gpu/atlas'
import { GLOW, KIND, PROGRAM, Quads, settled, STRIDE } from '../packages/glyde/src/gpu/quads'
import { setMeasurer } from '../packages/glyde/src/ui/text'

beforeAll(() => setMeasurer({ width: (t) => t.length * 10, baseline: () => 18 }))
const atlas = { get: (text: string) => (text === 'too long' ? null : { u: 0, v: 0, width: text.length, height: 1, originX: 0, originY: 0, image: false }) } as unknown as Atlas
const paper = () => { const quads = new Quads(); return { quads, pen: new Pen({ quads, atlas: null, grid: { zoom: 1, middleX: 0, middleY: 0 } }) } }
const row = (q: Quads, i: number) => [...q.floats.subarray(i * STRIDE, i * STRIDE + 4)].map((v) => Math.round(v * 100) / 100)
const kind = (q: Quads, i: number) => q.floats[i * STRIDE + 20]

describe('a pen', () => {
  test('counts from places in places', () => {
    const { quads, pen } = paper()
    pen.at({ x: 100, scale: 2 }, (g) => {
      g.rect(10, 0, 4, 6, '#fff')
      g.at({ x: 10, rotation: Math.PI / 2 }, () => g.circle(5, 0, 1, '#fff'))
    })
    pen.rect(1, 2, 2, 2, '#fff')
    expect([row(quads, 0), row(quads, 1), row(quads, 2)]).toEqual([[120, 0, 4, 6], [120, 10, 2, 2], [1, 2, 1, 1]])
  })
  test('comes back from a place, a mask and a blend, also when something goes wrong', () => {
    const { quads, pen } = paper()
    expect(() => pen.at({ x: 50 }, () => pen.mask((m) => m.circle(0, 0, 5, '#fff'), () => pen.blend('multiply', () => { throw new Error('mine') })))).toThrow('mine')
    pen.rect(0, 0, 2, 2, '#fff')
    expect(row(quads, 0)).toEqual([0, 0, 1, 1])
    expect(quads.batches).toMatchObject([{ blend: 'normal', mask: -1 }])
  })
  test('draws curves through their points, and borders below', () => {
    const square = [0, 0, 10, 0, 10, 10, 0, 10], round = curved(square), open = curved(square, false)
    for (let i = 0; i < 8; i += 2) expect(round.slice(i * 6, i * 6 + 2)).toEqual(square.slice(i, i + 2))
    // Bent outwards between them, and an open one ends where it ends.
    expect(Math.min(...round)).toBeLessThan(-1)
    expect([open.slice(0, 2), open.slice(-2)]).toEqual([[0, 0], [0, 10]])
    expect(curved([1, 2, 3, 4])).toEqual([1, 2, 3, 4])
    const { quads, pen } = paper()
    pen.curve(square, '#fff', { border: '#000', borderWidth: 2 })
    expect(quads.batches.map((b) => [b.count, b.program])).toEqual([[24, PROGRAM.quads], [22, PROGRAM.pieces]])
    pen.line(square, '#fff', { round: true, border: '#000' })
    expect(quads.batches.at(-1)).toMatchObject({ count: 36, program: PROGRAM.quads })
  })
  test('joins what can be drawn at once, and only that', () => {
    const { quads, pen } = paper()
    pen.rect(0, 0, 2, 2, '#fff'); pen.circle(0, 0, 2, '#fff'); pen.line([0, 0, 9, 9], '#fff')
    pen.blend('add', (g) => g.rect(0, 0, 2, 2, '#fff'))
    pen.blend('screen', (g) => g.rect(0, 0, 2, 2, '#fff'))
    pen.polygon([0, 0, 9, 0, 9, 9], '#fff')
    pen.mesh({ points: [0, 0, 9, 0, 9, 9] })
    pen.mask((m) => m.rect(0, 0, 2, 2, '#fff'), (g) => g.rect(0, 0, 2, 2, '#fff'))
    expect(quads.batches.map((b) => [b.count, b.program, b.blend, b.mask])).toEqual([
      [4, PROGRAM.quads, 'normal', -1], [1, PROGRAM.quads, 'screen', -1], [1, PROGRAM.pieces, 'normal', -1], [1, PROGRAM.mesh, 'normal', -1], [1, PROGRAM.quads, 'normal', 0],
    ])
    expect(kind(quads, 3)).toBe(KIND.shape | GLOW)
  })
  test('masks know what they are inside of', () => {
    const { quads, pen } = paper()
    const spot = (g: Pen) => g.circle(0, 0, 5, '#fff')
    pen.mask(spot, () => { pen.mask(spot, spot); pen.mask(spot, spot, { outside: true }); spot(pen) })
    pen.mask(spot, spot)
    expect(quads.masks.map((m) => m.inside)).toEqual([-1, 0, 0, -1])
    expect(quads.batches.map((b) => b.mask)).toEqual([1, 2, 0, 3])
    // Outside: all of it, and then the shape taken away.
    expect(quads.masks[2].quads.batches.map((b) => b.blend)).toEqual(['normal', 'erase'])
    expect(() => pen.mask(() => pen.mask(spot, spot), spot)).toThrow('cannot have a mask')
  })
  test('text without an atlas is put in its place later', () => {
    const { quads, pen } = paper()
    pen.text('one', 0, 0); pen.rect(0, 0, 2, 2, '#fff'); pen.text('three', 5, 0); pen.blend('erase', () => pen.text('four', 5, 0)); pen.text('', 0, 0)
    pen.mask((m) => m.text('hole', 0, 0), () => pen.rect(0, 0, 8, 8, '#fff'))
    const done = settled(quads, atlas)!
    expect(Array.from({ length: done.count }, (_, i) => kind(done, i))).toEqual([1, 0, 1, 1, 0])
    expect(done.batches.map((b) => [b.count, b.blend, b.mask])).toEqual([[3, 'normal', -1], [1, 'erase', -1], [1, 'normal', 0]])
    expect(done.masks[0].quads.count).toBe(1)
    pen.text('too long', 0, 0)
    expect(settled(quads, atlas)).toBeNull()
  })
})

describe('in a scene', () => {
  class Hand extends Scene {
    low = this.add(new Rect(1, 1, '#fff'))
    mid = this.add(new Drawing((g) => g.rect(1, 0, 2, 2, '#fff'), { x: 7, scale: 2, z: 1 }))
    high = this.add(new Circle(3, '#fff', { z: 2 }))
    override draw(g: Pen) { const { x, y } = g.place(this.mid); g.rect(x, y, 20, 20, '#fff') }
  }
  test('a Drawing is between the others, and `draw` over all of them', () => {
    const quads = new Quads()
    expect(new Hand().paint(quads, 1)).toBe(true)
    expect([0, 1, 2, 3].map((i) => row(quads, i))).toEqual([[0, 0, 0.5, 0.5], [9, 0, 2, 2], [0, 0, 3, 3], [7, 0, 10, 10]])
  })
  test('also in a tilted one, at the place in the picture', () => {
    const scene = new Hand(), quads = new Quads()
    scene.view = isometric()
    scene.paint(quads, 1)
    const p = scene.view.project(7, 0, 0, 0)
    expect(row(quads, quads.count - 1).slice(0, 2)).toEqual([p.x, p.y].map((v) => Math.round(v * 100) / 100))
    expect(quads.count).toBe(4)
  })
})

describe('bent pictures', () => {
  test('a net has soft edges only around it', () => {
    const net = grid(3, 2, (u, v) => [u * 30, v * 20]), quads = new Quads(), scene = new Scene()
    scene.add(new Mesh(null, net))
    scene.paint(quads, 1)
    expect(quads.count).toBe(12)
    let sides = 0
    for (let i = 0; i < 12; i++) for (let f = quads.floats[i * STRIDE + 19]; f; f >>= 1) sides += f & 1
    expect(sides).toBe(10)
    expect(grid(3, 2, () => [0, 0]).triangles).toBe(net.triangles)
  })
  test('all triangles go around the same way, whichever way they come', () => {
    const q = new Quads()
    q.bend(0, 0, 0, 10, 10, 0, 0, 0, 0, 1, 1, 0, 1, 2, 3, 1, false, null, [0, 0, 1, 1])
    q.bend(0, 0, 10, 0, 0, 10, 0, 0, 1, 0, 0, 1, 1, 3, 2, 4, false, null, [0, 0, 1, 1])
    expect([...q.floats.subarray(0, STRIDE)]).toEqual([...q.floats.subarray(STRIDE, STRIDE * 2)])
  })
  test('without places of its own, the picture is as large as the points reach', () => {
    const q = new Quads(), sheet = Sheet.empty(8, 4)
    new Pen({ quads: q, atlas: null, grid: { zoom: 1, middleX: 0, middleY: 0 } }).mesh({ points: [10, 10, 30, 10, 30, 20] }, sheet)
    expect([...q.floats.subarray(6, 12)].sort()).toEqual([0, 0, 4, 8, 8, 0].sort())
  })
})

describe('pictures', () => {
  test('pixels can be read and changed', () => {
    const s = Sheet.empty(3, 2)
    expect(s.getPixel(1, 1)).toBe(0)
    s.setPixel(1, 1, '#ff8000'); s.setPixel(2, 1, '#0000ff80'); s.setPixel(3, 0, '#fff'); s.setPixel(-1, 0, '#fff')
    expect([s.getPixel(1.9, 1), s.getPixel(2, 1), s.getPixel(3, 0), s.getPixel(0, 0)]).toEqual([color('#ff8000'), color('#0000ff80'), 0, 0])
    expect(s.version).toBe(2)
  })
  test('a canvas gives the renderer only what is new', () => {
    const c = new Canvas(10, 20)
    expect(c.take()).toMatchObject({ ground: 0 })
    expect(c.take()).toBeNull()
    c.draw((g) => g.circle(1, 1, 1, '#fff'))
    expect(c.take()).toMatchObject({ ground: null, quads: { count: 1 } })
    c.draw((g) => g.text('later', 1, 1))
    c.clear('#ff0000')
    expect(c.take()).toMatchObject({ ground: color('#ff0000'), quads: { count: 0, missing: [] } })
    expect([c.width, c.frameHeight, c.rect(0)]).toEqual([10, 20, [0, 0, 10, 20]])
    expect(() => new Canvas(0, 5)).toThrow('needs a size')
  })
  test('a lost canvas can be drawn again', () => {
    const c = new Canvas(10, 10, { restore: (g) => { g.rect(5, 5, 2, 2, '#fff'); g.rect(1, 1, 2, 2, '#fff') } })
    c.draw((g) => g.circle(1, 1, 1, '#fff'))
    c.lost()
    expect(c.take()).toMatchObject({ ground: 0, quads: { count: 2 } })
  })
})
