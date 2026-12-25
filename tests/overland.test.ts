import { afterEach, describe, expect, test } from 'bun:test'
import { Body, flush, Hinge, Transform } from 'glyde'
import { Cargo } from '../overland/src/cargo'
import { Drive } from '../overland/src/drive'
import { ROADS } from '../overland/src/roads'
import { buy, clock, money, open, results, truck, type Truck } from '../overland/src/store'

const NEW: Truck = { tires: 0, engine: 0, springs: 0, sides: 0 }
const BEST: Truck = { tires: 3, engine: 3, springs: 3, sides: 3 }
afterEach(() => { results.value = []; money.value = 0; truck.value = NEW })

/** Somebody with two keys who keeps to a speed. */
function drive(road: number, speed: number, has = NEW, limit = 150) {
  const d = new Drive(road, has)
  d.enter()
  const press = (key: string, on: boolean) => (on ? d.input.press(key) : d.input.release(key))
  for (let i = 0; i < limit * 120 && !['done', 'failed'].includes(d.state.peek()); i++) {
    press('ArrowRight', d.lorry.speed < speed)
    press('ArrowLeft', d.lorry.speed > speed + 50)
    d.tick()
  }
  flush()
  return d
}

describe('every road can be driven to its end with a new truck', () => {
  ROADS.forEach((road, i) => test(road.name, () => {
    const told: string[] = [], stars: number[] = []
    for (const speed of [140, 220, 999]) {
      const d = drive(i, speed)
      expect([road.name, speed, d.state.peek()]).toEqual([road.name, speed, 'done'])
      stars.push(d.result.peek()!.stars)
      told.push(`${speed}: ${d.aboard.peek()} of ${road.count} in ${clock(d.time)}`)
    }
    console.log(`  ${road.name}: ${told.join(', ')}`)
    // Someone who is careful enough gets on to the next road, and nobody gets there without trying.
    expect(Math.max(...stars)).toBeGreaterThanOrEqual(2)
  }, 60_000))
})
test('the same keys give the same drive', () => {
  const [a, b] = [drive(0, 230), drive(0, 230)]
  expect([a.steps, a.lorry.x, a.aboard.peek()]).toEqual([b.steps, b.lorry.x, b.aboard.peek()])
}, 30_000)
test('a better truck is faster and keeps more', () => {
  const all = (has: Truck) => ROADS.slice(0, 4).flatMap((_, i) => [250, 999].map((speed) => drive(i, speed, has))).reduce((s, d) => ({ time: s.time + d.time, cargo: s.cargo + d.aboard.peek() }), { time: 0, cargo: 0 })
  const plain = all(NEW), better = all(BEST)
  console.log(`  new: ${plain.cargo} pieces in ${clock(plain.time)}. Best: ${better.cargo} in ${clock(better.time)}`)
  expect(better.time).toBeLessThan(plain.time)
  expect(better.cargo).toBeGreaterThan(plain.cargo)
}, 60_000)

test('the truck stands still at the start, with everything on it', () => {
  for (let i = 0; i < ROADS.length; i++) {
    const d = new Drive(i, NEW)
    for (let k = 0; k < 600; k++) d.tick()
    expect([i, d.state.peek(), d.aboard.peek(), Math.abs(d.lorry.x) < 3, Math.abs(d.lorry.speed) < 1]).toEqual([i, 'ready', ROADS[i].count, true, true])
  }
}, 30_000)
test('it stops, and drives back', () => {
  const d = new Drive(0, NEW)
  for (let i = 0; i < 360; i++) { d.touch.value = 1; d.tick() }
  const fast = d.lorry.speed, x = d.lorry.x
  for (let i = 0; i < 480; i++) { d.touch.value = -1; d.tick() }
  expect(fast).toBeGreaterThan(80)
  expect(d.lorry.speed).toBeLessThan(-30)
  expect(d.lorry.x).toBeLessThan(x + 100)
})
test('water, tipping over and losing everything end it', () => {
  const wet = new Drive(1, NEW)
  for (let i = 0; i < 60; i++) wet.tick()
  const water = wet.way.things.find((t) => t.type === 'water')!
  for (const e of [wet.lorry.body, ...wet.lorry.wheels, ...wet.lorry.parts]) { const at = e.get(Transform); at.x += water.x + 130; at.y += water.y + 60 }
  wet.tick()
  expect([wet.state.peek(), wet.why.peek()]).toEqual(['failed', 'The truck went for a swim.'])

  const over = new Drive(0, NEW)
  for (const c of over.cargo) c.get(Body).mass = 0
  for (const e of [over.lorry.body, ...over.lorry.wheels, ...over.lorry.parts]) { const at = e.get(Transform); Object.assign(at, { x: -at.x, y: -90 - at.y, rotation: Math.PI }) }
  for (let i = 0; i < 480 && over.state.peek() !== 'failed'; i++) over.tick()
  expect(over.why.peek()).toBe('The truck tipped over.')

  const empty = new Drive(0, NEW)
  for (const c of empty.cargo) Object.assign(c.get(Transform), { x: -500 + c.index % 7 * 30, y: -40 })
  for (let i = 0; i < 240; i++) empty.tick()
  expect(empty.why.peek()).toBe('Nothing is left to deliver.')
})
test('eggs crack from a hard fall, crates do not', () => {
  const after = (road: number) => {
    const d = new Drive(road, NEW)
    d.touch.value = 1
    for (let i = 0; i < 60; i++) d.tick()
    const c = d.cargo[0]
    Object.assign(c.get(Transform), { x: -500, y: -200 }); Object.assign(c.get(Body), { vx: 0, vy: 300 })
    for (let i = 0; i < 90; i++) d.tick()
    return c.get(Cargo).broken
  }
  expect([after(3), after(0)]).toEqual([true, false])
})
test('the old bridge comes down behind the piano, not before', () => {
  const d = new Drive(4, NEW), bridge = d.way.things.find((t) => t.type === 'bridge')!
  const before = d.world.query([Hinge]).count
  let there = 0
  for (let i = 0; i < 60 * 120 && d.lorry.x < bridge.x + 900; i++) {
    d.touch.value = d.lorry.speed < 220 ? 1 : 0
    d.tick()
    if (d.lorry.x < bridge.x + 330) there = d.world.query([Hinge]).count
  }
  expect(there).toBe(before)
  expect(d.world.query([Hinge]).count).toBeLessThan(before - 4)
  expect(d.aboard.peek()).toBe(1)
}, 20_000)
test('and under it, for those who stop there', () => {
  const d = new Drive(4, NEW), bridge = d.way.things.find((t) => t.type === 'bridge')!
  for (let i = 0; i < 60 * 120 && d.state.peek() !== 'failed'; i++) {
    d.touch.value = d.lorry.x > bridge.x + 40 ? (d.lorry.speed > 5 ? -1 : 0) : d.lorry.speed < 220 ? 1 : 0
    d.tick()
  }
  expect(d.why.peek()).toBe('The truck went for a swim.')
}, 20_000)
test('a road opens with a star on the one before, and money buys parts', () => {
  expect([open(0), open(1)]).toEqual([true, false])
  const d = drive(0, 260), { stars, pay } = d.result.peek()!
  expect(stars).toBeGreaterThan(0)
  expect([open(1), open(2), money.peek()]).toEqual([true, false, pay])
  money.value = 70
  expect(buy('springs')).toBe(true)
  expect([truck.peek().springs, money.peek()]).toEqual([1, 10])
  expect(buy('engine')).toBe(false)
}, 20_000)
