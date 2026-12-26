import { describe, expect, test } from 'bun:test'
import { Camera, facing, Group, isometric, Land, Light, Mover, Particles, Physics, random, Scene, Sheet, simulate, Sprite, TileMap, Tiles, type Bounds, type LandPoint } from 'glyde'
import { Quads, STRIDE } from '../packages/glyde/src/gpu/quads'
import { behind } from '../packages/glyde/src/iso/paint'

const art = (w: number, h: number) => { const s = new Sheet('x', { frameWidth: w, frameHeight: h }); s.width = w * 16; s.height = h * 4; return s }
const ground = art(64, 32), upright = art(64, 80), tree = art(96, 160), person = art(24, 40)
const kinds = {
  grass: 0, floor: 1, water: { ground: 2, solid: true },
  wall: { sheet: upright, wall: [0, 1], cut: [2, 3], post: [4, 5] }, door: { sheet: upright, wall: [6, 7], open: [8, 9] }, glass: { sheet: upright, wall: [10, 11], clear: true },
  crate: { sheet: upright, object: 12, solid: true, clear: true }, tree: { sheet: tree, object: 0, solid: 0.5 }, stairs: { sheet: art(128, 128), stairs: [0, 1, 2, 3] },
} as const
class Place extends Scene {
  view = isometric()
  land = new Land({ kinds, sheet: ground, columns: 24, rows: 24, floors: 3 })
  physics = new Physics({ gravity: { x: 0, y: 0 } })
  hero = this.add(new Sprite(person, { x: 5 * 32, y: 5 * 32, anchorY: 1 }))
  body = this.physics.add(this.hero, { radius: 8 })
  enter() { this.land.follow = this.hero; this.land.physics = this.physics; for (let r = 0; r < 24; r++) for (let c = 0; c < 24; c++) this.land.ground(c, r, 'grass') }
  step(dt: number) { this.physics.step(dt) }
  /** Walls around some tiles. */
  room(left: number, top: number, width: number, height: number, floor = 0) {
    for (let c = left; c < left + width; c++) this.land.wall(c, top, 'north', 'wall', floor).wall(c, top + height - 1, 'south', 'wall', floor)
    for (let r = top; r < top + height; r++) this.land.wall(left, r, 'west', 'wall', floor).wall(left + width - 1, r, 'east', 'wall', floor)
  }
  go(x: number, y: number, seconds: number) { for (let i = 0; i < seconds * 120; i++) { this.body.vx = x * 90; this.body.vy = y * 90; this.tick() } }
}

describe('isometric view', () => {
  test('goes there and back, on every floor and with a camera', () => {
    const view = isometric({ tile: 20, width: 60, height: 32, level: 40 }), next = random(3)
    const camera = new Camera()
    camera.view = view
    for (let i = 0; i < 300; i++) {
      const x = next() * 900 - 300, y = next() * 900 - 300, floor = Math.floor(next() * 4)
      const p = view.project(x, y, floor), q = view.unproject(p.x, p.y, floor)
      expect(q.x).toBeCloseTo(x, 6); expect(q.y).toBeCloseTo(y, 6)
      camera.x = next() * 500; camera.y = next() * 500; camera.zoom = 0.5 + next() * 2; camera.floor = next() * 2
      const s = camera.toScreen(x, y, floor), w = camera.toWorld(s.x, s.y, floor)
      expect(w.x).toBeCloseTo(x, 6); expect(w.y).toBeCloseTo(y, 6)
    }
    expect(view.project(20, 0)).toEqual({ x: 30, y: 16 })
    expect(view.project(0, 0, 1, 5).y).toBe(-45)
  })
  test('picks a picture for a direction', () => {
    expect([0, 0.3, 0.5, Math.PI / 2, -Math.PI / 4, Math.PI * 2, -9 * Math.PI / 4].map((a) => facing(a))).toEqual([0, 0, 1, 2, 7, 0, 7])
    expect(facing(-0.1, 4)).toBe(0)
  })
  test('hears by the distance in the world, and from the side of the picture', () => {
    const camera = new Camera()
    camera.view = isometric()
    camera.x = 100; camera.y = 100
    expect(camera.hear(130, 140).far).toBeCloseTo(50)
    expect(camera.hear(200, 200).side).toBeCloseTo(0)
    expect(camera.hear(200, 0).side).toBeGreaterThan(100)
  })
})

