// Collisions, tiles, characters, actions, gamepads, the camera and particles.
import { describe, expect, test } from 'bun:test'
import { ALL, Body, Camera, Component, Input, layers, Mover, Particles, Physics, Scene, simulate, tiled, TileMap, Tiles, Transform, World, type Entity } from 'glyde'
import { Quads } from '../packages/glyde/src/gpu/quads'
import { Sheet } from 'glyde'
import { Pads } from '../packages/glyde/src/input'

const dt = 1 / 120
const run = (w: World, p: Physics, seconds: number) => { for (let i = Math.round(seconds / dt); i > 0; i--) p.run(w, dt) }
const none = { x: 0, y: 0 }
const at = (e: Entity) => { const { x, y } = e.get(Transform); return { x, y } }
const box = (x: number, y: number, width: number, height: number, more = {}) => [Transform.with({ x, y }), Body.with({ width, height, bounce: 0, ...more })] as const

describe('defaults', () => {
  test('lists and objects are not shared by entities', () => {
    const shared = new World()
    const Bag = new Component({ items: [] as string[], at: { x: 0, deep: [1] }, world: shared })
    const w = new World()
    const a = w.spawn(Bag), b = w.spawn(Bag)
    a.get(Bag).items.push('key')
    a.get(Bag).at.deep.push(2)
    expect(b.get(Bag).items).toEqual([])
    expect(b.get(Bag).at).toEqual({ x: 0, deep: [1] })
    // Things with a class are meant to be shared, such as a sheet.
    expect(b.get(Bag).world).toBe(shared)
  })
  test('without a platform the numbers repeat, and the seed can be read', () => {
    expect(new World().random()).toBe(new World().random())
    const w = new World({ seed: 5 })
    const first = w.random()
    expect(new World({ seed: w.seed }).random()).toBe(first)
  })
})

