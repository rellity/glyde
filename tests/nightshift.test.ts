import { describe, expect, test } from 'bun:test'
import { path, Transform } from 'glyde'
import { floors } from '../nightshift/src/floors'
import { GRAB } from '../nightshift/src/guard'
import { Museum, TILE } from '../nightshift/src/museum'
import { WALK } from '../nightshift/src/raccoon'
import { progress, run } from '../nightshift/src/store'

const RATE = 120
/** Nothing is random about where guards go, so what they do can be looked at before. */
const open = (floor: number) => { run.floor.value = floor; const m = new Museum(); m.enter(); return m }
/** Seconds that one move of the bot takes: half a tile. */
const HALF = TILE / 2, MOVE = Math.ceil(HALF / WALK * RATE)

/**
 * Finds a way through a floor on which nobody ever sees them, and then plays it with the keys.
 * It searches places and times together, because a place that is free now may be lit in a second.
 */
function sneak(floor: number): { game: Museum; seconds: number } {
  const ghost = open(floor)
  const start = { x: ghost.hero.at.x, y: ghost.hero.at.y }
  Object.assign(ghost.hero.at, { x: -500, y: -500 })
  const { plan } = ghost
  const columns = plan.columns * 2, rows = plan.rows * 2
  const at = (i: number) => ({ x: start.x + (i % columns - (Math.floor(start.x / HALF))) * HALF, y: start.y + (Math.floor(i / columns) - Math.floor(start.y / HALF)) * HALF })
  const solid = (x: number, y: number) => plan.code(Math.floor(x / TILE), Math.floor(y / TILE)) !== 0
  const free = Array.from({ length: columns * rows }, (_, i) => { const { x, y } = at(i); return x > 0 && y > 0 && ![[-6, -5], [6, -5], [-6, 5], [6, 5]].some(([a, b]) => solid(x + a, y + b)) })
  const goals = ghost.floor.pieces.map((_, n) => { const r = ghost.floor.map.findIndex((l) => l.includes(String(n + 1))); return { x: (ghost.floor.map[r].indexOf(String(n + 1)) + 0.5) * TILE, y: (r + 0.5) * TILE } })
  const r = ghost.floor.map.findIndex((l) => l.includes('X'))
  const door = { x: (ghost.floor.map[r].indexOf('X') + 0.5) * TILE, y: (r + 1.5) * TILE }

  // A state is a place and which pieces they have. All states that can be reached at a time are kept, with where they came from.
  const all = 1 << goals.length
  const first = Math.floor(start.y / HALF) * columns + Math.floor(start.x / HALF)
  let now = new Map<number, number>([[first * all, -1]])
  const past: Map<number, number>[] = [now]
  let end = -1
  for (let turn = 1; turn < 150 * RATE / MOVE && end < 0; turn++) {
    for (let i = 0; i < MOVE; i++) ghost.tick()
    const lit = new Map<number, boolean>()
    /** With some room around them, as the game goes on between two moves. */
    const seen = (i: number) => {
      let is = lit.get(i)
      if (is === undefined) {
        const p = at(i)
        is = ghost.guards.some((g) => Math.hypot(p.x - g.at.x, p.y - g.at.y) < GRAB + 9 || [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]].some(([x, y]) => g.sees({ x: p.x + x, y: p.y + y })))
        // The beams are only passed while they are off, with time to spare.
        for (const l of ghost.floor.lasers ?? []) {
          const [x0, y0, x1, y1] = [...l.from, ...l.to].map((v) => v * TILE)
          if (p.x < Math.min(x0, x1) - 14 || p.x > Math.max(x0, x1) + 14 || p.y < Math.min(y0, y1) - 12 || p.y > Math.max(y0, y1) + 12) continue
          const phase = (ghost.steps / RATE + (l.shift ?? 0)) % (l.on + l.off)
          if (phase < l.on + 0.1 || phase > l.on + l.off - 0.15) is = true
        }
        lit.set(i, is)
      }
      return is
    }
    const next = new Map<number, number>()
    for (const state of now.keys()) {
      const place = Math.floor(state / all), have = state % all
      for (const move of [0, 1, -1, columns, -columns]) {
        const to = place + move
        if (!free[to] || seen(to)) continue
        const p = at(to)
        let got = have
        goals.forEach((g, n) => { if (Math.hypot(g.x - p.x, g.y - p.y) < 17) got |= 1 << n })
        const s = to * all + got
        if (next.has(s)) continue
        next.set(s, state)
        if (got === all - 1 && Math.hypot(door.x - p.x, door.y - p.y) < 11) end = s
      }
    }
    past.push(next)
    now = next
    if (!next.size) throw new Error(`Floor ${floor + 1}: after ${(turn * MOVE / RATE).toFixed(1)} s there is no place left to hide`)
  }
  if (end < 0) throw new Error(`Floor ${floor + 1}: there is no way in 150 s`)
  const way: { x: number; y: number }[] = []
  for (let i = past.length - 1, s = end; i > 0; i--) { way.unshift(at(Math.floor(s / all))); s = past[i].get(s)! }

  const game = open(floor)
  for (const to of way) {
    for (let i = 0; i < MOVE; i++) {
      const x = to.x - game.hero.at.x, y = to.y - game.hero.at.y
      // As a stick would, so that they stop on the spot.
      const push = (d: number) => Math.min(1, Math.abs(d) / (WALK / RATE))
      const hold = (key: string, d: number) => { game.input.press(key, d > 0.01 ? push(d) : 0) }
      hold('StickRight', x); hold('StickLeft', -x); hold('StickDown', y); hold('StickUp', -y)
      game.tick()
    }
  }
  return { game, seconds: way.length * MOVE / RATE }
}

