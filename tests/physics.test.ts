// Physics still computes exactly what it did, in all the worlds of `physics/worlds.ts`.
// After a change that is meant to alter it, write a new record: `RECORD=1 bun test tests/physics.test.ts`.
import { expect, test } from 'bun:test'
import type { AnyJoint } from '../packages/glyde/src/joints'
import { Physics } from '../packages/glyde/src/physics'
import { TileMap, type TileSign } from '../packages/glyde/src/tiles'
import record from './physics/record.json'
import { Sum, WORLDS, type Outcome, type WorldData } from './physics/worlds'

const LEGEND: Record<string, TileSign> = { '#': { tile: 0, kind: 'solid' }, '-': { tile: 1, kind: 'one-way' }, '/': { tile: 2, kind: { slope: [0, 1] } }, '\\': { tile: 3, kind: { slope: [1, 0] } } }

export function play(w: WorldData, listening: boolean): Outcome {
  const physics = new Physics(w.options), sum = new Sum()
  let touches = 0, parts = 0, broke = 0
  const things = w.items.map((i): { x: number; y: number; rotation?: number } => {
    if ('body' in i) {
      const { x, y, rotation, ...body } = i.body, thing = { x, y, rotation }
      physics.add(thing, body)
      return thing
    }
    if ('ground' in i) { const { ground, ...options } = i; return physics.ground(ground, options) }
    const tiles = physics.tiles(TileMap.fromText(i.map, LEGEND, { tileWidth: i.size }), i.layer)
    tiles.x = i.x; tiles.y = i.y
    return tiles
  })
  const any = () => true
  if (listening) physics.touch(any, any, (a, b, n) => { touches++; for (const v of [things.indexOf(a as never), things.indexOf(b as never), n.x, n.y]) sum.add(v) }).part(any, any, () => { parts++ })
  physics.broke(() => { broke++ })
  const joints = (w.joints ?? []).map(({ kind, a, b, ...values }): AnyJoint => physics[kind](things[a], b === undefined ? null! : things[b], values))
  for (let s = 0; s < (w.seconds ?? 3) * 120; s++) {
    for (const [at, i] of w.gone ?? []) if (at === s) physics.remove(things[i])
    for (const [at, i, x, y, atX, atY] of w.push ?? []) if (at === s) physics.bodyOf(things[i])!.push({ x, y }, atX === undefined ? undefined : { x: atX, y: atY! })
    for (const [at, i, speed] of w.speed ?? []) if (at === s) (joints[i] as { speed: number }).speed = speed
    physics.step(1 / 120)
    for (const t of things) { const b = physics.bodyOf(t); if (b) for (const v of [t.x, t.y, t.rotation ?? 0, b.vx, b.vy, b.spin, b.shock]) sum.add(v) }
  }
  return { name: w.name + (listening ? ', heard' : ''), places: things.map((t) => (physics.bodyOf(t) ? [t.x, t.y, t.rotation ?? 0] : [])), touches, parts, broke, sum: sum.text }
}

const runs = [false, true].flatMap((listening) => WORLDS.map((world) => ({ world, listening })))
if (process.env.RECORD) await Bun.write(`${import.meta.dir}/physics/record.json`, `[\n${runs.map((r) => JSON.stringify(play(r.world, r.listening))).join(',\n')}\n]\n`)
else runs.forEach(({ world, listening }, i) => test(world.name + (listening ? ', heard' : ''), () => { expect(play(world, listening)).toEqual(record[i] as Outcome) }))
