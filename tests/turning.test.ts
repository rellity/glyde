import { describe, expect, test } from 'bun:test'
import { Body, Gear, Ground, Hinge, Mover, Physics, Pulley, push, ray, Rope, Slider, Spring, Tiles, TileMap, Transform, Weld, Wheel, World, type Entity } from 'glyde'

const dt = 1 / 120, none = { x: 0, y: 0 }
const run = (w: World, p: Physics, seconds: number, each?: () => void) => { for (let i = Math.round(seconds / dt); i > 0; i--) { p.run(w, dt); each?.() } }
const at = (e: Entity) => e.get(Transform), body = (e: Entity) => e.get(Body)
type Values = Partial<typeof Body.defaults>
const box = (w: World, x: number, y: number, width: number, height: number, values: Values = {}, rotation = 0) =>
  w.spawn(Transform.with({ x, y, rotation }), Body.with({ width, height, turns: true, friction: 0.6, bounce: 0, ...values }))
const floor = (w: World, y = 0) => w.spawn(Transform.with({ y: y + 50 }), Body.with({ width: 4000, height: 100, mass: 0, friction: 0.6, bounce: 0 }))
const flat = (n: number, long = 10, y = 0) => Array.from({ length: n + 1 }, (_, i) => [i * long, y]).flat()

