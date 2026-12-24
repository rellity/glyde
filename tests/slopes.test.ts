import { describe, expect, test } from 'bun:test'
import { Body, layers, Mover, path, Physics, ray, tiled, Sheet, TileMap, Tiles, Transform, World } from '../packages/glyde/src'

const dt = 1 / 120
const legend = {
  '#': { tile: 0, kind: 'solid' }, '=': { tile: 1, kind: 'one-way' },
  '/': { tile: 2, kind: { slope: [0, 1] } }, '\\': { tile: 3, kind: { slope: [1, 0] } },
  a: { tile: 4, kind: { slope: [0, 0.5] } }, b: { tile: 5, kind: { slope: [0.5, 1] } },
  c: { tile: 6, kind: { slope: [1, 0.5] } }, d: { tile: 7, kind: { slope: [0.5, 0] } },
} as const
const hill = ['....................', '....................', '....../\\............', '...../##\\...........', '.h../####\\...ab#cd..', '####################']
const make = (rows: string[]) => {
  const world = new World()
  const map = TileMap.fromText(rows, legend, { tileWidth: 20 })
  world.spawn(Transform, Tiles.with({ map }))
  return { world, map }
}
/** The highest ground under a span, found by looking at each point of it. */
const ground = (map: TileMap, left: number, right: number, from: number): number => {
  let best = map.height
  for (let i = 0; i <= 200; i++) {
    const x = Math.min(right - 1e-6, left + (right - left) * i / 200 + 1e-6)
    for (let y = Math.max(0, Math.floor(from / 20 - 1)); y < map.rows; y++) {
      const c = Math.floor(x / 20), kind = map.kind(c, y)
      if (kind === 'open') continue
      const h = typeof kind === 'string' ? 1 : kind.slope[0] + (kind.slope[1] - kind.slope[0]) * (x / 20 - c)
      best = Math.min(best, (y + 1 - h) * 20)
      break
    }
  }
  return best
}

