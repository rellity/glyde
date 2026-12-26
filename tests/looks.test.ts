import { beforeAll, describe, expect, test } from 'bun:test'
import { Backdrop, Circle, Group, Line, Particles, Rect, Scene, Sheet, simulate, Trail } from '../packages/glyde/src'
import { GLOW, KIND, Quads, STRIDE } from '../packages/glyde/src/gpu/quads'
import { stroke } from '../packages/glyde/src/line'
import { setMeasurer } from '../packages/glyde/src/ui/text'

beforeAll(() => setMeasurer({ width: (t) => t.length * 10, baseline: () => 18 }))
const drawn = (scene: Scene, blend = 1) => {
  const q = new Quads()
  scene.paint(q, blend)
  return Array.from({ length: q.count }, (_, i) => {
    const f = q.floats.subarray(i * STRIDE, (i + 1) * STRIDE)
    return { x: f[0], y: f[1], hx: f[2], hy: f[3], from: f[4], to: f[5], turn: f[6], uv: [...f.subarray(8, 12)], kind: f[20] }
  })
}

describe('lines', () => {
  test('pieces lean the same way where they meet', () => {
    const q = new Quads()
    const at = (x: number, y: number) => ({ x, y, half: 2, color: 0xffffffff })
    stroke(q, [at(0, 0), at(10, 0), at(10, 10), at(0, 10)], false, false)
    const lean = [0, 1, 2].map((i) => [...q.floats.subarray(i * STRIDE + 8, i * STRIDE + 12)].map((v) => Math.round(v * 100) / 100))
    expect(lean).toEqual([[0, 0, 0.71, 0.71], [0.71, 0.71, -0.71, 0.71], [-0.71, 0.71, 0, 0]])
  })
  test('turning back gives round ends, and no length gives a dot or nothing', () => {
    const q = new Quads()
    const at = (x: number) => ({ x, y: 0, half: 2, color: 0xffffffff })
    stroke(q, [at(0), at(10), at(0)], false, false)
    expect([...q.floats.subarray(8, 12)]).toEqual([0, 0, 0, 0])
    q.clear(); stroke(q, [at(3), at(3)], false, false)
    expect(q.count).toBe(1)
    q.clear(); stroke(q, [], true, false)
    expect(q.count).toBe(0)
  })
  test('a line is where its place says, and light is marked', () => {
    class S extends Scene {
      a = this.add(new Line([0, 0, 10, 0], '#fff', { x: 5, rotation: Math.PI / 2, scale: 2, glow: true }))
      b = this.add(new Circle(4, '#fff', { glow: true }))
    }
    const [l, dot] = drawn(new S())
    expect(dot.kind).toBe(KIND.shape + GLOW)
    expect(l.kind).toBe(KIND.line + GLOW)
    expect([l.x, l.y, l.hx, l.hy, l.from].map((v) => +v.toFixed(3))).toEqual([5, 0, 5, 20, 2])
  })
})

describe('trails', () => {
  class Fly extends Scene {
    fly = this.add(new Group())
    trail = this.fly.add(new Trail({ seconds: 0.25, width: 8 }))
    fast = 400
    step(dt: number) { this.fly.x += this.fast * dt }
  }
  test('it is as long as its seconds say, and ends where the thing is drawn', () => {
    const s = simulate(new Fly(), 2)
    const reach = (blend: number) => { const l = drawn(s, blend); return [Math.min(...l.map((q) => q.x)), Math.max(...l.map((q) => q.hx))] }
    const x = s.fly.x
    expect(reach(1)[1]).toBeCloseTo(x, 1)
    expect(reach(1)[1] - reach(1)[0]).toBeCloseTo(100, 0)
    expect(reach(0.5)[1]).toBeCloseTo(x - 400 / 240, 1)
    expect(reach(0.5)[1] - reach(0.5)[0]).toBeCloseTo(100, 0)
  })
  test('it goes away when the thing stands still, and never collects points', () => {
    const s = simulate(new Fly(), 1)
    s.fast = 0
    simulate(s, 1)
    expect(s.trail.points.length).toBe(3)
    expect(drawn(s).length).toBe(0)
    s.fast = 60
    simulate(s, 20)
    expect(s.trail.points.length).toBeLessThan(60)
  })
  test('two things do not share one', () => {
    expect(new Trail().points).not.toBe(new Trail().points)
  })
})

describe('backdrops', () => {
  const sheet = Object.assign(new Sheet(''), { width: 100, height: 50 })
  const make = (values: object, x = 0) => {
    class S extends Scene { enter() { this.add(new Backdrop(sheet, values)) } }
    const s = simulate(new S(), 1)
    s.camera.width = 400; s.camera.height = 200; s.camera.x = x
    return drawn(s)
  }
  test('they follow the camera as much as they should', () => {
    expect(make({ follow: 1 })[0].x).toBe(0)
    expect(make({ follow: 0 }, 1000)[0].x).toBe(1000)
    expect(make({ follow: 0.25 }, 100)[0].x).toBe(75)
    expect(make({ follow: 1 }, 1000)).toEqual([])
    expect(make({ follow: 1, driftX: 30 })[0].x).toBe(30)
  })
  test('copies fill the screen, and no more', () => {
    for (const x of [0, 13, -977]) {
      const q = make({ repeat: 'x', follow: 0.5 }, x).sort((a, b) => a.x - b.x)
      expect(q.length).toBeLessThanOrEqual(5)
      expect(q[0].x - q[0].hx).toBeLessThanOrEqual(x - 200)
      expect(q.at(-1)!.x + q.at(-1)!.hx).toBeGreaterThanOrEqual(x + 200)
      for (let i = 1; i < q.length; i++) expect(q[i].x - q[i].hx).toBe(q[i - 1].x + q[i - 1].hx)
    }
    expect(make({ repeat: 'both' }).length).toBeGreaterThanOrEqual(20)
  })
  test('they are behind everything else', () => {
    class S extends Scene {
      a = this.add(new Rect(5, 5, '#fff'))
      b = this.add(new Backdrop(sheet))
    }
    expect(drawn(new S()).map((q) => q.kind)).toEqual([KIND.sprite, KIND.shape])
  })
  test('particles can glow', () => {
    class S extends Scene { p = this.add(new Particles({ glow: true })) }
    const s = new S()
    s.p.burst(0, 0, 3)
    expect(drawn(s).map((q) => q.kind)).toEqual([8, 8, 8])
  })
})