describe('turning', () => {
  test('games without it are the same as before', () => {
    // Worked out before there were turning bodies.
    const w = new World({ seed: 11 }), p = new Physics({ bounds: { left: 0, top: -300, right: 300, bottom: 200 } })
    const all = Array.from({ length: 40 }, (_, i) => w.spawn(Transform.with({ x: w.random() * 300, y: w.random() * 200 }), Body.with({ friction: 0.4, ...(i % 2 ? { radius: 8 } : { width: 20, height: 12 }) })))
    run(w, p, 1)
    expect(all.reduce((s, e) => s + at(e).x * 3 + at(e).y, 0)).toBeCloseTo(22263.497367233016, 5)
  })
  test('ten boxes stay on each other for ten seconds', () => {
    const w = new World(), p = new Physics()
    floor(w)
    const all = Array.from({ length: 10 }, (_, i) => box(w, 0, -10 - i * 20, 20, 20))
    run(w, p, 10)
    all.forEach((e, i) => {
      expect(Math.abs(at(e).x)).toBeLessThan(0.5)
      expect(Math.abs(at(e).y + 10 + i * 20)).toBeLessThan(1)
      expect(Math.abs(at(e).rotation)).toBeLessThan(0.01)
      expect(Math.hypot(body(e).vx, body(e).vy)).toBeLessThan(0.5)
    })
  })
  test('a tilted box falls onto a side and rests', () => {
    for (const lean of [0.3, 0.7, 1.2, 2.5, -0.5]) {
      const w = new World()
      floor(w)
      const e = box(w, 0, -60, 30, 30, {}, lean)
      run(w, new Physics(), 4)
      const quarter = at(e).rotation / (Math.PI / 2)
      expect(Math.abs(quarter - Math.round(quarter))).toBeLessThan(0.01)
      expect(at(e).y).toBeCloseTo(-15, 0)
      expect(Math.abs(body(e).spin)).toBeLessThan(0.01)
    }
  })
  test('a box slides from the angle on that its friction says', () => {
    const slides = (lean: number, friction: number) => {
      const w = new World()
      w.spawn(Transform.with({ rotation: lean }), Body.with({ width: 1000, height: 20, mass: 0, turns: true, friction }))
      const n = 20.05, e = box(w, Math.sin(lean) * n, -Math.cos(lean) * n, 20, 20, { friction }, lean)
      run(w, new Physics(), 0.5)
      const x = at(e).x
      run(w, new Physics(), 2)
      return Math.abs(at(e).x - x) > 5
    }
    for (const friction of [0.3, 0.6]) {
      const edge = Math.atan(friction)
      expect(slides(edge - 0.04, friction)).toBe(false)
      expect(slides(edge + 0.04, friction)).toBe(true)
    }
  })
  test('a hit beside the middle turns it, as much as it should', () => {
    const w = new World(), p = new Physics({ gravity: none })
    const e = box(w, 0, 0, 30, 10, { mass: 2 })
    push(e, { x: 0, y: 100 }, { x: 15, y: 0 })
    expect(body(e).vy).toBe(50)
    expect(body(e).spin).toBeCloseTo(15 * 100 / (2 * (900 + 100) / 12), 6)
    run(w, p, 1)
    expect(at(e).rotation).toBeCloseTo(body(e).spin, 3)
    expect(at(e).y).toBeCloseTo(50, 3)
    // A circle that is hit in its middle does not turn.
    const c = w.spawn(Transform.with({ x: 500 }), Body.with({ radius: 5, turns: true }))
    push(c, { x: 10, y: 0 })
    expect(body(c).spin).toBe(0)
  })
  test('nothing gets faster by itself', () => {
    const w = new World({ seed: 4 }), p = new Physics({ gravity: none, bounds: { left: 0, top: 0, right: 400, bottom: 300 } })
    const all: Entity[] = []
    for (let i = 0; i < 40; i++) all.push(box(w, 30 + (i % 8) * 45, 30 + Math.floor(i / 8) * 45, 20, 12, { vx: w.random() * 300 - 150, vy: w.random() * 300 - 150, bounce: 1, friction: 0.2 }, w.random() * 6))
    const energy = () => all.reduce((s, e) => { const b = body(e); return s + b.vx ** 2 + b.vy ** 2 + b.spin ** 2 * (400 + 144) / 12 }, 0)
    let most = energy()
    const start = most
    run(w, p, 6, () => { most = Math.max(most, energy()) })
    expect(most).toBeLessThan(start * 1.05)
    for (const e of all) { expect(at(e).x).toBeGreaterThan(0); expect(at(e).x).toBeLessThan(400); expect(at(e).y).toBeGreaterThan(0); expect(at(e).y).toBeLessThan(300) }
  })
  test('any shape without dents, in any order; others say what is wrong', () => {
    const w = new World()
    floor(w)
    const e = w.spawn(Transform.with({ y: -80, rotation: 0.4 }), Body.with({ points: [20, 10, -20, 10, 0, -14], turns: true, friction: 0.6, bounce: 0 }))
    run(w, new Physics(), 4)
    expect(at(e).y).toBeCloseTo(-10, 0)
    expect(at(e).rotation).toBeCloseTo(0, 1)
    const bad = (points: number[]) => () => { const v = new World(); v.spawn(Transform, Body.with({ points, turns: true })); run(v, new Physics(), dt) }
    expect(bad([0, 0, 1, 1])).toThrow('three corners')
    expect(bad([0, 0, 1, 1, 2, 2])).toThrow('on one line')
    expect(bad(Array.from({ length: 12 }, (_, i) => [Math.cos(i / 6 * Math.PI), Math.sin(i / 6 * Math.PI)]).flat())).toThrow('8 corners')
  })
  test('a low middle stands up again', () => {
    const w = new World()
    floor(w)
    const e = w.spawn(Transform.with({ y: -20, rotation: 1 }), Body.with({ points: [-6, -16, 6, -16, 14, 4, 8, 12, -8, 12, -14, 4], turns: true, centerY: 12, friction: 0.8, bounce: 0 }))
    run(w, new Physics(), 8)
    expect(Math.abs(at(e).rotation)).toBeLessThan(0.05)
  })
  test('the same start gives the same end', () => {
    const go = () => {
      const w = new World({ seed: 3 })
      floor(w)
      const all = Array.from({ length: 40 }, (_, i) => box(w, w.random() * 60, -30 * i, 10 + w.random() * 20, 12, {}, w.random() * 3))
      run(w, new Physics(), 3)
      return all.map((e) => [at(e).x, at(e).y, at(e).rotation])
    }
    expect(go()).toEqual(go())
  })
  test('shock tells how hard something was hit', () => {
    const w = new World(), p = new Physics()
    floor(w)
    const e = box(w, 0, -210, 20, 20)
    let most = 0
    run(w, p, 1.5, () => { most = Math.max(most, body(e).shock) })
    expect(most).toBeGreaterThan(500)
    expect(most).toBeLessThan(720)
    expect(body(e).shock).toBeLessThan(20)
  })
  test('500 boxes in a pile', () => {
    const w = new World({ seed: 5 }), p = new Physics({ bounds: { left: 0, top: -9000, right: 500, bottom: 0 } })
    for (let i = 0; i < 500; i++) box(w, 15 + (i % 20) * 24, -20 - Math.floor(i / 20) * 24, 14 + w.random() * 8, 14 + w.random() * 8, {}, w.random())
    run(w, p, 3)
    const start = performance.now()
    run(w, p, 1)
    const ms = (performance.now() - start) / 120
    console.log(`  500 turning boxes in a pile: ${ms.toFixed(2)} ms per step`)
    expect(ms).toBeLessThan(12)
  })
})