describe('slopes', () => {
  test('are mirrored with their tile, and read from Tiled', () => {
    const map = new TileMap({ columns: 3, rows: 1, tileWidth: 8, kinds: { 7: { slope: [0, 0.5] } } })
    map.set(0, 0, 7); map.set(1, 0, 7, true); map.set(2, 0, 7, false, true)
    expect([map.kind(0, 0), map.kind(1, 0), map.kind(2, 0)]).toEqual([{ slope: [0, 0.5] }, { slope: [0.5, 0] }, 'solid'])
    expect(() => map.setKind(1, { slope: [0, 2] })).toThrow('from 0 to 1')
    const level = (value: string) => ({
      orientation: 'orthogonal', infinite: false, width: 1, height: 1, tilewidth: 16, tileheight: 16, layers: [{ type: 'tilelayer', name: 'a', width: 1, height: 1, data: [1] }],
      tilesets: [{ firstgid: 1, name: 'g', tiles: [{ id: 0, properties: [{ name: 'slope', value }] }] }],
    })
    expect(tiled(level('0, 1'), new Sheet('x')).layers.a.kind(0, 0)).toEqual({ slope: [0, 1] })
    expect(() => tiled(level('up'), new Sheet('x'))).toThrow('"0,1"')
  })
  for (const speed of [20, 100, 333, 1500, 6000]) test(`a character stays on them at ${speed} per second, both ways`, () => {
    const { world, map } = make(hill)
    const hero = world.spawn(Transform.with({ x: 30, y: 91 }), Body.with({ width: 12, height: 18, mass: 0 }))
    const m = new Mover(hero), at = hero.get(Transform)
    const go = (vx: number) => { m.vx = vx; m.vy += 900 * dt; m.move(dt) }
    go(0); go(0)
    for (const way of [1, -1]) {
      let steps = 0
      while (way > 0 ? at.x < 370 : at.x > 30) {
        go(speed * way)
        if (!m.floor || m.wall) throw new Error(`floor ${m.floor}, wall ${m.wall} at ${at.x}, ${at.y}`)
        expect(Math.abs(at.y + 9 - ground(map, at.x - 6, at.x + 6, at.y - 9))).toBeLessThan(0.15)
        if (++steps > 400 / speed / dt + 5) throw new Error(`It is slower than it should be, at ${at.x}`)
      }
    }
  })
  test('it leans, and can jump off and land on them', () => {
    const { world, map } = make(hill)
    const hero = world.spawn(Transform.with({ x: 90, y: 50 }), Body.with({ width: 12, height: 18, mass: 0 }))
    const m = new Mover(hero), at = hero.get(Transform)
    const go = (n: number, vx = 0) => { for (let i = 0; i < n; i++) { m.vx = vx; m.vy += 900 * dt; m.move(dt) } }
    go(100)
    expect([m.floor, m.lean]).toEqual([true, -Math.PI / 4])
    const y = at.y
    m.vy = -300; go(10, 60)
    expect(m.floor).toBe(false)
    expect(at.y).toBeLessThan(y - 15)
    go(100)
    expect(m.floor).toBe(true)
    expect(at.y + 9).toBeCloseTo(ground(map, at.x - 6, at.x + 6, at.y - 9), 1)
  })
  test('the high side is a wall, and so is a low ceiling', () => {
    const { world } = make(['......', '.h./..', '######'])
    const hero = world.spawn(Transform.with({ x: 110, y: 31 }), Body.with({ width: 12, height: 18, mass: 0 }))
    const m = new Mover(hero)
    const go = (n: number, vx: number) => { for (let i = 0; i < n; i++) { m.vx = vx; m.vy += 900 * dt; m.move(dt) } }
    go(100, -100)
    expect([hero.get(Transform).x, m.wall]).toEqual([86, -1])
    const low = make(['######', '.h..../', '#######'])
    const other = low.world.spawn(Transform.with({ x: 30, y: 31 }), Body.with({ width: 12, height: 18, mass: 0 }))
    low.map.set(5, 1, 2)
    const n = new Mover(other)
    for (let i = 0; i < 200; i++) { n.vx = 100; n.vy += 900 * dt; n.move(dt) }
    expect(n.wall).toBe(1)
    expect(other.get(Transform).y - 9).toBeGreaterThanOrEqual(20)
    expect(other.get(Transform).x).toBeLessThan(97)
  })
  test('a character never ends up in the ground, whatever it does', () => {
    const { world, map } = make(['############', '#h.........#', '#..../##\\..#', '#=../####\\.#', '#..ab####cd#', '#/.....\\..##', '############'])
    const hero = world.spawn(Transform.with({ x: 30, y: 30 }), Body.with({ width: 12, height: 18, mass: 0 }))
    const m = new Mover(hero), at = hero.get(Transform), random = new World({ seed: 5 })
    let landed = 0
    for (let i = 0; i < 6000; i++) {
      if (random.random() < 0.1) m.vy = -random.random() * 2000
      m.vx = (random.random() - 0.5) * (i % 500 < 250 ? 300 : 6000); m.vy += 900 * dt; m.move(dt)
      if (m.lean) landed++
      for (let j = 0; j <= 12; j++) for (const y of [at.y - 8.8, at.y, at.y + 8.8]) {
        const x = at.x - 5.9 + 11.8 * j / 12
        const { column, row } = map.at(x, y), kind = map.kind(column, row)
        const h = kind === 'solid' ? 1 : typeof kind === 'object' ? kind.slope[0] + (kind.slope[1] - kind.slope[0]) * (x / 20 - column) : 0
        if (row + 1 - y / 20 < h) throw new Error(`In the ground at ${at.x}, ${at.y} in step ${i}`)
      }
    }
    expect(landed).toBeGreaterThan(100)
  })
  const slide = (body: Parameters<typeof Body.with>[0], seconds: number, rows = ['........', '.......', './......', '/#......', '##......', '########']) => {
    const { world, map } = make(rows)
    const e = world.spawn(Transform.with({ x: 28, y: 30 }), Body.with(body))
    const p = new Physics()
    let low = -Infinity
    for (let i = 0; i < seconds / dt; i++) {
      p.run(world, dt)
      const t = e.get(Transform), half = (body.radius ?? body.height! / 2)
      low = Math.max(low, t.y + half - map.height)
    }
    return { e, at: e.get(Transform), low }
  }
  test('balls roll down, boxes slide unless they are rough, and nothing sinks in', () => {
    const down = ['', '', '#', '#\\', '##\\', '#'.repeat(40), '#'.repeat(40)].map((r) => r.padEnd(40, '.'))
    const ball = slide({ radius: 6, bounce: 0, friction: 0 }, 1.2, down)
    expect(ball.at.x).toBeGreaterThan(80)
    const smooth = slide({ width: 12, height: 12, bounce: 0, friction: 0 }, 1.2, down)
    expect(smooth.at.x).toBeGreaterThan(80)
    const rough = slide({ width: 12, height: 12, bounce: 0, friction: 2 }, 1.2, down)
    expect(rough.at.x).toBeLessThan(50)
    for (const s of [ball, smooth, rough]) expect(s.low).toBeLessThan(-39)
  })
  test('fast things do not pass through', () => {
    for (const body of [{ radius: 3 }, { width: 6, height: 6 }]) {
      const { e, low } = slide({ ...body, vx: 900, vy: 5000, bounce: 0 }, 1, ['', '', '.../', '../#', ''].map((r, i) => r.padEnd(60, i < 2 ? '.' : '#')))
      expect(low).toBeLessThan(-15)
      expect(e.get(Transform).y).toBeLessThan(100)
    }
  })
  test('a box slides over the joint of two slopes and onto flat ground without a stop', () => {
    const { world } = make(['................', '................', '#...............', '#cd.............', '################'])
    const e = world.spawn(Transform.with({ x: 10, y: 30 }), Body.with({ width: 10, height: 10, bounce: 0, friction: 0, vx: 80 }))
    const p = new Physics()
    let least = Infinity
    for (let i = 0; i < 240; i++) { p.run(world, dt); least = Math.min(least, e.get(Body).vx) }
    expect(least).toBeGreaterThan(70)
    expect(e.get(Transform).x).toBeGreaterThan(160)
  })
})