/** What is drawn, from first to last: where its foot is in the picture, and its image. */
function picture(scene: Scene) {
  const q = new Quads()
  scene.paint(q, 1)
  const out: { x: number; y: number; bottom: number; top: number; sheet: Sheet | null; u: number; alpha: number; red: number }[] = []
  const words = new Uint32Array(q.floats.buffer)
  for (const b of q.batches) for (let i = b.start; i < b.start + b.count; i++) {
    const f = q.floats.subarray(i * STRIDE, (i + 1) * STRIDE)
    out.push({ x: f[0], y: f[1], top: f[1] - f[3], bottom: f[1] + f[3], sheet: b.sheet, u: f[8], alpha: words[i * STRIDE + 16] >>> 24, red: words[i * STRIDE + 16] & 255 })
  }
  return out
}

describe('land', () => {
  test('walls stop bodies from both sides, closed doors too, and rays go over low things', () => {
    const s = new Place()
    s.enter()
    s.land.wall(5, 5, 'south', 'wall').wall(6, 5, 'south', 'door').put(8, 5, 'crate').wall(10, 5, 'south', 'glass')
    s.tick()
    const at = s.hero
    at.x = 5.5 * 32; at.y = 5.5 * 32
    s.go(0, 1, 1)
    expect(at.y).toBeCloseTo(6 * 32 - 8, 0)
    at.y = 7 * 32
    s.go(0, -1, 1)
    expect(at.y).toBeCloseTo(6 * 32 + 8 + 8, 0)
    const through = (c: number, low = false) => s.physics.ray({ x: (c + 0.5) * 32, y: 5.1 * 32 }, { x: (c + 0.5) * 32, y: 7 * 32 }, { ignore: s.hero, low })
    expect([5, 6, 7, 8, 10].map((c) => through(c) !== null)).toEqual([true, true, false, false, false])
    expect([7, 8, 10].map((c) => through(c, true) !== null)).toEqual([false, true, true])
    expect(s.land.isOpen(6, 6, 'north')).toBe(false)
    s.land.setOpen(6, 6, 'north', true)
    expect(through(6)).toBe(null)
    expect(s.land.get(6, 5, 'south')).toBe('door')
    expect(() => s.land.put(1, 1, 'grass')).toThrow('no `object`')
    expect(() => s.land.ground(1, 1, 'lava')).toThrow('no kind "lava"')
    expect(() => s.land.ground(1, 1, 'grass', 5)).toThrow('floors')
  })
  test('draws from the back to the front, like a slow and exact comparison', () => {
    const next = random(8)
    let pairs = 0
    for (let round = 0; round < 12; round++) {
      const s = new Place()
      s.enter()
      s.land.follow = null
      for (let n = 0; n < 60; n++) {
        const c = Math.floor(next() * 12) + 2, r = Math.floor(next() * 12) + 2, what = next()
        if (what < 0.35) s.land.wall(c, r, 'north', 'wall')
        else if (what < 0.7) s.land.wall(c, r, 'west', 'wall')
        else s.land.put(c, r, 'crate')
      }
      s.tick()
      const people: { x: number; y: number }[] = []
      for (let n = 0; n < 40; n++) {
        const x = (2 + next() * 12) * 32, y = (2 + next() * 12) * 32
        // Not inside of anything.
        let free = true
        for (let a = 0; a < 6.28; a += 0.4) if (s.land.blocks(x + Math.cos(a) * 9, y + Math.sin(a) * 9)) free = false
        if (!free || people.some((p) => Math.hypot(p.x - x, p.y - y) < 18)) continue
        people.push({ x, y })
        s.physics.add(s.add(new Sprite(person, { x, y, anchorY: 1 })), { radius: 8 })
      }
      s.camera.x = s.camera.y = 8 * 32
      const drawn = picture(s)
      const order = (x: number, y: number) => { const p = s.view.project(x, y); return drawn.findIndex((d) => d.sheet === person && Math.abs(d.x - p.x) < 0.01 && Math.abs(d.bottom - p.y) < 0.01) }
      // Every wall and crate next to every person.
      for (const p of people) {
        const mine = order(p.x, p.y)
        expect(mine).toBeGreaterThanOrEqual(0)
        for (let r = 1; r < 16; r++) for (let c = 1; c < 16; c++) for (const side of ['north', 'west', 'object'] as const) {
          if (!s.land.get(c, r, side)) continue
          const u = side === 'north' ? 0 : side === 'west' ? 64 : 12 * 64
          const f = s.view.project((c + 1) * 32, (r + 1) * 32)
          const at = drawn.findIndex((d) => d.sheet === upright && d.u % 1024 === u && Math.abs(d.x - f.x) <= 0.5 && Math.abs(d.bottom - f.y) <= 0.5)
          const me = s.view.project(p.x, p.y)
          if (Math.abs(f.x - me.x) >= 32 + 12 || me.y <= f.y - 80 || me.y - 40 >= f.y) continue
          const box = { x0: c * 32, y0: r * 32, x1: side === 'west' ? c * 32 + 8 : (c + 1) * 32, y1: side === 'north' ? r * 32 + 8 : (r + 1) * 32 }
          // In front of it for sure, or behind it for sure. Corner to corner, there is nothing to hide.
          const front = p.x - 8 >= box.x1 - 0.5 || p.y - 8 >= box.y1 - 0.5, back = p.x + 8 <= box.x0 + 0.5 || p.y + 8 <= box.y0 + 0.5
          if (front === back) continue
          pairs++
          expect(front ? mine > at : mine < at).toBe(true)
        }
      }
    }
    expect(pairs).toBeGreaterThan(400)
    const wall = { x0: 0, x1: 32, y0: 10, y1: 18, depth: 30, under: false }
    expect(behind(wall, { x0: 0, x1: 4, y0: 20, y1: 24, depth: 24, under: false })).toBe(true)
  })
  test('a tall tree is in front of an upper floor that is behind it, and behind one in front', () => {
    const s = new Place()
    s.enter()
    s.land.follow = null
    s.land.ground(6, 6, 'floor', 1).put(8, 8, 'tree').put(4, 4, 'tree')
    s.camera.x = s.camera.y = 6 * 32
    s.tick()
    const drawn = picture(s), floor = drawn.findIndex((d) => d.sheet === ground && d.u === 64)
    const trees = drawn.flatMap((d, i) => (d.sheet === tree ? [{ ...d, i }] : []))
    const front = trees.filter((t) => t.bottom > 280 || t.top > 100).map((t) => t.i), back = trees.filter((t) => !front.includes(t.i))
    expect(Math.max(...front)).toBeGreaterThan(floor)
    expect(back.some((t) => t.i < floor)).toBe(true)
    // Cut on a whole pixel, with nothing missing or twice.
    expect(trees.reduce((n, t) => n + t.bottom - t.top, 0)).toBeCloseTo(320, 5)
  })
  test('a house opens when somebody walks in or behind it, and closes again', () => {
    const s = new Place()
    s.enter()
    s.room(8, 8, 4, 4)
    for (let r = 8; r < 12; r++) for (let c = 8; c < 12; c++) s.land.ground(c, r, 'floor', 1)
    const at = s.hero
    const count = () => { const d = picture(s); return { roof: d.filter((q) => q.sheet === ground && q.u === 64 && q.alpha > 200).length, cut: d.filter((q) => q.sheet === upright && (q.u === 128 || q.u === 192)).length } }
    const at2 = (c: number, r: number) => { at.x = c * 32; at.y = r * 32; s.camera.x = at.x; s.camera.y = at.y; simulate(s, 0.05); count(); simulate(s, 0.5); return count() }
    expect(at2(14, 14)).toEqual({ roof: 16, cut: 0 })
    expect(at2(10, 10)).toEqual({ roof: 0, cut: 8 })
    expect(at2(7, 7).roof).toBe(0)
    expect(at2(14, 14)).toEqual({ roof: 16, cut: 0 })
  })
})

