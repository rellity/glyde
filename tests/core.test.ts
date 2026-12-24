import { beforeAll, describe, expect, test } from 'bun:test'
import {
  alpha, Body, box, button, column, Component, computed, each, effect, flush, hsl, live, mix, Physics, color, rgb, row, Scene, scope, signal, simulate,
  stack, style, System, text, Transform, when, World, type UINode,
} from '../packages/glyde/src'
import { layout } from '../packages/glyde/src/ui/layout'
import { P, paintColor } from '../packages/glyde/src/ui/style'
import { setMeasurer } from '../packages/glyde/src/ui/text'

// Every character is 10 wide, so layouts can be worked out by hand.
beforeAll(() => setMeasurer({ width: (t) => t.length * 10, baseline: () => 18 }))

describe('signals', () => {
  test('effects run once per change, without glitches', () => {
    const a = signal(1)
    const double = computed(() => a.value * 2)
    const sum = computed(() => a.value + double.value)
    const seen: number[] = []
    const stop = effect(() => { seen.push(sum.value) })
    a.value = 2; a.value = 3
    flush()
    expect(seen).toEqual([3, 9])
    a.value = 3
    flush()
    stop()
    a.value = 9
    flush()
    expect(seen).toEqual([3, 9])
  })
  test('an unchanged computed value stops the update', () => {
    const n = signal(1)
    const odd = computed(() => n.value % 2)
    let runs = 0
    effect(() => { odd.value; runs++ })
    n.value = 3; flush()
    expect(runs).toBe(1)
    n.value = 4; flush()
    expect(runs).toBe(2)
  })
  test('sources are tracked again on every run', () => {
    const on = signal(true), a = signal('a'), b = signal('b')
    const seen: string[] = []
    effect(() => { seen.push(on.value ? a.value : b.value) })
    b.value = 'B'; flush()
    on.value = false; flush()
    a.value = 'A'; flush()
    expect(seen).toEqual(['a', 'B'])
  })
  test('a broken effect does not stop the others, and loops are caught', () => {
    const a = signal(0)
    let ok = 0
    const s = scope(() => {
      effect(() => { if (a.value) throw new Error('boom') })
      effect(() => { a.value; ok++ })
    })
    a.value = 1
    expect(flush).toThrow('boom')
    expect(ok).toBe(2)
    s.dispose()
    const n = signal(0)
    const stop = effect(() => { n.value = n.value + 1 })
    expect(flush).toThrow('keep triggering')
    stop()
  })
})

describe('world', () => {
  const Pos = new Component({ x: 0, y: 0 })
  const Tag = new Component({ on: true, name: 'none', data: null as object | null })

  test('spawn, get, add, remove, destroy', () => {
    const w = new World({ capacity: 4 })
    const e = w.spawn(Pos.with({ x: 5 }), Tag)
    expect([e.get(Pos).x, e.get(Pos).y, e.get(Tag).on, e.get(Tag).name]).toEqual([5, 0, true, 'none'])
    e.get(Pos).y = 7
    e.get(Tag).on = false
    expect(w.store(Pos).y[e.index]).toBe(7)
    expect(e.get(Tag).on).toBe(false)
    e.remove(Tag)
    expect(() => e.get(Tag)).toThrow('does not have')
    e.destroy()
    const other = w.spawn(Pos)
    expect(other.index).toBe(e.index)
    expect([e.alive, other.alive, other.get(Pos).x]).toEqual([false, true, 0])
    expect(() => e.get(Pos)).toThrow('destroyed')
    e.destroy()
    expect(other.alive).toBe(true)
    w.spawn(); w.spawn(); w.spawn()
    expect(() => w.spawn()).toThrow('full')
    expect(w.count).toBe(4)
  })

  test('systems see each entity once while entities come and go', () => {
    const w = new World()
    for (let i = 0; i < 10; i++) w.spawn(Pos.with({ x: i }))
    const seen: number[] = []
    const cull = new System([Pos], (p, { entity, world }) => {
      seen.push(p.x)
      if (p.x % 2) entity.destroy()
      else if (p.x < 100) world.spawn(Pos.with({ x: 100 }))
    })
    cull.run(w, 0)
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(w.count).toBe(10)
    seen.length = 0
    cull.run(w, 0)
    expect(seen.sort((a, b) => a - b)).toEqual([0, 2, 4, 6, 8, 100, 100, 100, 100, 100])
  })

  test('fuzz: queries match a plain search', () => {
    const w = new World({ capacity: 200 })
    const A = new Component({ v: 0 }), B = new Component({ v: 0 })
    const model = new Map<any, { a: boolean; b: boolean }>()
    const both = w.query([A, B]), onlyA = w.query([A], [B])
    for (let step = 0; step < 5000; step++) {
      const all = [...model.keys()]
      const pick = all[Math.floor(w.random() * all.length)]
      const r = w.random()
      if (!pick || (r < 0.3 && all.length < 150)) model.set(w.spawn(A), { a: true, b: false })
      else if (r < 0.5) { pick.add(B); model.get(pick)!.b = true }
      else if (r < 0.7) { pick.remove(B); model.get(pick)!.b = false }
      else if (r < 0.8) { pick.remove(A); model.get(pick)!.a = false }
      else { pick.destroy(); model.delete(pick) }
      const want = (f: (m: { a: boolean; b: boolean }) => boolean) => [...model].filter(([, m]) => f(m)).map(([e]) => e.index).sort()
      if (step % 50 === 0) {
        expect([...both.entities.slice(0, both.count)].sort()).toEqual(want((m) => m.a && m.b))
        expect([...onlyA.entities.slice(0, onlyA.count)].sort()).toEqual(want((m) => m.a && !m.b))
      }
    }
  })
})