describe('every floor can be done without being seen', () => {
  floors.forEach((f, i) => test(f.name, () => {
    const { game, seconds } = sneak(i)
    console.log(`  ${f.name}: ${seconds.toFixed(1)} s`)
    expect({ won: game.won.peek(), taken: game.taken.peek().length, seen: game.sightings }).toEqual({ won: true, taken: 3, seen: 0 })
  }, 30_000))
})

test('the maps are whole: guards and pieces can be reached', () => {
  floors.forEach((f, i) => {
    expect(new Set(f.map.map((r) => r.length)).size).toBe(1)
    expect([...f.map.join('')].filter((c) => /[123@X]/.test(c)).sort().join('')).toBe('123@X')
    const m = open(i)
    const middle = ([c, r]: readonly [number, number]) => ({ x: (c + 0.5) * TILE, y: (r + 0.5) * TILE })
    for (const route of f.guards) for (const [j, p] of route.entries()) {
      expect(m.plan.code(p[0], p[1])).toBe(0)
      expect(path(m.plan, middle(p), middle(route[(j + 1) % route.length]), { size: 12 })).not.toBeNull()
    }
  })
})

describe('guards', () => {
  const seconds = (m: Museum, s: number) => { for (let i = 0; i < s * RATE; i++) m.tick() }
  const put = (m: Museum, c: number, r: number) => Object.assign(m.hero.at, { x: (c + 0.5) * TILE, y: (r + 0.5) * TILE })
  /** Alone with the first guard, who looks to the right along the hall. */
  function hall() {
    const m = open(0)
    for (const g of m.guards.slice(1)) Object.assign(g.at, { x: -900, y: -900 })
    const [guard] = m.guards
    seconds(m, 0.5)
    return { m, guard }
  }
  test('see somebody in front of them, but not behind or through a wall', () => {
    const { m, guard } = hall()
    Object.assign(guard, { looks: 0 })
    const { x, y } = guard.at
    expect([guard.sees({ x: x + 80, y }), guard.sees({ x: x - 20, y }), guard.sees({ x: x + 120, y }), guard.sees({ x: x + 60, y: y + 60 })]).toEqual([true, false, false, false])
    Object.assign(guard, { looks: -Math.PI / 2 })
    expect(guard.sees({ x, y: y - 60 })).toBe(false)
    expect(m.sightings).toBe(0)
  })
  test('run after them, and catch who stands still', () => {
    const { m, guard } = hall()
    put(m, 6, 10)
    let chased = false
    for (let i = 0; i < 8 * RATE && !m.over; i++) { Object.assign(guard, chased ? {} : { looks: 0 }); m.tick(); chased ||= guard.mood === 'chase' }
    expect([chased, m.over, m.hero.caught, m.won.peek()]).toEqual([true, true, true, false])
  })
  test('search where they lost them, and go back to work', () => {
    const { m, guard } = hall()
    put(m, 6, 10)
    guard.alarm(m.hero.at)
    m.tick()
    expect(guard.mood).toBe('chase')
    put(m, 14, 16)
    seconds(m, 1)
    put(m, 3, 5)
    seconds(m, 2)
    expect(guard.mood).toBe('wary')
    seconds(m, 12)
    expect([guard.mood, m.over]).toEqual(['calm', false])
  })
  test('hear a dash nearby, and come to look', () => {
    const { m, guard } = hall()
    put(m, 4, 14) // on the other side of the wall
    m.input.press('Space')
    m.tick()
    m.input.release('Space')
    expect(guard.mood).toBe('wary')
    const { m: far } = hall()
    put(far, 25, 14)
    far.input.press('Space')
    far.tick()
    expect(far.guards[0].mood).toBe('calm')
  })
  test('a beam calls all of them', () => {
    const m = open(2)
    put(m, 18, 12)
    Object.assign(m.hero.at, { y: 11.5 * TILE })
    m.tick()
    expect(m.guards.map((g) => g.mood)).toEqual(m.guards.map(() => 'chase'))
  })
})

test('the best time is kept, and the next floor opens', () => {
  progress.value = { open: 1, best: [0, 0, 0] }
  const { game } = sneak(0)
  expect(progress.peek().open).toBe(2)
  expect(progress.peek().best[0]).toBeCloseTo(game.time)
  expect(game.guards[0].entity.get(Transform).scale).toBe(1)
})