describe('light and sight', () => {
  test('nothing goes through closed walls, on random maps', () => {
    const next = random(5)
    for (let round = 0; round < 25; round++) {
      const s = new Place()
      s.enter()
      const left = 6 + Math.floor(next() * 5), top = 6 + Math.floor(next() * 5), w = 2 + Math.floor(next() * 4), h = 2 + Math.floor(next() * 4)
      s.room(left, top, w, h)
      s.land.sky = '#000'
      const at = s.hero
      at.x = (left + 0.5 + next() * (w - 1)) * 32 + 6; at.y = (top + 0.5 + next() * (h - 1)) * 32 + 6
      s.add(new Light({ x: at.x, y: at.y, radius: 260 }))
      s.land.sight = { from: s.hero, looks: next() * 6, spread: Math.PI * 2 }
      simulate(s, 0.02); picture(s); simulate(s, 2); picture(s)
      for (let r = 1; r < 22; r++) for (let c = 1; c < 22; c++) {
        const inside = c >= left && c < left + w && r >= top && r < top + h
        const k = [...s.land.lighting.tile(c, r, 0)]
        if (!inside) expect(Math.max(...k)).toBe(0)
        const m = s.land.middle(c, r)
        expect(s.land.sees({ x: m.x + 4, y: m.y + 4 }) > 0).toBe(inside)
      }
    }
  })
  test('daylight comes in through windows and doors, and lamps add to it', () => {
    const s = new Place()
    s.enter()
    s.room(8, 8, 5, 5)
    for (let r = 8; r < 13; r++) for (let c = 8; c < 13; c++) s.land.ground(c, r, 'floor', 1)
    s.land.sky = '#808080'
    const bright = (c: number, r: number) => { s.tick(); picture(s); return s.land.lighting.tile(c, r, 0)[0] }
    const dark = bright(9, 12)
    expect(bright(5, 5)).toBeCloseTo(0.5, 1)
    expect(dark).toBeLessThan(0.2)
    s.land.wall(9, 12, 'south', 'glass')
    expect(bright(9, 12)).toBeGreaterThan(dark * 1.5)
    s.add(new Light({ x: 9.5 * 32, y: 10.5 * 32, radius: 100 }))
    expect(bright(9, 10)).toBeGreaterThan(0.8)
    expect(bright(14, 10)).toBeCloseTo(0.5, 1)
  })
  test('what is not seen is not drawn, and somebody behind the back is only noticed when near', () => {
    const s = new Place()
    s.enter()
    const deer = art(30, 30)
    const at = (x: number, y: number) => s.land.hideUnseen(s.add(new Sprite(deer, { x: 160 + x, y: 160 + y })))
    at(200, 0); at(-100, 0); at(-30, 0)
    s.land.sight = { from: s.hero, looks: 0, spread: 2 }
    s.camera.x = s.camera.y = 160
    simulate(s, 0.1); picture(s); simulate(s, 1)
    expect(picture(s).filter((d) => d.sheet === deer).length).toBe(2)
  })
})