describe('physics', () => {
  const bounds = { left: -200, top: -400, right: 200, bottom: 200 }
  function pile(count: number, seconds: number) {
    const w = new World({ seed: 3 })
    const run = new Physics({ bounds })
    for (let i = 0; i < count; i++) w.spawn(Transform.with({ x: w.random() * 300 - 150, y: w.random() * -300 }), Body.with({ radius: 6 + w.random() * 6 }))
    for (let i = 0; i < seconds * 120; i++) run.run(w, 1 / 120)
    return w
  }
  test('a pile settles inside the walls with little overlap', () => {
    const w = pile(200, 10)
    const { x, y } = w.store(Transform), b = w.store(Body)
    let deepest = 0, fastest = 0
    for (let i = 0; i < 200; i++) {
      expect(x[i] - b.radius[i]).toBeGreaterThan(bounds.left - 1)
      expect(x[i] + b.radius[i]).toBeLessThan(bounds.right + 1)
      expect(y[i] + b.radius[i]).toBeLessThan(bounds.bottom + 1)
      fastest = Math.max(fastest, Math.hypot(b.vx[i], b.vy[i]))
      for (let j = 0; j < i; j++) deepest = Math.max(deepest, b.radius[i] + b.radius[j] - Math.hypot(x[i] - x[j], y[i] - y[j]))
    }
    expect(deepest).toBeLessThan(2)
    expect(fastest).toBeLessThan(30)
  })
  test('the same seed gives exactly the same result', () => {
    const at = (w: World) => [...w.store(Transform).x.slice(0, 100), ...w.store(Transform).y.slice(0, 100)]
    expect(at(pile(100, 2))).toEqual(at(pile(100, 2)))
  })
  test('free fall and bounce match the maths', () => {
    const w = new World()
    const ball = w.spawn(Transform, Body.with({ radius: 10, bounce: 0.5 }))
    const run = new Physics({ gravity: { x: 0, y: 1000 }, bounds: { ...bounds, bottom: 510 } })
    for (let i = 0; i < 60; i++) run.run(w, 1 / 120)
    expect(ball.get(Transform).y).toBeCloseTo(125, -1)
    let top = Infinity, hit = false
    for (let i = 0; i < 180; i++) { run.run(w, 1 / 120); hit ||= ball.get(Body).vy < 0; if (hit) top = Math.min(top, ball.get(Transform).y) }
    // Half the speed gives a quarter of the 500 drop.
    expect(500 - top).toBeGreaterThan(110)
    expect(500 - top).toBeLessThan(140)
  })
  test('equal balls swap speed, and static ones hold', () => {
    const w = new World()
    const none = { x: 0, y: 0 }
    const a = w.spawn(Transform.with({ x: -50 }), Body.with({ vx: 100, bounce: 1 })), b = w.spawn(Transform, Body.with({ bounce: 1 }))
    const run = new Physics({ gravity: none })
    for (let i = 0; i < 120; i++) run.run(w, 1 / 120)
    expect(a.get(Body).vx).toBeCloseTo(0, 0)
    expect(b.get(Body).vx).toBeCloseTo(100, 0)
    const wall = w.spawn(Transform.with({ x: 200 }), Body.with({ mass: 0 }))
    for (let i = 0; i < 240; i++) run.run(w, 1 / 120)
    expect(wall.get(Transform).x).toBe(200)
    expect(b.get(Body).vx).toBeLessThan(0)
  })
})

