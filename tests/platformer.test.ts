import { describe, expect, test } from 'bun:test'
import { flush } from 'glyde'
import { Quarry } from '../platformer/src/quarry'
import { best, choose, keys, nameOf, usual } from '../platformer/src/store'

const TILE = 16
const press = (q: Quarry, key: string, on: boolean) => (on ? q.input.press(key) : q.input.release(key))
/** Plays from a column until another is reached, running and jumping when `decide` says so. */
function play(from: number, row: number, to: number, decide: (q: Quarry, column: number) => { run?: boolean; jump?: boolean }, limit = 25) {
  const q = new Quarry()
  q.enter()
  q.hero.put(from * TILE + 8, row * TILE)
  let jumping = false
  for (let i = 0; i < limit * 120; i++) {
    const { run = true, jump = false } = q.hero.fallen ? {} : decide(q, q.hero.x / TILE)
    press(q, 'ArrowRight', run)
    if (jump !== jumping) press(q, 'Space', (jumping = jump))
    q.tick()
    if (q.hero.mover.floor && q.hero.x / TILE >= to || q.won.peek()) return { q, seconds: i / 120 }
  }
  throw new Error(`Got only to column ${(q.hero.x / TILE).toFixed(1)}, with ${q.falls.peek()} falls`)
}
/** Jumps before gaps, steps and slimes, and holds it on the way up. */
const eager = (q: Quarry) => {
  const { hero, level: { layers: { ground } } } = q, { mover } = hero
  if (!mover.floor) return { jump: mover.vy < 0 }
  const column = Math.floor(hero.x / TILE), row = Math.floor(hero.y / TILE)
  const open = (c: number) => { for (let r = row; r < 18; r++) if (ground.kind(c, r) !== 'open') return false; return true }
  const slime = [...q.slimes].some(({ x, y }) => Math.abs(y - hero.y) < 20 && x > hero.x && x - hero.x < 34)
  return { jump: slime || mover.wall === 1 || (open(column + 1) && hero.x % TILE > 6) }
}

describe('the level can be finished, part by part', () => {
  const told = (name: string, { q, seconds }: { q: Quarry; seconds: number }) => { console.log(`  ${name}: ${seconds.toFixed(1)} s, ${q.falls.peek()} falls`) }
  test('steps and gaps', () => told('steps', play(3, 13, 55, eager, 60)))
  test('the lift over the pit', () => told('lift', play(54, 13, 67.5, (q, x) => {
    const place = q.lifts.find((l) => l.y > 200 && l.x < 70 * TILE)!.x / TILE
    if (x < 56.2) return { run: x < 55.8 || place < 59.6, jump: x > 55.9 && place < 59.6 }
    if (x < 62) return { run: x < place - 0.3, jump: q.hero.mover.vy < 0 }
    return { run: x < place - 0.3 || place > 64.2, jump: place > 64.2 && x > place - 0.4 }
  })))
  test('the crate as a step', () => told('crate', play(68, 12, 76, (q) => ({ jump: q.hero.mover.floor ? q.hero.mover.wall === 1 && q.hero.x / TILE > 73.6 : q.hero.mover.vy < 0 }))))
  test('over the spikes', () => told('spikes', play(80, 8, 97, (q, x) => ({
    run: q.hero.mover.floor || !(x > 87.6 && x < 88.4) && !(x > 91.6 && x < 92.4),
    jump: q.hero.mover.floor ? (x > 84.4 && x < 85.5) || (x > 88.5 && x < 90) || x > 92.5 : q.hero.mover.vy < 0,
  }))))
  test('up with the spring', () => told('spring', play(105, 10, 115, (q, x) => ({ run: x < 111.4 || q.hero.y < 4.4 * TILE }))))
  test('down to the last fire', () => told('end', play(124, 3, 148, eager)))
})

test('falling costs time, not the game, and a lit flame is where it goes on', () => {
  const q = new Quarry()
  q.enter()
  q.hero.put(40 * TILE + 8, 13 * TILE)
  for (let i = 0; i < 30; i++) q.tick()
  q.hero.put(19 * TILE, 20 * TILE)
  for (let i = 0; i < 130; i++) q.tick()
  expect(q.falls.peek()).toBe(1)
  expect(q.hero.fallen).toBe(false)
  expect(Math.floor(q.hero.x / TILE)).toBe(40)
})

test('a crate that falls out of the level comes back', () => {
  const q = new Quarry()
  q.enter()
  const crate = q.crates[0], { x } = crate
  Object.assign(crate, { x: 60 * TILE, y: 400 })
  for (let i = 0; i < 240; i++) q.tick()
  expect(crate.x).toBeCloseTo(x, 1)
})

test('keys can be changed, and one key does one thing', () => {
  choose('jump', 'ArrowLeft')
  expect(keys.value.jump[0]).toBe('ArrowLeft')
  expect(keys.value.jump).toContain('PadA')
  expect(keys.value.left).not.toContain('ArrowLeft')
  choose('jump', 'PadX')
  expect(keys.value.jump).toEqual(['PadX', 'ArrowLeft'])
  const q = new Quarry()
  q.enter()
  for (let i = 0; i < 60; i++) q.tick()
  q.input.press('ArrowLeft')
  q.tick()
  expect(q.hero.mover.vy).toBeLessThan(-200)
  keys.value = usual
  expect(['KeyW', 'ArrowLeft', 'PadStart', 'StickLeft', 'Space', 'ShiftLeft'].map(nameOf)).toEqual(['W', 'Left arrow', 'Gamepad Start', 'Stick left', 'Space', 'Shift Left'])
})

test('reaching the last fire ends it and keeps the best time', () => {
  best.value = { time: 0, sparks: 0 }
  const q = new Quarry()
  q.enter()
  q.hero.put(143 * TILE, 13 * TILE)
  q.input.press('KeyD')
  for (let i = 0; i < 120; i++) q.tick()
  flush()
  expect(q.won.peek()).toBe(true)
  expect(best.peek().time).toBeGreaterThan(0)
})