describe('rays', () => {
  test('agree with a slow look at each point, on random maps', () => {
    const random = new World({ seed: 11 })
    const pick = (n: number) => Math.floor(random.random() * n)
    let hits = 0
    for (let round = 0; round < 40; round++) {
      const rows = Array.from({ length: 9 }, () => Array.from({ length: 12 }, () => '.....#/\\ab'[pick(10)]).join(''))
      const { world, map } = make(rows)
      world.query([Tiles]).count
      const boxes = Array.from({ length: 3 }, () => ({ x: pick(240), y: pick(180), w: 6 + pick(20), h: 6 + pick(20), r: random.random() < 0.5 ? 4 + pick(12) : 0 }))
      for (const o of boxes) world.spawn(Transform.with(o), o.r ? Body.with({ radius: o.r }) : Body.with({ width: o.w, height: o.h }))
      const inside = (x: number, y: number) => {
        const { column, row } = map.at(x, y), kind = map.kind(column, row)
        if (kind === 'solid') return true
        if (typeof kind === 'object' && row + 1 - y / 20 < kind.slope[0] + (kind.slope[1] - kind.slope[0]) * (x / 20 - column)) return true
        return boxes.some((o) => (o.r ? Math.hypot(x - o.x, y - o.y) < o.r : Math.abs(x - o.x) < o.w / 2 && Math.abs(y - o.y) < o.h / 2))
      }
      for (let i = 0; i < 60; i++) {
        const a = { x: random.random() * 300 - 30, y: random.random() * 240 - 30 }, b = { x: random.random() * 300 - 30, y: random.random() * 240 - 30 }
        if (inside(a.x, a.y)) continue
        const long = Math.hypot(b.x - a.x, b.y - a.y), n = Math.ceil(long * 20)
        let slow = Infinity
        for (let j = 1; j < n; j++) if (inside(a.x + (b.x - a.x) * j / n, a.y + (b.y - a.y) * j / n)) { slow = long * j / n; break }
        const hit = ray(world, a, b)
        const { x: hx = 0, y: hy = 0 } = hit ?? {}
        if (hit) {
          hits++
          expect(Math.hypot(hit.normal.x, hit.normal.y)).toBeCloseTo(1, 6)
          // It looks back to where it came from.
          expect(hit.normal.x * (b.x - a.x) + hit.normal.y * (b.y - a.y)).toBeLessThan(1e-6)
        }
        // The slow one can miss a corner that is cut by less than its steps.
        if (hit && slow > hit.distance + 0.2) {
          const d = 0.12 / long
          const behind = [1e-3, 0.02, 0.25, 0.5, 1, 2].some((k) => inside(hx + (b.x - a.x) * d * k, hy + (b.y - a.y) * d * k) || inside(hx - hit.normal.x * 0.05, hy - hit.normal.y * 0.05) || inside(hx - hit.normal.x * 1e-4, hy - hit.normal.y * 1e-4))
          if (!behind) throw new Error(`Nothing is at ${hx}, ${hy}`)
        } else expect(Math.abs((hit?.distance ?? 1e9) - Math.min(slow, 1e9))).toBeLessThan(0.2)
      }
    }
    expect(hits).toBeGreaterThan(500)
  })
  test('layers, sensors, the one who looks, and one-way ground', () => {
    const { world } = make(['....', '.==.', '....'])
    const { walls, folk } = layers('walls', 'folk')
    const [a, b] = [{ x: 5, y: 45 }, { x: 75, y: 45 }]
    const eye = world.spawn(Transform.with(a), Body.with({ radius: 4, layer: folk }))
    const other = world.spawn(Transform.with({ x: 40, y: 45 }), Body.with({ radius: 5, layer: folk }))
    expect(ray(world, a, b)!.entity.is(other)).toBe(true)
    expect(ray(world, a, b)!.distance).toBeCloseTo(30, 6)
    expect(ray(world, b, a, { ignore: other })!.entity.is(eye)).toBe(true)
    expect(ray(world, a, b, { hits: walls })).toBeNull()
    other.get(Body).sensor = true
    expect(ray(world, a, b)).toBeNull()
    expect(ray(world, a, b, { sensors: true })).not.toBeNull()
    expect(ray(world, { x: 30, y: 38 }, { x: 30, y: 0 })).toBeNull()
    expect(ray(world, { x: 30, y: 0 }, { x: 30, y: 38 })!.normal).toEqual({ x: 0, y: -1 })
    expect(ray(world, a, a)).toBeNull()
  })
})