describe('colors and styles', () => {
  test('colors', () => {
    expect(color('#ff8000')).toBe(rgb(255, 128, 0))
    expect(color('#f80')).toBe(rgb(255, 136, 0))
    expect(alpha('#fff', 0.5) >>> 24).toBe(128)
    expect(mix('#000', '#fff', 0.5)).toBe(rgb(128, 128, 128))
    expect([hsl(0, 1, 0.5), hsl(120, 1, 0.5), hsl(240, 1, 0.5)]).toEqual([rgb(255, 0, 0), rgb(0, 255, 0), rgb(0, 0, 255)])
    expect(() => color('#12')).toThrow('Not a color')
  })
  test('merging: later wins, states merge', () => {
    expect(style({ gap: 1, hover: { radius: 2 } }, false, [{ gap: 3 }, { hover: { opacity: 1 } }]))
      .toEqual({ gap: 3, hover: { radius: 2, opacity: 1 } })
  })
  test('states and transitions', () => {
    const b = button({ fill: '#000', transition: 1, hover: { fill: '#fff' } }, () => {}, 'x')
    row({}, [b])
    b.setState('hover', true)
    expect(paintColor(b.paint, 0)).toBe(rgb(0, 0, 0))
    b.animate(0.5)
    expect(paintColor(b.paint, 0) & 255).toBeGreaterThan(100)
    expect(b.animate(0.6)).toBe(false)
    expect(paintColor(b.paint, 0)).toBe(rgb(255, 255, 255))
    expect(b.paint[P.opacity]).toBe(1)
  })
})

describe('layout', () => {
  test('padding of text takes part in its size and its line breaks', () => {
    const t = text('aaaa bbbb', { padding: [5, 10] })
    layout(row({}, t), 300, 100)
    expect([...t.size]).toEqual([110, 34])
    layout(row({ width: 70 }, t), 70, 100)
    expect(t.lines.map((l) => l.text)).toEqual(['aaaa', 'bbbb'])
    expect([...t.size]).toEqual([70, 58])
  })
  const at = (n: UINode) => [...n.pos, ...n.size]
  const fixed = (w: number, h = 10) => box({ width: w, height: h })

  test('row: fixed, grow, percent, gap, padding, align', () => {
    const a = fixed(50), b = box({ width: 'grow', height: 'grow' }), c = box({ width: '25%', height: 20 })
    layout(row({ padding: [10, 20], gap: 10, align: 'center' }, [a, b, c]), 440, 60)
    expect(at(a)).toEqual([20, 25, 50, 10])
    expect(at(b)).toEqual([80, 10, 230, 40])
    expect(at(c)).toEqual([320, 20, 100, 20])
  })
  test('growing children end up equal, within limits', () => {
    const a = box({ width: 'grow' }, fixed(10)), b = box({ width: 'grow' }, fixed(150)), c = box({ width: 'grow', maxWidth: 40 })
    layout(row({}, [a, b, c]), 300, 10)
    expect([a, b, c].map((n) => n.size[0])).toEqual([110, 150, 40])
  })
  test('text wraps to the width it gets, and height follows', () => {
    const t = text('aaaa bb cccc'), below = fixed(10)
    layout(column({ width: 70 }, [t, below]), 70, 200)
    expect(t.lines.map((l) => l.text)).toEqual(['aaaa bb', 'cccc'])
    expect(below.pos[1]).toBe(48)
    const long = text('aaaa bbbb cccc dddd'), icon = fixed(30)
    layout(row({}, [icon, long]), 130, 100)
    expect(at(icon)).toEqual([0, 0, 30, 10])
    expect(long.lines.length).toBe(2)
  })
  test('justify, stack, stretch', () => {
    const a = fixed(10), b = fixed(10), c = fixed(10)
    layout(row({ justify: 'between' }, [a, b, c]), 100, 10)
    expect([a, b, c].map((n) => n.pos[0])).toEqual([0, 45, 90])
    const p = box({ place: 'bottom-right', width: 20, height: 10 }), m = box({ place: 'center', width: 20, height: 10 })
    layout(stack({ padding: 5 }, [p, m]), 100, 50)
    expect([p.pos, m.pos]).toEqual([[75, 35], [40, 20]])
    const s = box({ height: 5 })
    layout(column({ align: 'stretch' }, [s]), 90, 50)
    expect(s.size[0]).toBe(90)
  })
  test('scroll areas shrink, their content does not', () => {
    const inner = [fixed(10, 100), fixed(10, 100)], area = column({ scroll: true, height: 'grow' }, inner), foot = fixed(10, 20)
    layout(column({}, [area, foot]), 100, 120)
    expect([area.size[1], area.content, foot.pos[1]]).toEqual([100, 200, 100])
    expect(inner[1].pos).toEqual([0, 100])
  })
})