// As soon as something can turn, another solver does the work, which has to do all of this too.
for (const turning of [false, true]) describe(turning ? 'with turning bodies' : 'upright', () => {
const make = (options = {}) => {
  const w = new World(options)
  if (turning) w.spawn(Transform.with({ x: 1e6, y: 1e6 }), Body.with({ mass: 0, turns: true }))
  return w
}
describe('boxes', () => {
  test('a stack of boxes rests on the ground, and stays there', () => {
    const w = make()
    w.spawn(...box(0, 110, 400, 20, { mass: 0 }))
    const stack = Array.from({ length: 5 }, (_, i) => w.spawn(...box(i % 2, 80 - i * 45, 40, 40, { friction: 0.6 })))
    run(w, new Physics(), 6)
    stack.forEach((b, i) => {
      expect(Math.abs(at(b).y - (80 - i * 40))).toBeLessThan(1.5)
      expect(Math.abs(at(b).x - i % 2)).toBeLessThan(1)
    })
  })
  test('circles roll off the corner of a box, and rest on its top', () => {
    const w = make()
    w.spawn(...box(0, 100, 100, 20, { mass: 0 }))
    const ball = w.spawn(Transform.with({ x: 10 }), Body.with({ radius: 10, bounce: 0 }))
    const edge = w.spawn(Transform.with({ x: 55 }), Body.with({ radius: 10, bounce: 0 }))
    run(w, new Physics(), 2)
    expect(at(ball).y).toBeCloseTo(80, 0)
    expect(at(edge).x).toBeGreaterThan(60)
    expect(at(edge).y).toBeGreaterThan(300)
  })
  test('friction brings a sliding box to a stop, and without it nothing does', () => {
    const slide = (friction: number) => {
      const w = make()
      w.spawn(...box(0, 100, 4000, 20, { mass: 0, friction }))
      const b = w.spawn(...box(0, 80, 20, 20, { vx: 200, friction }))
      run(w, new Physics(), 2)
      return { v: b.get(Body).vx, x: at(b).x }
    }
    expect(slide(0).v).toBeCloseTo(200, 0)
    // v² / 2μg
    const { v, x } = slide(0.5)
    expect(Math.abs(v)).toBeLessThan(1)
    expect(x).toBeGreaterThan(30)
    expect(x).toBeLessThan(50)
  })
  test('gravity: 0 floats', () => {
    const w = make()
    const b = w.spawn(...box(0, 0, 10, 10, { gravity: 0 }))
    run(w, new Physics(), 1)
    expect(at(b)).toEqual({ x: 0, y: 0 })
  })
  test('layers decide who meets', () => {
    const { hero, ghost } = layers('hero', 'ghost')
    const fall = (layer: number, hits: number) => {
      const w = make()
      w.spawn(...box(0, 100, 100, 20, { mass: 0, layer: ghost, hits: ALL }))
      const b = w.spawn(...box(0, 0, 10, 10, { layer, hits }))
      run(w, new Physics(), 1)
      return at(b).y
    }
    expect(fall(hero, ALL)).toBeCloseTo(85, 0)
    expect(fall(hero, hero)).toBeGreaterThan(300)
    expect(fall(hero, hero | ghost)).toBeCloseTo(85, 0)
  })
  test('a one-way body is passed from below and stood on from above', () => {
    const w = make()
    w.spawn(...box(0, 0, 100, 10, { mass: 0, oneWay: true }))
    const b = w.spawn(...box(0, 60, 10, 10, { vy: -500 }))
    let top = 0
    const p = new Physics()
    for (let i = 0; i < 360; i++) { p.run(w, dt); top = Math.min(top, at(b).y) }
    expect(top).toBeLessThan(-40)
    expect(at(b).y).toBeCloseTo(-10, 0)
  })
})

describe('speed', () => {
  for (const speed of [2000, 10_000, 20_000, 60_000]) {
    test(`nothing passes through a small obstacle at ${speed} per second`, () => {
      let through = 0
      for (let i = 0; i < 100; i++) {
        const w = make()
        w.spawn(Transform.with({ x: 300 }), Body.with({ radius: 5, mass: 0 }))
        const b = w.spawn(Transform.with({ x: i * 1.7 }), Body.with({ radius: 3, vx: speed, bounce: 0 }))
        run(w, new Physics({ gravity: none }), 0.3)
        if (at(b).x > 300) through++
      }
      expect(through).toBe(0)
    })
  }
  test('nor through tiles or thin boxes, and it bounces back', () => {
    const w = make()
    w.spawn(...box(300, 0, 2, 200, { mass: 0 }))
    const map = new TileMap({ columns: 1, rows: 10, tileWidth: 4, tiles: new Array(10).fill(0), kinds: { 0: 'solid' } })
    w.spawn(Transform.with({ x: 300, y: 500 }), Tiles.with({ map }))
    const a = w.spawn(Transform, Body.with({ radius: 2, vx: 30_000, bounce: 0.5 }))
    const b = w.spawn(Transform.with({ y: 520 }), Body.with({ radius: 2, vx: 30_000, bounce: 0.5 }))
    run(w, new Physics({ gravity: none }), 0.025)
    for (const e of [a, b]) { expect(at(e).x).toBeLessThan(300); expect(e.get(Body).vx).toBeLessThan(-10_000) }
  })
  test('one huge body does not slow down thousands of small ones', () => {
    const time = (huge: boolean) => {
      const w = make({ seed: 2 })
      const p = new Physics({ gravity: none })
      if (huge) w.spawn(Transform.with({ y: 5000 }), Body.with({ radius: 4000, mass: 0 }))
      for (let i = 0; i < 3000; i++) w.spawn(Transform.with({ x: w.random() * 1200, y: w.random() * 800 }), Body.with({ radius: 4 }))
      run(w, p, 0.1)
      const start = performance.now()
      run(w, p, 0.1)
      return performance.now() - start
    }
    // The fastest of a few: one pause for collecting garbage is longer than all of it.
    let plain = Infinity, huge = Infinity
    for (let i = 0; i < 5; i++) { plain = Math.min(plain, time(false)); huge = Math.min(huge, time(true)) }
    console.log(`  3000 bodies: ${(plain / 12).toFixed(1)} ms per step, with a huge one ${(huge / 12).toFixed(1)} ms`)
    expect(huge).toBeLessThan(plain * 2 + 10)
  })
  test('the huge one still collides', () => {
    const w = make()
    w.spawn(Transform.with({ y: 1000 }), Body.with({ radius: 900, mass: 0 }))
    const all = Array.from({ length: 20 }, (_, i) => w.spawn(Transform.with({ x: i * 12 - 120 }), Body.with({ radius: 4, bounce: 0 })))
    run(w, new Physics(), 0.6)
    for (const b of all) expect(Math.hypot(at(b).x, at(b).y - 1000)).toBeGreaterThan(903)
  })
})

describe('touching', () => {
  const Hero = new Component({ life: 3 }), Coin = new Component({ worth: 1 })
  test('tells once when it starts and once when it ends', () => {
    const w = make()
    const log: string[] = []
    const p = new Physics({ gravity: none })
      .touch(Hero, Coin, (h, c, n) => log.push(`touch ${h.has(Hero)} ${c.has(Coin)} ${n.x}`))
      .part(Coin, Hero, (c, h) => log.push(`part ${c.has(Coin)} ${h.has(Hero)}`))
    w.spawn(...box(0, 0, 20, 20, { mass: 0, sensor: true }), Coin)
    const hero = w.spawn(...box(-60, 0, 20, 20, { vx: 100 }), Hero)
    run(w, p, 1.5)
    expect(log).toEqual(['touch true true -1', 'part true true'])
    // A sensor lets it pass without slowing it down.
    expect(at(hero).x).toBeCloseTo(90, 0)
  })
  test('both can stand still, things can be destroyed, and new ones in their place count as new', () => {
    const w = make()
    let coins = 0
    const p = new Physics().touch(Hero, Coin, (_, c) => { coins++; c.destroy(); if (coins < 3) w.spawn(...box(0, 0, 5, 5, { mass: 0, sensor: true }), Coin) })
    w.spawn(...box(0, 0, 10, 10, { mass: 0 }), Hero)
    w.spawn(...box(0, 0, 5, 5, { mass: 0, sensor: true }), Coin)
    run(w, p, 0.5)
    expect(coins).toBe(3)
    expect(w.count).toBe(make().count + 1)
  })
  test('a fast one is noticed by a sensor it passes between two steps', () => {
    const w = make()
    let seen = 0
    const p = new Physics({ gravity: none }).touch(Hero, Coin, () => { seen++ })
    w.spawn(Transform.with({ x: 300 }), Body.with({ radius: 2, mass: 0, sensor: true }), Coin)
    w.spawn(Transform, Body.with({ radius: 2, vx: 20_000 }), Hero)
    run(w, p, 0.1)
    expect(seen).toBe(1)
  })
  test('resting on the ground is one touch, not many', () => {
    const w = make()
    let n = 0
    const p = new Physics().touch(Hero, Tiles, () => { n++ })
    w.spawn(Transform.with({ y: 50 }), Tiles.with({ map: new TileMap({ columns: 10, rows: 1, tileWidth: 16, tiles: new Array(10).fill(0), kinds: { 0: 'solid' } }) }))
    w.spawn(...box(40, 0, 10, 10), Hero)
    run(w, p, 4)
    expect(n).toBe(1)
  })
})
})