describe('paths', () => {
  const length = (a: { x: number; y: number }, points: { x: number; y: number }[]) => points.reduce(([sum, at], p) => [sum + Math.hypot(p.x - at.x, p.y - at.y), p] as [number, typeof a], [0, a] as [number, typeof a])[0]
  test('go around walls, and straight where they can', () => {
    const map = TileMap.fromText(['......', '..##..', '......'], legend, { tileWidth: 20 })
    expect(path(map, { x: 5, y: 5 }, { x: 110, y: 8 })).toEqual([{ x: 110, y: 8 }])
    const p = path(map, { x: 10, y: 30 }, { x: 110, y: 30 }, { size: 10 })!
    expect(p.at(-1)).toEqual({ x: 110, y: 30 })
    expect(p.length).toBe(3)
    const plain = path(map, { x: 10, y: 30 }, { x: 110, y: 30 }, { diagonal: false })!
    let at = { x: 10, y: 30 }
    for (const q of plain) { expect(q.x === at.x || q.y === at.y).toBe(true); at = q }
  })
  test('size: a large one takes another way, or none', () => {
    const map = TileMap.fromText(['.......', '...#...', '...#...', '...#...', '...#...', '.......', '.......'], legend, { tileWidth: 20 })
    const a = { x: 40, y: 40 }, b = { x: 100, y: 40 }
    expect(path(map, a, b, { size: 12 })!.some((p) => p.y < 20)).toBe(true)
    const large = path(map, a, b, { size: 36 })!
    expect(large.every((p) => p.y > 20)).toBe(true)
    expect(path(map, a, b, { size: 45 })).toBeNull()
    expect(path(map, a, { x: 70, y: 50 }, { size: 12 })!.at(-1)!.x).toBe(50)
  })
  test('never cut a wall, and are found whenever there is one', () => {
    const random = new World({ seed: 3 })
    let found = 0, none = 0
    for (let round = 0; round < 300; round++) {
      const map = TileMap.fromText(Array.from({ length: 14 }, () => Array.from({ length: 18 }, () => (random.random() < 0.28 ? '#' : '.')).join('')), legend, { tileWidth: 20 })
      const size = [0, 12, 20, 34][round % 4], half = size / 2 - 0.001
      const fits = (x: number, y: number) => {
        for (let r = Math.floor((y - Math.max(0, half)) / 20); r <= Math.floor((y + Math.max(0, half)) / 20); r++) for (let c = Math.floor((x - Math.max(0, half)) / 20); c <= Math.floor((x + Math.max(0, half)) / 20); c++) {
          if (c < 0 || r < 0 || c >= 18 || r >= 14 || map.kind(c, r) === 'solid') return false
        }
        return true
      }
      const place = () => { for (let i = 0; i < 500; i++) { const p = { x: random.random() * 360, y: random.random() * 280 }; if (fits(p.x, p.y)) return p } return null }
      const a = place(), b = place()
      if (!a || !b) continue
      // Everything that can be reached in steps of half a tile.
      const seen = new Set<string>(), key = (x: number, y: number) => `${x},${y}`
      const p = path(map, a, b, { size })
      if (p) {
        found++
        expect(p.at(-1)).toEqual(b)
        let at = a
        for (const q of p) {
          const n = Math.ceil(Math.hypot(q.x - at.x, q.y - at.y) * 4) + 1
          for (let i = 0; i <= n; i++) if (!fits(at.x + (q.x - at.x) * i / n, at.y + (q.y - at.y) * i / n)) throw new Error(`Through a wall in round ${round}`)
          at = q
        }
        const straight = path(map, a, b, { size, diagonal: false })
        expect(straight && length(a, straight)).toBeGreaterThanOrEqual(length(a, p) - 40)
      } else {
        none++
        const open = [[Math.round(a.x / 10), Math.round(a.y / 10)]]
        while (open.length) {
          const [x, y] = open.pop()!
          if (seen.has(key(x, y)) || !fits(x * 10, y * 10)) continue
          seen.add(key(x, y))
          if (Math.hypot(x * 10 - b.x, y * 10 - b.y) < 5) throw new Error(`There is a way in round ${round}`)
          open.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1])
        }
      }
    }
    expect(found).toBeGreaterThan(80)
    expect(none).toBeGreaterThan(20)
  })
  test('large maps are quick', () => {
    const n = 200
    const rows = Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => (y % 8 === 4 && x !== (y % 16 === 4 ? 0 : n - 1) ? '#' : '.')).join(''))
    const map = TileMap.fromText(rows, legend, { tileWidth: 20 })
    path(map, { x: 10, y: 10 }, { x: 10, y: 3990 }, { size: 16 })
    const start = performance.now()
    for (let i = 0; i < 5; i++) expect(path(map, { x: 10, y: 10 }, { x: 10, y: 3990 }, { size: 16 })).not.toBeNull()
    const ms = (performance.now() - start) / 5
    console.log(`  a way through 40,000 tiles: ${ms.toFixed(1)} ms`)
    expect(ms).toBeLessThan(150)
  })
})