describe('scenes', () => {
  class Jumper extends Scene {
    stepRate = 60
    systems = [new Physics({ gravity: { x: 0, y: 600 }, bounds: () => this.camera.bounds })]
    jumps = 0
    player = this.world.spawn(Transform, Body.with({ radius: 10, bounce: 0 }))
    step() { if (this.input.pressed('Space')) { this.jumps++; this.player.get(Body).vy = -300 } }
  }
  test('run without a browser, and see each key press once', () => {
    const s = simulate(new Jumper(), 3)
    expect(s.player.get(Transform).y).toBeCloseTo(290, 0)
    s.input.press('Space')
    s.input.press('Space') // key repeat
    simulate(s, 0.5)
    expect(s.jumps).toBe(1)
    expect(s.player.get(Transform).y).toBeLessThan(230)
    expect(s.steps).toBe(210)
  })
})

describe('changing UI', () => {
  test('bindings, when and each keep elements that stay', () => {
    const n = signal(0), list = signal([{ id: 1, name: 'a' }, { id: 2, name: 'b' }])
    let built = 0
    const ui = scope(() => column({}, [
      () => `n ${n.value}`,
      when(() => n.value > 1, () => { built++; return text('big') }),
      each(() => list.value, (i) => i.id, (i) => text(() => i.value.name)),
    ]))
    const words = () => ui.value.items().map((c: any) => c.text)
    expect(words()).toEqual(['n 0', 'a', 'b'])
    const [, a, b] = ui.value.items()
    n.value = 2; flush(); n.value = 3; flush()
    expect(words()).toEqual(['n 3', 'big', 'a', 'b'])
    expect(built).toBe(1)
    list.value = [{ id: 2, name: 'B' }, { id: 3, name: 'c' }, { id: 1, name: 'a' }]; flush()
    expect(words()).toEqual(['n 3', 'big', 'B', 'c', 'a'])
    expect(ui.value.items()[2]).toBe(b)
    expect(ui.value.items()[4]).toBe(a)
    ui.dispose()
    n.value = 0; flush()
    expect(words()[0]).toBe('n 3')
  })
  test('live values are polled', async () => {
    const { pollLive } = await import('../packages/glyde/src/core/signal')
    let raw = 1
    const s = live(() => raw)
    raw = 2
    expect(s.peek()).toBe(1)
    pollLive()
    expect(s.peek()).toBe(2)
  })
})

test('saved values are signals, keep new settings, and survive nonsense', async () => {
  const { saved, flush } = await import('glyde')
  const { platform, setPlatform } = await import('../packages/glyde/src/platform')
  const before = platform(true)
  const store = new Map([['g/old', '{"a":5}'], ['g/bad', '{oops'], ['g/none', 'null']])
  setPlatform({ ...before, memory: { read: (n: string) => store.get(n) ?? null, write: (n: string, t: string) => { store.set(n, t) } } } as never)
  const warn = console.warn
  console.warn = () => {}
  try {
    expect(saved('g/old', { a: 1, b: 2 }).value).toEqual({ a: 5, b: 2 })
    expect(saved('g/bad', 7).value).toBe(7)
    expect(saved<number | null>('g/none', 3).value).toBeNull()
    const s = saved('g/new', 1)
    flush()
    expect(store.has('g/new')).toBe(false)
    s.value = 2
    flush()
    expect(store.get('g/new')).toBe('2')
    expect(() => saved('../up', 1)).toThrow('Not a name')
  } finally { console.warn = warn; setPlatform(before as never) }
})
