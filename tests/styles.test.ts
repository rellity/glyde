// The site shows one small game in eight ways. All of them have to be the same game.
import { describe, expect, test } from 'bun:test'
import { flush, type Scene } from 'glyde'
import { type SceneSource, sceneOf } from '../packages/glyde/src/scene'
import { Quads, STRIDE } from '../packages/glyde/src/gpu/quads'
import { classes, closures, composition, ecs, functional, listening, machine, plain } from '../site/src/styles'
import { COINS } from '../site/src/styles/rules'

const styles: Record<string, SceneSource> = { plain, functional, closures, classes, composition, machine, listening, ecs }

/** What can be seen, whatever comes first. */
function seen(scene: Scene): string[] {
  const q = new Quads()
  scene.paint(q, 1)
  return Array.from({ length: q.count }, (_, i) => {
    const f = q.floats.subarray(i * STRIDE, (i + 1) * STRIDE), w = new Uint32Array(q.floats.buffer, i * STRIDE * 4, STRIDE)
    return [...f.subarray(0, 5)].map((v) => v.toFixed(2)).concat(w[16].toString(16)).join(' ')
  }).sort()
}
type Touch = { x: number; y: number } | null
/** The same finger in every one of them: where it is in each step. */
function play(source: SceneSource, finger: (step: number) => Touch, steps: number) {
  const scene = sceneOf(source), log: string[] = []
  scene.enter()
  const ui = scene.ui() as unknown as { children: { text: unknown }[] }
  let was: Touch = null
  for (let i = 0; i < steps; i++) {
    const at = finger(i)
    if (at && !was) scene.pointerDown(at as never)
    else if (at) scene.pointerMove(at as never)
    else if (was) scene.pointerUp({ x: 0, y: 0 } as never)
    was = at
    scene.tick()
    flush()
    if (i % 12 === 0) log.push(`${i} ${seen(scene).join(' | ')}`)
  }
  return { log, words: JSON.stringify(ui, (k, v) => (k === 'parent' ? undefined : v)).match(/Caught|You have them all|\d coins left/)?.[0] }
}
/** The upper coins, then the lower ones. After that a tap, which begins again, and the first few once more. */
const WAY = [0, 2, 4, 5, 3, 1].map((i) => COINS[i])
const collect = (i: number): Touch => (i < 1500 ? WAY[Math.min(5, Math.floor(i / 250))] : i < 1600 ? null : i < 1605 ? { x: 100, y: 100 } : i < 1700 ? null : WAY[Math.floor(i / 250) % 3])
/** Stands where a slime comes by, until it is over. */
const stand = (i: number): Touch => (i < 1400 ? { x: 60, y: 40 } : null)

describe('eight ways, one game', () => {
  const runs = Object.entries(styles).map(([name, source]) => [name, play(source, collect, 1600), play(source, stand, 1400), play(source, collect, 2200)] as const)
  const [, won, lost, again] = runs[0]
  test('it can be won and lost', () => {
    expect(new Set(won.log).size).toBeGreaterThan(50)
    console.log(`  ${runs.map(([name, a, b]) => `${name}: ${a.words}, ${b.words}`).join('\n  ')}`)
    expect([won.words, lost.words]).toEqual(['You have them all', 'Caught'])
    expect(again.words).toContain('coins left')
  })
  for (const [name, a, b, c] of runs) test(name, () => {
    expect(a.log).toEqual(won.log)
    expect(b.log).toEqual(lost.log)
    expect(c.log).toEqual(again.log)
    expect([a.words, b.words]).toEqual([won.words, lost.words])
  })
})
