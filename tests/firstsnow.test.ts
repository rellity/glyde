import { describe, expect, test } from 'bun:test'
import { nature, type Animal, type Beast } from '../firstsnow/src/animals'
import { Forest, WIDE } from '../firstsnow/src/forest'
import { Hunt } from '../firstsnow/src/hunt'
import { DAYS, FULL, game as store, type Weapon } from '../firstsnow/src/store'
import { ago } from '../firstsnow/src/tracking'
import { GATE, SMOKEHOUSE, TILE } from '../firstsnow/src/valley'

const RATE = 120
/** The dice always fall the same, so a test that passes keeps passing. */
function open(seed = 1): Hunt {
  const hunt = new Hunt()
  let n = seed
  hunt.chance = () => { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 0x100000000 }
  hunt.enter()
  hunt.tick()
  return hunt
}
const fresh = (seed?: number) => { store.value = { now: null }; return open(seed) }
const wait = (h: Hunt, seconds: number) => { for (let i = 0; i < seconds * RATE; i++) h.tick() }
const put = (h: Hunt, x: number, y: number) => { Object.assign(h.hero, { x, y }); h.camera.follow(h.hero, { smooth: 0.18 }); h.tick() }
const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
/** Somewhere open, without anybody else. */
function meadow(h: Hunt, kind: Animal, away = 120): Beast {
  put(h, 80 * TILE, 94 * TILE)
  for (const b of h.beasts) b.remove()
  h.land.add('animal', { x: 80 * TILE - away, y: 94 * TILE, kind })
  const b = h.beasts[0]
  b.looks = Math.PI
  return b
}
function shoot(h: Hunt, at: { x: number; y: number }, weapon: Weapon) {
  h.weapon.value = weapon
  h.hero.loading = 0
  h.hero.looks = Math.atan2(at.y - h.hero.y, at.x - h.hero.x)
  h.pointer = h.camera.toScreen(at.x, at.y)
  h.input.press('draw')
  for (let i = 0; i < RATE; i++) { h.pointer = h.camera.toScreen(at.x, at.y); h.tick() }
  h.input.release('draw')
  h.tick()
}

describe('weapons', () => {
  test('a rifle brings down a calm deer, and everybody else runs', () => {
    const h = fresh(), deer = meadow(h, 'deer', 200)
    h.land.add('animal', { x: 88 * TILE, y: 92 * TILE, kind: 'fox' })
    const fox = h.beasts.find((b) => b.kind === 'fox')!
    const at = { x: deer.x, y: deer.y }
    shoot(h, at, 'rifle')
    expect(deer.mood).toBe('fall')
    expect(h.cartridges.peek()).toBe(5)
    expect(fox.mood).toBe('flee')
    expect(h.hero.loading).toBeGreaterThan(1)
  })
  test('the shotgun has two barrels, and does not reach far', () => {
    const h = fresh()
    h.finds.value = ['shotgun']; h.shells.value = 6
    const away = meadow(h, 'rabbit', 330)
    shoot(h, { x: away.x, y: away.y }, 'shotgun')
    expect(away.health).toBe(1)
    expect(h.hero.loading).toBeLessThan(0.5)
    const near = meadow(h, 'rabbit', 110)
    shoot(h, { x: near.x, y: near.y }, 'shotgun')
    expect(near.mood).toBe('fall')
    expect(h.hero.loading).toBeGreaterThan(1)
    expect(h.shells.peek()).toBe(4)
  })
  test('without cartridges nothing happens', () => {
    const h = fresh(), deer = meadow(h, 'deer')
    h.cartridges.value = 0
    shoot(h, { x: deer.x, y: deer.y }, 'rifle')
    expect(deer.health).toBe(nature.deer.health)
    expect(h.message.peek()).toContain('No cartridges')
  })
  test('nobody has the shotgun before they find it', () => {
    const h = fresh()
    h.swap(); expect(h.weapon.peek()).toBe('rifle')
    h.swap(); expect(h.weapon.peek()).toBe('bow')
    h.swap('shotgun'); expect(h.weapon.peek()).toBe('bow')
  })
})