test('a lamp in something hidden is dark, and what holds others is seen like anything else', () => {
  const s = new Place()
  s.enter()
  s.land.sky = '#000'
  const cart = s.add(new Group({ x: 10.5 * 32, y: 5.5 * 32 })), bright = () => { simulate(s, 0.5); picture(s); return s.land.lighting.tile(10, 5, 0)[0] }
  cart.add(new Light({ radius: 100 }))
  const wheel = art(12, 12), drawn = () => picture(s).filter((d) => d.sheet === wheel).length
  cart.add(new Sprite(wheel, { x: -8 })); cart.add(new Sprite(wheel, { x: 8 }))
  s.camera.x = s.camera.y = 6 * 32
  expect(bright()).toBeGreaterThan(0.5)
  cart.visible = false
  expect(bright()).toBe(0)
  cart.visible = true
  s.land.hideUnseen(cart)
  s.land.sight = { from: s.hero, looks: 0, spread: 2 }
  bright()
  expect(drawn()).toBe(2)
  s.land.sight.looks = Math.PI
  bright()
  expect(drawn()).toBe(0)
})

describe('floors', () => {
  const twoFloors = () => {
    const s = new Place()
    s.enter()
    s.room(4, 4, 8, 8); s.room(4, 4, 8, 8, 1)
    for (let r = 4; r < 12; r++) for (let c = 4; c < 12; c++) s.land.ground(c, r, 'floor').ground(c, r, 'floor', 1)
    s.land.stairs(6, 9, 'north', 'stairs')
    return s
  }
  test('stairs lead up and down, and nobody falls off a floor', () => {
    const s = twoFloors(), at = s.hero
    at.x = 6.5 * 32; at.y = 10.8 * 32
    s.tick()
    let last = 0, steepest = 0
    const watch = () => { const p = s.placeOf(s.hero), high = p.floor * 48 + p.up; steepest = Math.max(steepest, Math.abs(high - last)); last = high }
    const b = s.body
    for (let i = 0; i < 200; i++) { b.vx = 5; b.vy = -90; s.tick(); watch() }
    expect([at.floor, at.up]).toEqual([1, 0])
    expect(steepest).toBeLessThan(4)
    // Around the hole in the floor, and against the wall.
    s.go(1, 0, 3)
    expect(at.x).toBeCloseTo(12 * 32 - 8, 0)
    s.go(0, 1, 3); s.go(-1, 0, 3)
    expect(at.floor).toBe(1)
    at.x = 6.5 * 32; at.y = 7.5 * 32
    s.go(0, 1, 2)
    expect([at.floor, at.up]).toEqual([0, 0])
    expect(at.y).toBeGreaterThan(10 * 32)
    // From the side they are closed.
    at.x = 8.5 * 32; at.y = 8.6 * 32
    s.go(-1, 0, 2)
    expect(at.x).toBeCloseTo(7 * 32 + 8, 0)
    expect(at.floor).toBe(0)
  })
  test('those on different floors do not meet, for bodies, movers and rays', () => {
    const physics = new Physics({ gravity: { x: 0, y: 0 } })
    physics.tiles(new Tiles(new TileMap({ columns: 2, rows: 2, tileWidth: 20, tiles: [0, 0, 0, 0], kinds: { 0: 'solid' } }), { x: 40, floor: 1 }))
    const a = { x: 0, y: 10 }, b = new Group({ x: 3, y: 10, floor: 1 })
    physics.add(a, { radius: 5, vx: 100 }); physics.add(b, { radius: 5, vx: 100 })
    for (let i = 0; i < 60; i++) physics.step(1 / 60)
    expect(a.x).toBeCloseTo(100, 0)
    expect(b.x).toBeLessThan(36)
    expect(physics.ray({ x: 0, y: 11 }, { x: 80, y: 11 }, { ignore: b })).toBe(null)
    expect(physics.ray({ x: 0, y: 11 }, { x: 80, y: 11 }, { ignore: b, floor: 1 })?.x).toBeCloseTo(40)
    const walker = { x: 0, y: 10, floor: 1 }
    b.remove()
    const mover = new Mover(physics.add(walker, { width: 8, height: 8, mass: 0 }))
    for (let i = 0; i < 60; i++) { mover.vx = 100; mover.move(1 / 60) }
    expect(walker.x).toBeCloseTo(36, 1)
  })
  test('a way uses the stairs, and whoever follows it arrives', () => {
    const s = twoFloors(), at = s.hero
    at.x = 10.5 * 32; at.y = 10.5 * 32
    s.tick()
    const follow = (way: LandPoint[]) => {
      const b = s.body
      for (let i = 0; i < 1800 && way.length; i++) {
        const to = way[0], d = Math.hypot(to.x - at.x, to.y - at.y)
        if (d < 3) { way = way.slice(1); continue }
        b.vx = (to.x - at.x) / d * 90; b.vy = (to.y - at.y) / d * 90
        s.tick()
      }
      return way.length
    }
    const goal = { x: 9.5 * 32, y: 9.5 * 32 }
    const up = s.land.path(at, { ...goal, floor: 1 }, { size: 18 })!
    expect(up).not.toBe(null)
    expect(follow(up)).toBe(0)
    expect(at.floor).toBe(1)
    expect(Math.hypot(at.x - goal.x, at.y - goal.y)).toBeLessThan(4)
    expect(follow(s.land.path(at, { ...goal, floor: 0 }, { size: 18 })!)).toBe(0)
    expect(at.floor).toBe(0)
    // Out of a closed house there is none.
    expect(s.land.path(at, { x: 40, y: 40 }, { size: 18 })).toBe(null)
  })
  test('no way goes through a wall, on random maps', () => {
    const next = random(11)
    let found = 0
    for (let round = 0; round < 15; round++) {
      const s = new Place()
      s.enter()
      for (let n = 0; n < 160; n++) s.land.wall(Math.floor(next() * 23), Math.floor(next() * 23), next() < 0.5 ? 'north' : 'west', 'wall')
      s.tick()
      for (let n = 0; n < 6; n++) {
        const a = { x: (1 + next() * 22) * 32, y: (1 + next() * 22) * 32 }, b = { x: (1 + next() * 22) * 32, y: (1 + next() * 22) * 32 }
        if ([a, b].some((p) => [-6, 6].some((i) => [-6, 6].some((j) => s.land.blocks(p.x + i, p.y + j))))) continue
        // With a size, because without one a way may touch the corner of a wall.
        const way = s.land.path(a, b, { size: 10 })
        if (!way) continue
        found++
        let from = a
        for (const p of way) { expect(s.physics.ray(from, p, { ignore: s.hero, low: true, hits: 1 }) === null).toBe(true); from = p }
      }
    }
    expect(found).toBeGreaterThan(30)
  })
})

