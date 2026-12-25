import { describe, expect, test } from 'bun:test'
import { ARENAS, HEIGHT, WIDTH } from '../spill/src/arenas'
import { Bot, type Level } from '../spill/src/bot'
import { Court, FREE, WALL } from '../spill/src/court'

const SECONDS = 40
function round(arena: number, levels: Level[], seed: number, each?: (court: Court) => void) {
  const court = new Court(ARENAS[arena], levels.map((_, i) => i), seed), bots = court.rollers.map((r, i) => new Bot(court, r, levels[i]))
  for (let t = 0; t < SECONDS * 120; t++) { for (const b of bots) b.step(1 / 120); court.step(1 / 120); each?.(court) }
  return court
}

describe.each(ARENAS.map((a, i) => [a.name, i] as const))('%s', (_, arena) => {
  test('four bots fill it, and nobody gets stuck or falls out', () => {
    const last = [0, 0, 0, 0], since = [0, 0, 0, 0], shares: number[][] = []
    let longest = 0
    for (const seed of [1, 2, 3]) {
      since.fill(0)
      const court = round(arena, ['hard', 'hard', 'hard', 'hard'], seed, (c) => {
        for (const r of c.rollers) {
          if (Math.abs(r.x) > WIDTH / 2 || Math.abs(r.y) > HEIGHT / 2 || Number.isNaN(r.x)) throw new Error('out of the floor')
          if (c.at(r.x, r.y) === WALL && !r.pipe) throw new Error('inside a wall')
          if (Math.abs(r.rolled - last[r.id]) > 20) { last[r.id] = r.rolled; since[r.id] = c.time }
          longest = Math.max(longest, c.time - since[r.id])
        }
      })
      shares.push(court.rollers.map((r) => court.share(r.id)))
    }
    console.log(`  ${ARENAS[arena].name}: ${shares.map((s) => s.map((v) => (v * 100).toFixed()).join(' ')).join(' | ')} percent, longest rest ${longest.toFixed(1)} s`)
    for (const s of shares) { expect(s.reduce((a, b) => a + b)).toBeGreaterThan(0.5); expect(Math.min(...s)).toBeGreaterThan(0.06) }
    expect(longest).toBeLessThan(2.5)
  })
  test('good bots win against lazy ones', () => {
    let won = 0
    for (let seed = 1; seed <= 8; seed++) if (round(arena, seed % 2 ? ['hard', 'easy'] : ['easy', 'hard'], seed).order[0].id === (seed % 2 ? 0 : 1)) won++
    expect(won).toBeGreaterThanOrEqual(6)
  })
})

describe('the rules', () => {
  const alone = (arena = 1) => new Court({ ...ARENAS[arena], walls: [], pipes: [] }, [0, 1])
  test('the numbers are what is on the floor', () => {
    const c = round(0, ['hard', 'easy', 'hard', 'easy'], 5), counted = [0, 0, 0, 0]
    for (const v of c.floor) if (v < 4) counted[v]++
    expect(counted).toEqual(c.counts)
    expect(c.floor.filter((v) => v !== WALL).length).toBe(c.cells)
  })
  test('own paint is fast, that of others slow', () => {
    const speed = (paint: number | null) => {
      const c = alone(), [a, b] = c.rollers
      b.x = 0; b.y = 170; a.x = -200; a.y = 0
      if (paint !== null) for (let x = -300; x < 300; x += 10) c.paint(x, 0, 30, paint)
      a.wish.x = 1
      for (let i = 0; i < 120; i++) c.step(1 / 120)
      return Math.round(a.vx)
    }
    expect([speed(null), speed(0), speed(1)]).toEqual([150, 196, 104])
  })
  test('a dash knocks the other away, makes it dizzy, and leaves paint', () => {
    const c = alone(), [a, b] = c.rollers
    a.x = -40; a.y = b.y = 0; b.x = 0; a.angle = 0
    a.wish = { x: 1, y: 0, dash: true }
    for (let i = 0; i < 24; i++) c.step(1 / 120)
    expect([b.dizzy > 0, b.vx > 100, c.counts[0] > 200, a.rest > 1]).toEqual([true, true, true, true])
    a.wish.dash = true; c.step(1 / 120)
    expect(a.dash).toBe(0)
  })
  test('pipes and the sweeper', () => {
    const c = new Court(ARENAS[1], [0]), [a] = c.rollers
    a.x = 0; a.y = -40; a.wish.y = -0.6
    for (let i = 0; i < 90; i++) c.step(1 / 120)
    expect([a.y > 0, a.pipe]).toEqual([true, null])
    const s = new Court(ARENAS[0], [0])
    s.paint(0, -60, 60, 0)
    const before = s.counts[0]
    s.rollers[0].x = -300
    for (let i = 0; i < 60; i++) s.step(1 / 120)
    expect([s.counts[0] < before - 80, s.at(0, -60)]).toEqual([true, FREE])
  })
})