describe('hills', () => {
  test('a wheel rolls over a thousand pieces of flat ground without a bump', () => {
    const w = new World(), p = new Physics()
    w.spawn(Transform, Ground.with({ points: flat(1000) }))
    const e = w.spawn(Transform.with({ x: 20, y: -10 }), Body.with({ radius: 10, turns: true, friction: 1, bounce: 0.3, vx: 600, spin: 60 }))
    run(w, p, 0.5)
    let up = 0
    run(w, p, 14, () => { up = Math.max(up, Math.abs(body(e).vy), Math.abs(at(e).y + 10) * 10) })
    expect(up).toBeLessThan(1)
    expect(body(e).vx).toBeCloseTo(600, 0)
  })
  test('a box slides over it too, and over tiles', () => {
    for (const tiles of [false, true]) {
      const w = new World(), p = new Physics()
      if (tiles) w.spawn(Transform, Tiles.with({ map: new TileMap({ columns: 200, rows: 2, tileWidth: 16, tiles: new Array(400).fill(0), kinds: { 0: 'solid' } }) }))
      else w.spawn(Transform, Ground.with({ points: flat(200, 16) }))
      const e = box(w, 40, -10, 20, 20, { friction: 0, vx: 500 })
      let up = 0
      run(w, p, 5, () => { up = Math.max(up, Math.abs(body(e).vy), Math.abs(at(e).rotation) * 100) })
      expect(up).toBeLessThan(1)
      expect(body(e).vx).toBeCloseTo(500, 0)
    }
  })
  test('things roll into the valley and stay over the ground', () => {
    const w = new World({ seed: 8 }), p = new Physics()
    const points = Array.from({ length: 101 }, (_, i) => [i * 10, ((i - 50) / 50) ** 2 * -300 + Math.sin(i) * 3]).flat()
    w.spawn(Transform, Ground.with({ points }))
    const all = Array.from({ length: 30 }, (_, i) => (i % 2 ? box(w, 100 + i * 27, -400, 24, 14, {}, i) : w.spawn(Transform.with({ x: 100 + i * 27, y: -400 }), Body.with({ radius: 9, turns: true, friction: 0.5 }))))
    run(w, p, 8)
    for (const e of all) { expect(at(e).y).toBeLessThan(5); expect(at(e).x).toBeGreaterThan(200); expect(at(e).x).toBeLessThan(800) }
  })
  test('steps, corners and walls', () => {
    const w = new World(), p = new Physics()
    w.spawn(Transform, Ground.with({ points: [0, 0, 200, 0, 200, -100, 400, -100] }))
    const low = box(w, 100, -10, 20, 20, { friction: 0, vx: 200 })
    const high = box(w, 300, -110, 20, 20, { friction: 0, vx: -200 })
    run(w, p, 0.45)
    expect(at(low).x).toBeCloseTo(190, 0)
    expect(at(low).y).toBeCloseTo(-10, 0)
    run(w, p, 3)
    expect(at(high).y).toBeGreaterThan(-60)
  })
  test('nothing fast passes', () => {
    for (const speed of [500, 3000, 30_000]) for (const turn of [0, 20]) {
      const w = new World(), p = new Physics()
      w.spawn(Transform, Ground.with({ points: flat(50, 40) }))
      const all = [box(w, 500, -200, 10, 4, { vy: speed, spin: turn }), w.spawn(Transform.with({ x: 700, y: -200 }), Body.with({ radius: 3, turns: true, vy: speed, vx: speed / 3 }))]
      // Out of the map to the right is allowed, below is not.
      run(w, p, 0.3)
      for (const e of all) if (at(e).x < 2000) expect(at(e).y).toBeLessThan(0.5)
    }
  })
  test('ice', () => {
    const far = (friction: number) => {
      const w = new World()
      w.spawn(Transform, Ground.with({ points: flat(400), friction }))
      const e = box(w, 50, -10, 20, 20, { vx: 400, friction: 0.8 })
      run(w, new Physics(), 2)
      return at(e).x
    }
    expect(far(0.05)).toBeGreaterThan(far(1) + 300)
  })
  test('one-way tiles, and slopes', () => {
    const w = new World(), p = new Physics()
    const map = TileMap.fromText(['      ', ' --   ', '    / ', '######'], { '-': { tile: 1, kind: 'one-way' }, '/': { tile: 2, kind: { slope: [0, 1] } }, '#': { tile: 0, kind: 'solid' } }, { tileWidth: 40 })
    w.spawn(Transform, Tiles.with({ map }))
    const from = box(w, 80, 100, 16, 16, { vy: -420 })
    let high = Infinity
    run(w, p, 3, () => { high = Math.min(high, at(from).y) })
    expect(high).toBeLessThan(30)
    expect(at(from).y).toBeCloseTo(32, 0)
    const ball = w.spawn(Transform.with({ x: 190, y: 60 }), Body.with({ radius: 8, turns: true, friction: 1, bounce: 0 }))
    run(w, p, 1)
    expect(at(ball).x).toBeLessThan(175)
    expect(body(ball).spin).toBeLessThan(-1)
  })
  test('a map that changes', () => {
    const w = new World(), p = new Physics()
    const map = new TileMap({ columns: 5, rows: 1, tileWidth: 20, tiles: [0, 0, 0, 0, 0], kinds: { 0: 'solid' } })
    w.spawn(Transform, Tiles.with({ map }))
    const e = box(w, 50, -6, 12, 12)
    run(w, p, 1)
    expect(at(e).y).toBeCloseTo(-6, 0)
    map.set(2, 0, -1)
    run(w, p, 1)
    expect(at(e).y).toBeGreaterThan(50)
  })
})