describe('butchering', () => {
  /** A deer that lies there, with the hunter next to it. */
  const lying = () => {
    const h = fresh()
    meadow(h, 'rabbit', 400)
    h.land.add('carcass', { x: h.hero.x + 20, y: h.hero.y, meat: 7, kind: 'deer', way: 0, done: 0 })
    wait(h, 0.2)
    return h
  }
  test('takes time, and gives meat', () => {
    const h = lying()
    expect(h.use.peek()?.label).toBe('Butcher the deer')
    h.use.peek()!.run()
    wait(h, 1)
    expect(h.hero.kneels).toBe(true)
    expect(h.work.peek()).toBeGreaterThan(0.2)
    expect(h.meat.peek()).toBe(0)
    wait(h, 2)
    expect(h.hero.kneels).toBe(false)
    expect(h.meat.peek()).toBe(7)
  })
  test('can be stopped, and goes on from there', () => {
    const h = lying()
    h.use.peek()!.run()
    wait(h, 1.5)
    h.input.press('StickDown'); wait(h, 0.05); h.input.release('StickDown')
    expect(h.hero.kneels).toBe(false)
    wait(h, 0.2)
    h.use.peek()!.run()
    wait(h, 1.2)
    expect(h.meat.peek()).toBe(7)
  })
})

describe('tracks', () => {
  test('lead to the animal, from old to new', () => {
    const h = fresh(), stag = meadow(h, 'stag', 200)
    const own = h.tracks.marks.filter((m) => m.by === stag.id).sort((a, b) => b.born - a.born)
    expect(own.length).toBeGreaterThan(8)
    expect(far(own[0], stag)).toBeLessThan(60)
    for (let i = 1; i < own.length; i++) expect(far(own[i], own[i - 1])).toBeLessThan(45)
    // Each points at the next.
    for (let i = 1; i < own.length; i++) expect(Math.cos(own[i].way - Math.atan2(own[i - 1].y - own[i].y, own[i - 1].x - own[i].x))).toBeGreaterThan(0.9)
    const old = own[own.length - 1]
    put(h, old.x, old.y)
    h.tracks.read(old)
    expect(h.message.peek()).toContain('stag')
    expect(h.tracks.following.peek()?.id).toBe(stag.id)
    expect(h.tracks.following.peek()?.text).toBe(ago(h.clock - own.filter((m) => far(m, old) < 90).reduce((a, b) => (a.born > b.born ? a : b)).born))
  })
  test('get old', () => {
    expect([0, 11, 40, 180].map(ago)).toEqual(['fresh', 'an hour old', '4 hours old', 'from yesterday'])
  })
})

describe('animals', () => {
  test('a bear warns, and then it comes', () => {
    const h = fresh(), bear = meadow(h, 'bear', 130)
    bear.fear = 1; bear.startle()
    expect(bear.mood).toBe('warn')
    wait(h, 1.7)
    expect(bear.mood).toBe('charge')
    wait(h, 2)
    expect(h.hearts.peek()).toBe(1)
  })
  test('who goes back in time is left alone', () => {
    const h = fresh(), bear = meadow(h, 'bear', 130)
    bear.fear = 1; bear.startle()
    put(h, bear.x + 260, bear.y)
    wait(h, 1.7)
    expect(bear.mood).not.toBe('charge')
    expect(h.hearts.peek()).toBe(3)
  })
  test('wolves hunt at night, but not somebody with a lantern', () => {
    for (const lantern of [false, true]) {
      const h = fresh(), wolf = meadow(h, 'wolf', 150)
      h.time = 0.95
      h.hero.lantern = lantern
      wolf.fear = 1; wolf.startle()
      expect(wolf.mood).toBe(lantern ? 'flee' : 'charge')
    }
  })
  test('ducks fly up, and come back to their water', () => {
    const h = fresh()
    put(h, 88 * TILE, 98 * TILE)
    const duck = h.beasts.find((b) => b.kind === 'duck' && Math.abs(b.x / TILE - 88) < 6)!, home = { x: duck.x, y: duck.y }
    duck.flee()
    wait(h, 1.5)
    expect(duck.up).toBeGreaterThan(30)
    // Not while somebody stands there.
    put(h, 88 * TILE, 84 * TILE)
    wait(h, 12)
    expect(far(duck, home)).toBeLessThan(140)
    expect(duck.up).toBeLessThan(8)
  })
  test('a raccoon eats what nobody watches', () => {
    const h = fresh(), raccoon = meadow(h, 'raccoon', 260)
    h.land.add('carcass', { x: raccoon.x + 60, y: raccoon.y, meat: 5, kind: 'deer', way: 0, done: 0 })
    put(h, raccoon.x + 520, raccoon.y + 60)
    wait(h, 25)
    expect(h.lying[0]?.meat ?? 0).toBeLessThan(5)
  })
})