describe('tiles', () => {
  const legend = { '#': { tile: 0, kind: 'solid' }, '=': { tile: 1, kind: 'one-way' } } as const
  const map = TileMap.fromText(['..........', '.h........', '...==.....', '..........', '##########'], legend, { tileWidth: 20 })
  test('reads text', () => {
    expect([map.columns, map.rows, map.width, map.height]).toEqual([10, 5, 200, 100])
    expect([map.kind(0, 4), map.kind(3, 2), map.kind(0, 0), map.kind(-1, 99)]).toEqual(['solid', 'one-way', 'open', 'open'])
    expect(map.find('h')).toEqual([{ x: 30, y: 30 }])
    expect(() => new TileMap({ columns: 2, rows: 2, tileWidth: 1, tiles: [1] })).toThrow('needs 4 tiles')
  })
  test('boxes slide over the edges between tiles without stopping', () => {
    const w = new World()
    w.spawn(Transform, Tiles.with({ map }))
    const b = w.spawn(...box(15, 74, 12, 12, { vx: 100 }))
    run(w, new Physics(), 1.2)
    expect(at(b).x).toBeCloseTo(135, 0)
    expect(at(b).y).toBeCloseTo(74, 0)
  })
  test('circles too', () => {
    const w = new World()
    w.spawn(Transform, Tiles.with({ map }))
    const b = w.spawn(Transform.with({ x: 15, y: 74 }), Body.with({ radius: 6, vx: 100, bounce: 0 }))
    run(w, new Physics(), 1.2)
    expect(at(b).x).toBeCloseTo(135, 0)
  })
  test('draws only what can be seen, without gaps', () => {
    const sheet = Object.assign(new Sheet('x', { frameWidth: 8, frameHeight: 8 }), { width: 16, height: 8, pixels: new Uint8ClampedArray(16 * 8 * 4) })
    const big = new TileMap({ columns: 1000, rows: 1000, tileWidth: 8, tiles: new Array(1e6).fill(1), sheet })
    const quads = new Quads()
    big.draw(quads, 0, 0, 1, { left: 100, top: 100, right: 180, bottom: 140 }, { zoom: 1.37, middleX: 0.3, middleY: 0.7 }, 0xffffffff)
    expect(quads.count).toBeGreaterThan(50)
    expect(quads.count).toBeLessThan(100)
    const f = quads.floats
    for (let i = 1; i < 10; i++) expect(f[i * 21] - f[i * 21 + 2]).toBeCloseTo(f[(i - 1) * 21] + f[(i - 1) * 21 + 2], 3)
  })
  const sheet = new Sheet('x')
  const level = (change = {}, layer = {}) => ({
    orientation: 'orthogonal', infinite: false, width: 3, height: 2, tilewidth: 16, tileheight: 16,
    tilesets: [{ firstgid: 1, name: 'ground', tiles: [{ id: 1, properties: [{ name: 'solid', type: 'bool', value: true }] }] }],
    layers: [
      { type: 'tilelayer', name: 'main', width: 3, height: 2, data: [0, 1, 0, 2, 2, 0x80000002], ...layer },
      { type: 'group', layers: [{ type: 'objectgroup', name: 'things', offsetx: 10, objects: [
        { name: 'start', type: 'hero', x: 16, y: 16, width: 16, height: 8, properties: [{ name: 'lives', value: 3 }] },
        { name: 'coin', gid: 2, x: 0, y: 32, width: 16, height: 16 },
      ] }] },
    ],
    ...change,
  })
  test('reads maps from Tiled', () => {
    const m = tiled(level(), { ground: sheet })
    expect([m.width, m.height]).toEqual([48, 32])
    expect([m.layers.main.get(1, 0), m.layers.main.get(0, 0), m.layers.main.get(2, 1)]).toEqual([0, -1, 1])
    expect([m.layers.main.kind(1, 0), m.layers.main.kind(2, 1)]).toEqual(['open', 'solid'])
    expect(m.objects[0]).toEqual({ name: 'start', type: 'hero', x: 34, y: 20, width: 16, height: 8, layer: 'things', properties: { lives: 3 } })
    expect([m.objects[1].x, m.objects[1].y]).toEqual([18, 24])
    const bytes = Buffer.from(new Uint32Array([0, 1, 0, 2, 2, 2]).buffer).toString('base64')
    expect(tiled(level({}, { data: bytes, encoding: 'base64' }), sheet).layers.main.get(1, 0)).toBe(0)
  })
  test('says what is wrong with a map', () => {
    expect(() => tiled(level({ infinite: true }), sheet)).toThrow('Infinite')
    expect(() => tiled(level({ orientation: 'isometric' }), sheet)).toThrow('orthogonal')
    expect(() => tiled(level({ tilesets: [{ firstgid: 1, source: 'a.tsx' }] }), sheet)).toThrow('Embed')
    expect(() => tiled(level({}, { data: 'abc', compression: 'zlib' }), sheet)).toThrow('compressed')
    expect(() => tiled(level({}, { data: [0x20000001, 0, 0, 0, 0, 0] }), sheet)).toThrow('turned')
    expect(() => tiled(level(), {})).toThrow('no sheet for the tileset ground')
  })
})