describe('joints', () => {
  test('a pendulum swings as fast as it should', () => {
    const w = new World(), p = new Physics()
    // A small heavy thing on a long arm.
    const e = w.spawn(Transform.with({ x: Math.sin(0.1) * 200, y: Math.cos(0.1) * 200 }), Body.with({ radius: 1, turns: true }))
    e.add(Rope.with({ length: 200 }))
    let zero = 0, was = 1, time = 0
    const times: number[] = []
    run(w, p, 9, () => { time += dt; const x = at(e).x; if (was > 0 !== x > 0) { times.push(time); zero++ } was = x })
    expect(zero).toBeGreaterThan(5)
    expect((times[4] - times[0]) / 2).toBeCloseTo(2 * Math.PI * Math.sqrt(200 / 980), 1)
    expect(Math.hypot(at(e).x, at(e).y)).toBeCloseTo(200, 0)
  })
  test('a door turns around its pin, between its limits, and with a motor', () => {
    const w = new World(), p = new Physics({ gravity: none })
    const e = box(w, 30, 0, 60, 10)
    e.add(Hinge.with({ x: -30, min: -1, max: 1, speed: 4, torque: 2e5 }))
    run(w, p, 0.1)
    expect(body(e).spin).toBeCloseTo(4, 1)
    run(w, p, 1)
    expect(at(e).rotation).toBeCloseTo(1, 1)
    expect(Math.hypot(at(e).x, at(e).y)).toBeCloseTo(30, 0)
    e.get(Hinge).speed = -4
    run(w, p, 1.5)
    expect(at(e).rotation).toBeCloseTo(-1, 1)
  })
  test('a car drives, and its springs carry it', () => {
    const w = new World(), p = new Physics()
    w.spawn(Transform, Ground.with({ points: flat(600) }))
    const car = box(w, 200, -30, 80, 20, { mass: 4 })
    const wheels = [-28, 28].map((x) => w.spawn(Transform.with({ x: 200 + x, y: -12 }), Body.with({ radius: 12, turns: true, friction: 1.2, bounce: 0 }), Wheel.with({ to: car })))
    run(w, p, 2)
    expect(Math.abs(at(car).x - 200)).toBeLessThan(1)
    expect(Math.abs(at(car).rotation)).toBeLessThan(0.02)
    const high = at(car).y
    expect(high).toBeGreaterThan(-30); expect(high).toBeLessThan(-22)
    for (const e of wheels) Object.assign(e.get(Wheel), { speed: 20, force: 1500 })
    run(w, p, 4)
    // Without slipping, that is how fast it is.
    expect(body(car).vx).toBeCloseTo(240, -1)
    for (const e of wheels) e.get(Wheel).speed = 0
    run(w, p, 2)
    expect(Math.abs(body(car).vx)).toBeLessThan(5)
  })
  test('a hanging bridge carries a weight', () => {
    const w = new World(), p = new Physics()
    let last: Entity | null = null
    const planks = Array.from({ length: 12 }, (_, i) => {
      const e = box(w, i * 20 + 10, 0, 20, 5, { mass: 1 })
      e.add(Hinge.with({ to: last, x: -10 }))
      return (last = e)
    })
    w.spawn(Hinge.with({ from: last, x: 10 }))
    const load = w.spawn(Transform.with({ x: 120, y: -20 }), Body.with({ radius: 10, mass: 8, turns: true, friction: 1, bounce: 0 }))
    run(w, p, 4)
    expect(at(load).y).toBeLessThan(80)
    expect(at(load).x).toBeGreaterThan(80); expect(at(load).x).toBeLessThan(160)
    // No gap between two of them.
    for (let i = 1; i < planks.length; i++) {
      const a = at(planks[i - 1]), b = at(planks[i])
      expect(Math.hypot(a.x + Math.cos(a.rotation) * 10 - b.x + Math.cos(b.rotation) * 10, a.y + Math.sin(a.rotation) * 10 - b.y + Math.sin(b.rotation) * 10)).toBeLessThan(1.5)
    }
  })
  test('a rope, and a spring that hangs as low as it should', () => {
    const w = new World(), p = new Physics()
    const a = box(w, 0, 0, 10, 10), b = box(w, 200, 0, 10, 10)
    a.add(Rope.with({ toX: 0, toY: -50, length: 100 }))
    b.add(Spring.with({ toX: 200, toY: -50, length: 50, bounce: 2, damping: 1 }))
    run(w, p, 6)
    expect(at(a).y).toBeCloseTo(50, 0)
    expect(a.get(Rope).load).toBeCloseTo(980, -2)
    expect(at(b).y).toBeCloseTo(980 / (2 * Math.PI * 2) ** 2, 0)
  })
  test('a lift goes up with its load, stays level, stops at the top, and holds', () => {
    const w = new World(), p = new Physics()
    const lift = box(w, 0, 0, 100, 10, { mass: 2 })
    lift.add(Slider.with({ angle: -Math.PI / 2, min: 0, max: 120, speed: 60, force: 8000 }))
    // Not in the middle, so it would tip over.
    const load = box(w, 35, -16, 20, 20, { mass: 2, friction: 1 })
    run(w, p, 1)
    expect(at(lift).y).toBeCloseTo(-60, -1)
    expect(Math.abs(at(lift).rotation)).toBeLessThan(0.02)
    expect(Math.abs(at(lift).x)).toBeLessThan(0.5)
    run(w, p, 2)
    expect(at(lift).y).toBeCloseTo(-120, 0)
    expect(at(load).y).toBeCloseTo(-135, -1)
    lift.get(Slider).speed = 0
    lift.get(Slider).max = Infinity
    run(w, p, 1)
    expect(at(lift).y).toBeCloseTo(-120, 0)
    // Without strength it comes down, to the lower end.
    lift.get(Slider).force = 0
    run(w, p, 3)
    expect(at(lift).y).toBeCloseTo(0, 0)
  })
  test('a drawer comes along with its chest, also when that is tilted', () => {
    const w = new World(), p = new Physics({ gravity: none })
    const chest = box(w, 0, 0, 40, 40, { mass: 5, spin: 1 }), drawer = box(w, 0, 0, 30, 8)
    drawer.add(Slider.with({ to: chest, max: 30, min: 0, speed: 20, force: 3000 }))
    run(w, p, 3)
    const c = at(chest), d = at(drawer)
    expect(c.rotation).toBeGreaterThan(1)
    expect(d.rotation - c.rotation).toBeCloseTo(0, 1)
    const x = d.x - c.x, y = d.y - c.y
    expect(x * Math.cos(c.rotation) + y * Math.sin(c.rotation)).toBeCloseTo(30, 0)
    expect(Math.abs(-x * Math.sin(c.rotation) + y * Math.cos(c.rotation))).toBeLessThan(0.5)
  })
  test('a pulley: the heavier one goes down, as fast as it should, and a ratio lifts double', () => {
    const w = new World(), p = new Physics()
    const two = (x: number, mass: number, mass2: number, ratio: number) => {
      const a = box(w, x, 0, 10, 10, { mass }), b = box(w, x + 60, 0, 10, 10, { mass: mass2 })
      a.add(Pulley.with({ to: b, rollX: x, rollY: -200, toRollX: x + 60, toRollY: -200, ratio }))
      return [a, b]
    }
    const [a, b] = two(0, 2, 1, 1), [c, d] = two(300, 1, 2, 2)
    run(w, p, 0.5)
    // Three masses to move, and one more on this side.
    expect(at(a).y).toBeCloseTo(980 / 3 * 0.5 ** 2 / 2, -1)
    expect(at(b).y).toBeCloseTo(-at(a).y, 0)
    expect([Math.abs(at(c).y) < 1, Math.abs(at(d).y) < 1]).toEqual([true, true])
    // A rope does not push: with the end lifted, the other falls freely.
    const before = body(d).vy
    body(c).vy = -300
    c.get(Body).gravity = 0
    run(w, p, 0.1)
    expect(body(d).vy - before).toBeCloseTo(98, -1)
  })
  test('gears turn in opposite ways, by their teeth', () => {
    const w = new World(), p = new Physics()
    const disc = (x: number, radius: number, more = {}) => w.spawn(Transform.with({ x }), Body.with({ radius, turns: true }), Hinge.with(more))
    const big = disc(0, 40, { speed: 2, torque: 1e6 }), small = disc(60, 20), chain = disc(200, 20)
    small.add(Gear.with({ to: big, ratio: 2 }))
    chain.add(Gear.with({ to: big, ratio: -1 }))
    run(w, p, 3)
    expect(body(big).spin).toBeCloseTo(2, 1)
    expect(body(small).spin).toBeCloseTo(-4, 1)
    expect(body(chain).spin).toBeCloseTo(2, 1)
    expect(at(small).rotation + 2 * at(big).rotation).toBeCloseTo(0, 1)
  })
  test('gravity can change, for upright and for turning things', () => {
    for (const turns of [false, true]) {
      const w = new World(), p = new Physics(), e = w.spawn(Transform, Body.with({ width: 10, height: 10, turns }))
      Object.assign(p.gravity, { x: 500, y: 0 })
      run(w, p, 1)
      expect(body(e).vx).toBeCloseTo(500, 0); expect(body(e).vy).toBeCloseTo(0, 5)
    }
  })
  test('drags to a point', () => {
    const w = new World(), p = new Physics()
    const e = box(w, 0, 0, 20, 20, { gravity: 0 })
    e.add(Spring.with({ length: 0, toX: 100, toY: -40, bounce: 4, damping: 1 }))
    run(w, p, 2)
    expect(at(e).x).toBeCloseTo(100, 0); expect(at(e).y).toBeCloseTo(-40, 0)
  })
  test('welded together, until it is too much', () => {
    const w = new World(), breaks: Entity[] = []
    const p = new Physics().broke(Weld, (e) => breaks.push(e))
    const arm = box(w, 40, 0, 80, 10)
    arm.add(Weld.with({ x: -40, breaks: 6000 }))
    run(w, p, 2)
    expect(Math.abs(at(arm).y)).toBeLessThan(1)
    expect(Math.abs(at(arm).rotation)).toBeLessThan(0.05)
    box(w, 40, -60, 20, 20, { mass: 12 })
    run(w, p, 1)
    expect(breaks.length).toBe(1)
    expect(breaks[0].is(arm)).toBe(true)
    expect(arm.has(Weld)).toBe(false)
    expect(at(arm).y).toBeGreaterThan(100)
  })
  test('lets go when the other one is destroyed, and does not collide with it before', () => {
    const w = new World(), p = new Physics()
    const a = box(w, 0, 0, 20, 20, { mass: 0 }), b = box(w, 5, 5, 20, 20)
    b.add(Hinge.with({ to: a }))
    run(w, p, 1)
    expect(Math.hypot(at(b).x - 5, at(b).y - 5)).toBeLessThan(1)
    a.destroy()
    run(w, p, 0.5)
    expect(b.has(Hinge)).toBe(false)
    expect(at(b).y).toBeGreaterThan(50)
  })
})