describe('the deep forest', () => {
  test('is another one for each seed, and all of it can be reached', () => {
    const looks = new Set<string>(), solid = new Set(['pine', 'birch', 'rock', 'bush', 'berries', 'stump', 'fallen', 'chest', 'crate', 'woodpile'])
    for (let seed = 1; seed <= 30; seed++) {
      const forest = new Forest(seed), seen = new Uint8Array(WIDE * WIDE), open = [100 * WIDE + 56]
      const free = (i: number) => { const { ground, object } = forest.tileAt(i % WIDE, Math.floor(i / WIDE)); return ground !== 'water' && !(object && solid.has(object)) }
      seen[open[0]] = 1
      for (let i = open.pop(); i !== undefined; i = open.pop()) for (const j of [i - 1, i + 1, i - WIDE, i + WIDE]) if (j >= 0 && j < WIDE * WIDE && !seen[j] && free(j)) { seen[j] = 1; open.push(j) }
      expect(forest.clearings.length).toBeGreaterThan(6)
      for (const c of forest.clearings) {
        let near = false
        for (let y = -7; y <= 7; y++) for (let x = -7; x <= 7; x++) if (Math.hypot(x, y) <= 7 && seen[(c.row + y) * WIDE + c.column + x]) near = true
        expect([seed, c.role, near]).toEqual([seed, c.role, true])
      }
      looks.add(forest.clearings.map((c) => `${c.column},${c.row}`).join(' '))
    }
    expect(looks.size).toBe(30)
  })
  test('a game that was saved before floors had their name goes on', () => {
    const h = fresh()
    // As the first version wrote it: upstairs, with an arrow on the floor there and one outside.
    h.land.setOpen(96, 85, 'south', true)
    const land = h.land.save(), piece = Object.entries(land.pieces).find(([, p]) => p.things)![1]
    piece.things!.push(['arrow', { x: 3090, y: 2610, level: 1, frame: 3 }], ['arrow', { x: 3090, y: 2900, level: 0, frame: 0 }])
    store.value = JSON.parse(JSON.stringify({ now: { day: 2, time: 0.4, x: 3050, y: 2600, level: 1, arrows: 3, cartridges: 2, shells: 0, weapon: 'bow', meat: 4, hung: 20, finds: [], searched: [], land, forest: null, trips: 0 } }))
    const next = open()
    expect([next.hero.floor, next.hero.x, next.hero.y]).toEqual([1, 3050, 2600])
    expect(next.land.isOpen(96, 85, 'south')).toBe(true)
    expect(next.lying.map((o) => [o.what, o.x, o.y, o.floor, o.way])).toEqual([['arrow', 3090, 2610, 1, 3], ['arrow', 3090, 2900, 0, 0]])
    // And it is written in the same way.
    next.save()
    const now = store.peek().now!
    expect(now.level).toBe(1)
    expect(JSON.stringify(now.land)).toContain('{"x":3090,"y":2610,"level":1,"frame":3}')
  })
  test('there and back, and the valley is as it was', () => {
    const h = fresh()
    put(h, GATE.column * TILE + 16, (GATE.row + 1) * TILE)
    h.land.add('arrow', { x: GATE.column * TILE, y: (GATE.row + 2) * TILE, level: 0, frame: 2 })
    wait(h, 0.2)
    expect(h.use.peek()?.label).toBe('Go into the deep forest')
    h.meat.value = 5
    h.travel()
    const wood = open()
    expect(wood.forest).not.toBeNull()
    expect(wood.meat.peek()).toBe(5)
    expect(wood.beasts.length).toBeGreaterThan(5)
    wood.save()
    // Going on is in the same forest.
    expect(open().forest?.seed).toBe(wood.forest!.seed)
    wood.travel()
    const back = open()
    expect(back.forest).toBeNull()
    expect(far(back.hero, { x: (GATE.column + 0.5) * TILE, y: (GATE.row + 2.4) * TILE })).toBeLessThan(2)
    expect(back.arrows.peek()).toBe(9)
    back.travel()
    expect(open().forest!.seed).not.toBe(wood.forest!.seed)
  })
})