describe('characters', () => {
  const legend = { '#': { tile: 0, kind: 'solid' }, '=': { tile: 1, kind: 'one-way' } } as const
  function stage(rows: string[]) {
    const w = new World()
    const map = TileMap.fromText(rows, legend, { tileWidth: 20 })
    w.spawn(Transform, Tiles.with({ map }))
    const hero = w.spawn(...box(map.find('h')[0].x, map.find('h')[0].y, 12, 18, { mass: 0 }))
    const m = new Mover(hero)
    const p = new Physics()
    const go = (seconds: number, vx = 0) => { for (let i = Math.round(seconds / dt); i > 0; i--) { p.run(w, dt); m.vx = vx; m.vy += 900 * dt; m.move(dt) } }
    return { w, map, hero, m, go, p }
  }
  test('stands, runs into walls and hits its head', () => {
    const { hero, m, go } = stage(['##########', '#h.......#', '#........#', '##########'])
    go(1)
    expect([at(hero).y, m.floor, m.air, m.wall]).toEqual([51, true, 0, 0])
    go(3, 150)
    expect(at(hero).x).toBeCloseTo(174, 5)
    expect([m.wall, m.floor]).toEqual([1, true])
    m.vy = -400
    go(dt * 8)
    expect(at(hero).y).toBeCloseTo(29, 5)
    expect(m.floor).toBe(false)
    expect(m.air).toBeGreaterThan(0.05)
  })
  test('jumps through one-way ground, stands on it, and drops down', () => {
    const { hero, m, go } = stage(['.....', '.....', '=====', '.h...', '#####'])
    go(0.3)
    expect(at(hero).y).toBe(71)
    m.vy = -330
    go(0.9)
    expect([at(hero).y, m.floor]).toEqual([31, true])
    m.drop = true
    go(0.1)
    m.drop = false
    go(0.5)
    expect(at(hero).y).toBe(71)
  })
  test('rides on what moves, also up, and is pushed out of what moves into it', () => {
    const { w, hero, m, go } = stage(['..........', '..........', '..h.......', '..........', '..........'])
    const lift = w.spawn(...box(50, 80, 40, 10, { mass: 0 }))
    const move = (dx: number, dy: number, steps: number) => { for (let i = 0; i < steps; i++) { const t = lift.get(Transform); t.x += dx; t.y += dy; go(dt) } }
    go(0.5)
    expect(m.ground?.is(lift)).toBe(true)
    move(0.5, 0, 100)
    expect(at(hero).x).toBeCloseTo(100, 5)
    move(0, -0.3, 100)
    expect(at(hero).y).toBeCloseTo(at(lift).y - 14, 5)
    move(0, 0.5, 60)
    expect(m.floor).toBe(true)
    expect(at(hero).y).toBeCloseTo(at(lift).y - 14, 5)
  })
  test('never ends up inside a wall, however fast', () => {
    const { map, hero, m, go } = stage(['###########', '#h........#', '#..#...#..#', '#......#..#', '#.##......#', '###########'])
    const w = new World({ seed: 9 })
    for (let i = 0; i < 3000; i++) {
      if (w.random() < 0.1) m.vy = -w.random() * 3000
      go(dt, (w.random() - 0.5) * 8000)
      const { x, y } = at(hero)
      for (const [cx, cy] of [[-5.9, -8.9], [5.9, -8.9], [-5.9, 8.9], [5.9, 8.9], [0, 0]]) {
        const t = map.at(x + cx, y + cy)
        if (map.kind(t.column, t.row) === 'solid') throw new Error(`In the wall at ${x}, ${y} in step ${i}`)
      }
    }
  })
  test('pushes loose boxes', () => {
    const { w, go } = stage(['..........', '.h........', '##########'])
    const crate = w.spawn(...box(70, 30, 18, 18, { friction: 0.5 }))
    go(1.5, 100)
    expect(at(crate).x).toBeGreaterThan(100)
  })
})

