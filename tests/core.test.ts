import { beforeAll, describe, expect, test } from 'bun:test'
import {
  alpha, box, button, Circle, column, computed, each, effect, flush, Group, hsl, live, mix, Physics, color, random, Rect, rgb, row, Scene, Sprite, scope, signal, simulate,
  stack, style, text, when, type Body, type UINode,
} from '../packages/glyde/src'
import { layout } from '../packages/glyde/src/ui/layout'
import { P, paintColor } from '../packages/glyde/src/ui/style'
import { setMeasurer } from '../packages/glyde/src/ui/text'
import { sceneOf } from '../packages/glyde/src/scene'
import { everything } from '../packages/glyde/src/thing'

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

describe('things', () => {
  test('come and go, with what is in them', () => {
    const top = new Group(), a = top.add(new Group({ x: 1 })), b = a.add(new Circle(5)), c = b.add(new Rect(1, 2))
    expect([a.parent, b.parent, top.children, a.children]).toEqual([top, a, [a], [b]])
    b.remove()
    expect([a.alive, b.alive, c.alive, b.parent, a.children.length]).toEqual([true, false, false, null, 0])
    top.add(b)
    expect([b.alive, c.alive]).toEqual([true, true])
    a.add(b)
    expect([top.children, a.children]).toEqual([[a], [b]])
    top.clear()
    expect([top.children.length, a.alive, c.alive]).toEqual([0, false, false])
    // Twice does no harm.
    a.remove()
  })
  test('fields of a game never get in the way of those of the engine', () => {
    class Hero extends Sprite { before = 1; step = 2; paint = 3; kids = [4]; gone = true; ends = 5; body = 6; level = 7 }
    const scene = new Scene(), hero = scene.add(new Hero(null))
    simulate(scene, 0.1)
    expect([hero.alive, hero.children, hero.step, hero.level]).toEqual([true, [], 2, 7])
  })
  test('fuzz: the list of everything is what a plain walk finds', () => {
    const dice = random(4), top = new Group()
    let all: Group[] = []
    const walk = (g: Group): Group[] => g.children.flatMap((k) => [k, ...walk(k)])
    for (let i = 0; i < 3000; i++) {
      const pick = all[Math.floor(dice() * all.length)], other = all[Math.floor(dice() * all.length)]
      if (!pick || dice() < 0.4) (pick && dice() < 0.7 ? pick : top).add(new Group())
      else if (dice() < 0.5) try { other.add(pick) } catch { /* It was in there. */ }
      else if (dice() < 0.4) pick.remove()
      all = walk(top)
      expect([...everything(top)]).toEqual(all)
      expect(all.every((g) => g.alive)).toBe(true)
      if (all.length > 60) all[0].remove()
      all = walk(top)
    }
  })
})

describe('scenes can be made in three ways', () => {
  test('a class, one that is made, and a function', () => {
    class Level extends Scene { constructor(readonly number = 1) { super() } }
    expect(sceneOf(Level)).toBeInstanceOf(Level)
    const third = new Level(3)
    expect(sceneOf(third)).toBe(third)
    let x = 0
    const made = simulate((scene) => ({ stepRate: 60, step(dt: number) { x += scene.input.axis('KeyA', 'KeyD') * 60 * dt } }), 0)
    made.input.press('KeyD')
    simulate(made, 1)
    expect(x).toBeCloseTo(60)
  })
})

describe('physics', () => {
  const bounds = { left: -200, top: -400, right: 200, bottom: 200 }
  function pile(count: number, seconds: number) {
    const dice = random(3), p = new Physics({ bounds })
    for (let i = 0; i < count; i++) p.add({ x: dice() * 300 - 150, y: dice() * -300 }, { radius: 6 + dice() * 6 })
    for (let i = 0; i < seconds * 120; i++) p.step(1 / 120)
    return p.bodies
  }
  test('a pile settles inside the walls with little overlap', () => {
    const all = pile(200, 10)
    let deepest = 0, fastest = 0
    all.forEach(({ at: { x, y }, radius, vx, vy }, i) => {
      expect(x - radius).toBeGreaterThan(bounds.left - 1)
      expect(x + radius).toBeLessThan(bounds.right + 1)
      expect(y + radius).toBeLessThan(bounds.bottom + 1)
      fastest = Math.max(fastest, Math.hypot(vx, vy))
      for (const b of all.slice(0, i)) deepest = Math.max(deepest, radius + b.radius - Math.hypot(x - b.at.x, y - b.at.y))
    })
    expect(deepest).toBeLessThan(2)
    expect(fastest).toBeLessThan(30)
  })
  test('the same seed gives exactly the same result', () => {
    const at = (bodies: Body[]) => bodies.map((b) => [b.at.x, b.at.y])
    expect(at(pile(100, 2))).toEqual(at(pile(100, 2)))
  })
  test('free fall and bounce match the maths', () => {
    const p = new Physics({ gravity: { x: 0, y: 1000 }, bounds: { ...bounds, bottom: 510 } })
    const at = { x: 0, y: 0 }, ball = p.add(at, { radius: 10, bounce: 0.5 })
    for (let i = 0; i < 60; i++) p.step(1 / 120)
    expect(at.y).toBeCloseTo(125, -1)
    let top = Infinity, hit = false
    for (let i = 0; i < 180; i++) { p.step(1 / 120); hit ||= ball.vy < 0; if (hit) top = Math.min(top, at.y) }
    // Half the speed gives a quarter of the 500 drop.
    expect(500 - top).toBeGreaterThan(110)
    expect(500 - top).toBeLessThan(140)
  })
  test('equal balls swap speed, and static ones hold', () => {
    const p = new Physics({ gravity: { x: 0, y: 0 } })
    const a = p.add({ x: -50, y: 0 }, { vx: 100, bounce: 1 }), b = p.add({ x: 0, y: 0 }, { bounce: 1 })
    for (let i = 0; i < 120; i++) p.step(1 / 120)
    expect(a.vx).toBeCloseTo(0, 0)
    expect(b.vx).toBeCloseTo(100, 0)
    const wall = p.add({ x: 200, y: 0 }, { mass: 0 })
    for (let i = 0; i < 240; i++) p.step(1 / 120)
    expect(wall.at.x).toBe(200)
    expect(b.vx).toBeLessThan(0)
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
    physics = new Physics({ gravity: { x: 0, y: 600 }, bounds: () => this.camera.bounds })
    jumps = 0
    player = this.add(new Circle(10))
    body = this.physics.add(this.player, { radius: 10, bounce: 0 })
    step(dt: number) { this.physics.step(dt); if (this.input.pressed('Space')) { this.jumps++; this.body.vy = -300 } }
  }
  test('run without a browser, and see each key press once', () => {
    const s = simulate(new Jumper(), 3)
    expect(s.player.y).toBeCloseTo(290, 0)
    s.input.press('Space')
    s.input.press('Space') // key repeat
    simulate(s, 0.5)
    expect(s.jumps).toBe(1)
    expect(s.player.y).toBeLessThan(230)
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