describe('pieces', () => {
  class Deer extends Group { constructor(x: number, y: number, public health = 3) { super({ x, y }) } }
  class Wide extends Place {
    made = 0
    land = new Land({
      kinds, sheet: ground, columns: 320, rows: 320, floors: 2, size: 16, near: 1,
      piece: (land, part: Bounds) => {
        this.made++
        for (let r = part.top; r < part.bottom; r++) for (let c = part.left; c < part.right; c++) land.ground(c, r, 'grass')
        // On the edge of four pieces, and built by each of them.
        for (let c = 30; c < 34; c++) land.wall(c, 30, 'north', 'wall').wall(c, 33, 'south', 'wall')
        land.put(33, 33, 'crate')
        if (part.left % 32 === 0) land.add('deer', { x: (part.left + 8) * 32, y: (part.top + 8) * 32 })
      },
      things: { deer: { make: (d: { x: number; y: number; health?: number }) => new Deer(d.x, d.y, d.health), keep: ({ x, y, health }: Deer) => ({ x, y, health }) } },
    })
    enter() { this.land.follow = this.hero; const at = this.hero; at.x = at.y = 24 * 32 }
    to(c: number, r: number) { const at = this.hero; at.x = c * 32; at.y = r * 32; this.tick() }
    get deer() { return this.things.children.filter((t) => t instanceof Deer) }
  }
  const all = (s: Wide) => { const out: unknown[] = []; for (let r = 0; r < 64; r++) for (let c = 0; c < 64; c++) out.push([s.land.get(c, r), s.land.get(c, r, 'north'), s.land.get(c, r, 'object')]); return JSON.stringify(out) }

  test('only what is near is awake, and it is the same when somebody comes back', () => {
    const s = new Wide()
    simulate(s, 0.01)
    const before = all(s)
    expect(s.land.get(31, 33, 'south')).toBe('wall')
    const old = s.deer
    expect(old.length).toBe(6)
    const one = old.find((d) => d.x === 8 * 32)!
    one.health = 1
    one.x += 5
    s.land.put(20, 20, 'crate')
    s.to(200, 200)
    expect(one.alive).toBe(false)
    expect(s.deer.every((d) => d.x > 100 * 32)).toBe(true)
    s.to(24, 24)
    expect(s.deer.length).toBe(6)
    expect(s.deer.filter((d) => d.health === 1).map((d) => d.x)).toEqual([8 * 32 + 5])
    expect(s.land.get(20, 20, 'object')).toBe('crate')
    s.land.put(20, 20, null)
    expect(all(s)).toBe(before)
  })
  test('a saved land is the same one, and only holds what is different', () => {
    const s = new Wide()
    simulate(s, 0.01)
    s.land.put(20, 20, 'crate').wall(3, 3, 'west', 'wall')
    s.deer[0].remove()
    s.land.add('deer', { x: 300, y: 300 })
    s.to(200, 200)
    const save = JSON.parse(JSON.stringify(s.land.save()))
    expect(JSON.stringify(save).length).toBeLessThan(2500)
    const t = new Wide()
    t.enter()
    t.land.load(save)
    t.tick()
    expect(all(t)).toBe(all(s))
    const places = (w: Wide) => w.deer.map((d) => d.x * 1000 + d.y).sort()
    s.to(24, 24); t.to(24, 24)
    expect(places(t)).toEqual(places(s))
    expect(places(t).length).toBe(6)
    // And over what is there already.
    s.land.load(save)
    s.tick()
    expect(places(s)).toEqual(places(t))
  })
  test('a step costs the same, however large the land is', () => {
    const cost = (columns: number) => {
      class Size extends Place {
        land = new Land({ kinds, sheet: ground, columns, rows: columns, piece: (land, p) => { for (let r = p.top; r < p.bottom; r++) for (let c = p.left; c < p.right; c++) { land.ground(c, r, 'grass'); if ((c * 7 + r * 3) % 11 === 0) land.put(c, r, 'tree') } } })
        enter() { this.land.follow = this.hero; const at = this.hero; at.x = at.y = columns * 16 }
      }
      const s = new Size()
      simulate(s, 0.5)
      const start = performance.now()
      s.go(1, 0.3, 4)
      return (performance.now() - start) / 480
    }
    cost(96)
    const small = cost(96), large = cost(3000)
    console.log(`  step in a small land ${small.toFixed(3)} ms, in a huge one ${large.toFixed(3)} ms`)
    expect(large).toBeLessThan(small * 2 + 0.3)
  })
})

