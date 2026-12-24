import { expect, test } from 'bun:test'
import { flush } from 'glyde'
import { Menu } from '../lastlight/src/menu'
import { NIGHTS, offer, upgrades } from '../lastlight/src/rules'
import { best, change, newRun, run, type Weather } from '../lastlight/src/store'
import { Watch } from '../lastlight/src/watch'

/** Someone who always turns to the shade that will arrive first, but is late to notice. */
function playRun(weather: Weather, seed: number) {
  change({ weather })
  run.value = newRun()
  const w = new Watch()
  for (let i = 0; i < seed; i++) w.world.random()
  w.enter()
  const limit = 120 * 60 * 12
  for (let i = 0; i < limit; i++) {
    const phase = w.phase.peek()
    if (phase === 'dawn') w.choose(w.offers.peek()[i % 3])
    else if (phase !== 'night') break
    if (i % 90 === 0) { const s = w.nearest(); if (s) w.aim = Math.atan2(s.y, s.x) + (w.world.random() - 0.5) * 0.2 }
    if (w.shades > 5) w.fire()
    w.tick()
  }
  return { night: w.phase.peek() === 'won' ? NIGHTS + 1 : w.state.night, phase: w.phase.peek(), score: w.score.peek() }
}

test('the weather decides how hard it is, and every run ends', () => {
  const mean = (weather: Weather) => {
    const runs = Array.from({ length: 5 }, (_, i) => playRun(weather, i * 7))
    expect(runs.every((r) => r.phase === 'won' || r.phase === 'over')).toBe(true)
    console.log(`  ${weather}: nights ${runs.map((r) => r.night).join(' ')}`)
    return runs.reduce((s, r) => s + r.night, 0) / runs.length
  }
  const calm = mean('calm'), fair = mean('true'), storm = mean('storm')
  expect(calm).toBeGreaterThanOrEqual(fair)
  expect(fair).toBeGreaterThan(storm)
  expect(fair).toBeGreaterThan(3)
  change({ weather: 'true' })
}, 30_000)

test('dawn saves the run, and losing ends it', () => {
  run.value = { night: 3, score: 500, flames: 1, upgrades: ['oil'] }
  best.value = { score: 0, night: 0 }
  const w = new Watch()
  w.enter()
  expect(w.lamp.heat).toBeCloseTo(1.32)
  w.stopScripts()
  w.phase.value = 'dawn' as typeof w.phase.value
  w.choose('wick')
  expect(run.value).toEqual({ night: 4, score: 500, flames: 2, upgrades: ['oil', 'wick'] })
  w.choose('oil')
  expect(run.value!.night).toBe(4)
  w.aim = 0
  for (let i = 0; i < 120 * 90 && w.phase.peek() === 'night'; i++) w.tick()
  expect(w.phase.value as string).toBe('over')
  expect(run.value).toBeNull()
  expect(best.value.score).toBeGreaterThanOrEqual(500)
})

test('offers are three different things, and a lost flame can be mended', () => {
  for (let i = 0; i < 200; i++) {
    const all = offer(1 + (i % 3), Math.random)
    expect(new Set(all).size).toBe(3)
    expect(all.every((id) => id in upgrades)).toBe(true)
    expect(all.includes('wick')).toBe(i % 3 < 2)
  }
})

test('the menu works without a screen', () => {
  const m = new Menu()
  m.enter()
  for (let i = 0; i < 120 * 30; i++) m.tick()
  flush()
  expect(m.shades).toBeLessThan(10)
})