describe('others on hills', () => {
  const hills = [0, 0, 200, 0, 300, -60, 400, -60, 400, 40, 700, 40]
  test('rays see hills from the front, and turned bodies', () => {
    const w = new World()
    const g = w.spawn(Transform.with({ x: 10 }), Ground.with({ points: hills }))
    const down = ray(w, { x: 260, y: -300 }, { x: 260, y: 300 })!
    expect(down.entity.is(g)).toBe(true)
    expect(down.y).toBeCloseTo(-30, 6)
    expect(down.normal.x).toBeLessThan(0); expect(down.normal.y).toBeLessThan(0)
    expect(ray(w, { x: 100, y: 200 }, { x: 100, y: -200 })).toBe(null)
    const e = box(w, 100, -100, 20, 20, {}, Math.PI / 4)
    const hit = ray(w, { x: 0, y: -100 }, { x: 200, y: -100 })!
    expect(hit.entity.is(e)).toBe(true)
    expect(hit.x).toBeCloseTo(100 - Math.SQRT2 * 10, 6)
    expect(ray(w, { x: 0, y: -112 }, { x: 200, y: -112 })!.normal.x).toBeCloseTo(-Math.SQRT1_2, 6)
    expect(ray(w, { x: 0, y: -115 }, { x: 200, y: -115 })).toBe(null)
  })
  test('a character walks up and down them, stops at walls, and stands on a tilted plank', () => {
    const w = new World()
    w.spawn(Transform, Ground.with({ points: hills }))
    const e = w.spawn(Transform.with({ x: 100, y: -30 }), Body.with({ width: 16, height: 30, mass: 0 }))
    const m = new Mover(e)
    const walk = (vx: number, seconds: number) => { for (let i = 0; i < seconds * 120; i++) { m.vx = vx; m.vy += 1500 * dt; m.move(dt) } }
    walk(0, 0.5)
    expect(m.floor).toBe(true)
    expect(at(e).y).toBeCloseTo(-15, 0)
    walk(150, 1)
    expect(m.floor).toBe(true)
    expect(m.lean).toBeCloseTo(Math.atan2(-60, 100), 1)
    walk(150, 0.6)
    expect(at(e).y).toBeCloseTo(-75, 0)
    walk(150, 1.5)
    expect(at(e).x).toBeGreaterThan(450)
    expect(at(e).y).toBeCloseTo(25, 0)
    walk(-150, 2)
    expect(at(e).x).toBeCloseTo(408, 0)
    expect(m.wall).toBe(-1)
  })
})