test('a full screen is drawn in time', () => {
  const s = new Place()
  s.enter()
  s.land = new Land({ kinds, sheet: ground, columns: 80, rows: 80, floors: 2 })
  const next = random(2)
  for (let r = 0; r < 80; r++) for (let c = 0; c < 80; c++) { s.land.ground(c, r, 'grass'); if (next() < 0.2) s.land.put(c, r, 'tree'); else if (next() < 0.05) s.land.wall(c, r, 'north', 'wall') }
  for (let r = 38; r < 44; r++) for (let c = 38; c < 44; c++) s.land.ground(c, r, 'floor', 1)
  for (let i = 0; i < 300; i++) s.land.hideUnseen(s.add(new Sprite(person, { x: (25 + next() * 30) * 32, y: (25 + next() * 30) * 32, anchorY: 1 })))
  for (let i = 0; i < 12; i++) s.add(new Light({ x: (25 + next() * 30) * 32, y: (25 + next() * 30) * 32 }))
  const at = s.hero
  at.x = at.y = 40.5 * 32
  s.land.follow = s.hero
  s.land.sky = '#556'
  s.land.sight = { from: s.hero, looks: 0 }
  s.camera.x = s.camera.y = 40 * 32
  s.camera.width = 1600; s.camera.height = 1000
  s.step = () => {}
  s.add(new Particles())
  const q = new Quads()
  const times: number[] = []
  for (let i = 0; i < 90; i++) {
    at.x += 0.7; s.land.sight.looks += 0.01
    s.tick()
    q.clear()
    const start = performance.now()
    s.paint(q, 1)
    times.push(performance.now() - start)
  }
  times.splice(0, 40); times.sort((a, b) => a - b)
  console.log(`  a screen of ${q.count} quads: ${times[25].toFixed(2)} ms, ${q.batches.length} calls`)
  expect(q.count).toBeGreaterThan(2000)
  expect(times[25]).toBeLessThan(12)
})