/** Plays with the keys, and knows where the animals are. It sleeps under trees, which costs it an hour each day. */
function bot(seed: number): { hunt: Hunt; log: string[] } {
  const h = fresh(seed), log: string[] = [], { hero, input } = h
  let way: { x: number; y: number }[] = [], planned = -999
  const release = () => { for (const k of ['StickLeft', 'StickRight', 'StickUp', 'StickDown', 'run', 'draw']) input.release(k) }
  const walk = (to: { x: number; y: number }, run: boolean) => {
    if (h.steps - planned > RATE) {
      planned = h.steps
      const d = far(to, hero), k = Math.min(1, 900 / d)
      let goal = { x: hero.x + (to.x - hero.x) * k, y: hero.y + (to.y - hero.y) * k }
      for (let i = 0; i < 60 && h.land.blocks(goal.x, goal.y); i++) goal = { x: goal.x + Math.cos(i * 2.4) * i * 3, y: goal.y + Math.sin(i * 2.4) * i * 3 }
      way = h.land.path(hero, goal, { size: 20 }) ?? []
      if (!way.length) way = [goal]
    }
    while (way.length > 1 && far(way[0], hero) < 14) way.shift()
    const a = Math.atan2(way[0].y - hero.y, way[0].x - hero.x), dx = Math.cos(a), dy = Math.sin(a)
    const sx = (dx - dy) / Math.SQRT2, sy = (dx + dy) / Math.SQRT2
    for (const [k, v] of [['StickLeft', -sx], ['StickRight', sx], ['StickUp', -sy], ['StickDown', sy]] as const) input.press(k, Math.max(0, v))
    if (run) input.press('run'); else input.release('run')
  }
  let day = 1, aim = -1
  const smoke = { x: (SMOKEHOUSE.column - 0.6) * TILE, y: (SMOKEHOUSE.row + 1) * TILE }
  for (let i = 0; i < DAYS * 220 * RATE && !h.ended.peek(); i++) {
    if (h.day.peek() !== day) { day = h.day.peek(); log.push(`day ${day}: ${h.hung.peek()}`) }
    h.tick()
    if (h.over || hero.kneels || hero.stun > 0) { release(); aim = -1; continue }
    const use = h.use.peek()?.label ?? ''
    if (/Butcher|Take|Hang/.test(use) && (h.meat.peek() < 12 || use.startsWith('Hang'))) { release(); h.use.peek()!.run(); continue }
    if (h.meat.peek() >= 7) { walk(smoke, true); continue }
    const lies = h.food(hero, false)
    if (lies) { walk(lies, true); continue }
    const gun = h.cartridges.peek() > 0
    h.weapon.value = gun ? 'rifle' : 'bow'
    const worth = (b: Beast) => far(b, hero) / 100 - b.nature.meat * 0.7 + (b.kind === 'bear' || b.kind === 'wolf' || b.kind === 'duck' ? 99 : 0)
    const b = h.beasts.filter((b) => b.mood !== 'fall').sort((p, q) => worth(p) - worth(q))[0]
    if (!b) { walk({ x: 96 * TILE, y: 80 * TILE }, true); continue }
    const d = far(b, hero)
    let clear = true
    for (let t = 12; t < d; t += 8) if (h.land.blocks(hero.x + (b.x - hero.x) * t / d, hero.y + (b.y - hero.y) * t / d) === 1) clear = false
    if (d < (gun ? 330 : 190) && clear || aim >= 0 && d < 420) {
      release()
      if (hero.loading > 0) continue
      const v = b.body, t = gun ? 0 : d / 560
      h.pointer = h.camera.toScreen(b.x + v.vx * t, b.y + v.vy * t, 0)
      if (++aim < RATE) input.press('draw'); else aim = -1
    } else { aim = -1; release(); h.pointer = null; walk(b, d > 500) }
  }
  log.push(`${h.ended.peek()} on day ${h.day.peek()} with ${h.hung.peek()}, ${h.cartridges.peek()} cartridges and ${h.arrows.peek()} arrows left, ${h.hearts.peek()} hearts`)
  return { hunt: h, log }
}
test.each([3, 7])('a bot fills the smokehouse before the snow, %p', (seed) => {
  const { hunt, log } = bot(seed)
  console.log(log.join('\n'))
  expect(hunt.ended.peek()).toBe('won')
  expect(hunt.hung.peek()).toBe(FULL)
  expect(store.peek().now).toBeNull()
}, 60000)