describe('input', () => {
  test('actions stand for keys, and can change', () => {
    const i = new Input()
    i.actions = { jump: ['Space', 'PadA'], left: ['KeyA', 'StickLeft'], right: ['KeyD', 'StickRight'] }
    i.press('Space')
    expect([i.down('jump'), i.pressed('jump'), i.pressed('Space'), i.down('left')]).toEqual([true, true, true, false])
    i.endStep(dt)
    expect([i.down('jump'), i.pressed('jump'), i.pressed('jump', 0.1)]).toEqual([true, false, true])
    for (let n = 0; n < 15; n++) i.endStep(dt)
    expect(i.pressed('jump', 0.1)).toBe(false)
    i.press('StickRight', 0.4)
    expect([i.axis('left', 'right'), i.down('right')]).toEqual([0.4, false])
    expect([i.is('PadA', 'jump'), i.is('KeyA', 'jump')]).toEqual([true, false])
    i.press('left')
    expect(i.value('left')).toBe(1)
    expect(() => i.down('jmp')).toThrow('There is no action `jmp`')
    i.actions = { jump: ['KeyJ'] }
    expect(i.down('jump')).toBe(false)
  })
  test('scenes use theirs', () => {
    class Level extends Scene { actions = { jump: ['KeyJ'] }; jumps = 0; step() { if (this.input.pressed('jump')) this.jumps++ } }
    const s = new Level()
    s.input.press('KeyJ')
    simulate(s, 0.2)
    expect(s.jumps).toBe(1)
  })
  test('gamepads: a dead middle, smooth sticks, and menus first', () => {
    const got: [string, number][] = [], menu: string[] = []
    let open = false
    const pads = new Pads((c, v) => got.push([c, v]), (k) => { if (open) menu.push(k); return open })
    const pad = (axes: number[], ...held: number[]) => ({ id: 7, axes, buttons: Array.from({ length: 17 }, (_, i) => Number(held.includes(i))) })
    pads.update([pad([0.1, -0.1])], 0)
    expect(got).toEqual([])
    pads.update([pad([-1, 0])], 0)
    pads.update([pad([0, 0], 0)], 0)
    expect(got).toEqual([['StickLeft', 1], ['StickLeft', 0], ['PadA', 1]])
    pads.update([], 0)
    expect(got.at(-1)).toEqual(['PadA', 0])
    got.length = 0
    open = true
    pads.update([pad([0, 1])], 1000)
    pads.update([pad([0, 1])], 1100)
    pads.update([pad([0, 1])], 1500)
    pads.update([pad([0, 0])], 1510)
    pads.update([pad([0, 0], 0)], 1520)
    open = false
    pads.update([pad([0, 0], 0)], 1530)
    // The press that closed the menu must not make the hero jump.
    expect(got).toEqual([])
    expect(menu).toEqual(['ArrowDown', 'ArrowDown', 'Enter'])
  })
})

describe('camera', () => {
  test('follows, keeps to the limits and shakes', () => {
    const w = new World()
    const e = w.spawn(Transform.with({ x: 500, y: 100 }))
    const c = new Camera()
    c.follow(e, { smooth: 0.1 })
    const go = (seconds: number) => { for (let i = 0; i < seconds * 60; i++) c.update(1 / 60, at) }
    go(1 / 60)
    expect([c.viewX, c.viewY]).toEqual([500, 100])
    e.get(Transform).x = 700
    go(0.1)
    expect(c.viewX).toBeCloseTo(600, 0)
    go(2)
    expect(c.viewX).toBeCloseTo(700, 1)
    c.limits = { left: 0, top: 0, right: 1000, bottom: 300 }
    go(1)
    // 1000 wide on a screen of 800, and lower than it is high.
    expect([c.viewX, c.viewY]).toEqual([600, 150])
    expect(c.toWorld(400, 300)).toEqual({ x: 600, y: 150 })
    c.shake(10, 0.5)
    let most = 0
    for (let i = 0; i < 40; i++) { c.update(1 / 60, at); most = Math.max(most, Math.abs(c.viewX - 600)) }
    expect(most).toBeGreaterThan(2)
    expect(most).toBeLessThanOrEqual(10)
    expect(c.viewX).toBe(600)
    e.destroy()
    go(1)
    expect(c.viewX).toBe(600)
  })
  test('rests while the target is near', () => {
    const w = new World()
    const e = w.spawn(Transform)
    const c = new Camera()
    c.follow(e, { restX: 50 })
    c.update(dt, at)
    e.get(Transform).x = 40
    c.update(dt, at)
    expect(c.x).toBe(0)
    e.get(Transform).x = 80
    c.update(dt, at)
    expect(c.x).toBe(30)
  })
})

describe('particles', () => {
  test('live, fade and stay within the limit', () => {
    const p = new Particles({ life: [0.2, 0.4], limit: 50, colors: ['#ffffff', '#ff0000', '#ff000000'], gravity: { x: 0, y: 100 } })
    const w = new World()
    p.burst(0, 0, 80)
    expect(p.count).toBe(50)
    const quads = new Quads()
    p.draw(quads, { left: -100, top: -100, right: 100, bottom: 100 }, 0)
    expect(quads.count).toBe(50)
    for (let i = 0; i < 60; i++) p.run(w, dt)
    expect(p.count).toBe(0)
    for (let i = 0; i < 120; i++) p.stream(0, 0, 30, dt)
    expect(p.count).toBeGreaterThanOrEqual(29)
    expect(p.count).toBeLessThanOrEqual(30)
  })
  test('are drawn between entities by z', () => {
    class S extends Scene { dust = new Particles({ z: 1 }); systems = [this.dust] }
    const s = new S()
    s.dust.burst(0, 0, 3)
    const quads = new Quads()
    s.paint(quads, 1)
    expect(quads.count).toBe(3)
  })
})
