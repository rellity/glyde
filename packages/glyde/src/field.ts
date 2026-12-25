// What physics counts with. Bodies are objects, which are pleasant to use, and
// the solvers look at the same few numbers of all of them many times in a step.
// So those are copied into arrays before a step, and what changed is copied back after it.

import type { Body } from './body'
import type { Ground } from './ground'
import type { Joint } from './joints'
import type { Tiles } from './tiles'

/** More would not fit into the keys for pairs. */
export const SPAN = 65_536
export type Solid = Body | Ground | Tiles

/** Rows in no order. When one goes, the last takes its place. */
export class Rows {
  readonly entities: number[] = []
  private slot: number[] = []
  get count(): number { return this.entities.length }
  add(row: number): void { this.slot[row] = this.entities.push(row) - 1 }
  drop(row: number): void {
    const last = this.entities.pop()!, at = this.slot[row]
    if (last !== row) { this.entities[at] = last; this.slot[last] = at }
  }
}

const floats = () => new Float64Array(0), flags = () => new Uint8Array(0)

export class Field {
  /** By row. */
  readonly things: (Solid | null)[] = []
  private free: number[] = []
  readonly bodies = new Rows()
  readonly hills = new Rows()
  readonly maps = new Rows()
  /** By kind. */
  readonly joints: Joint[][] = Array.from({ length: 8 }, () => [])
  /** Of bodies, hills and maps. */
  readonly place = { x: floats(), y: floats(), rotation: floats(), scale: floats(), floor: floats() }
  readonly body = {
    vx: floats(), vy: floats(), spin: floats(), radius: floats(), width: floats(), height: floats(), mass: floats(), bounce: floats(), friction: floats(), gravity: floats(),
    shock: floats(), layer: floats(), hits: floats(), turns: flags(), sensor: flags(), oneWay: flags(), points: [] as (readonly number[] | null)[],
  }
  private room = 0

  add(thing: Solid, rows: Rows): number {
    const row = this.free.pop() ?? this.things.length
    if (row >= SPAN) throw new Error(`There can be ${SPAN} bodies at once`)
    this.things[row] = thing
    rows.add(row)
    return row
  }
  drop(row: number, rows: Rows): void {
    this.things[row] = null
    this.body.points[row] = null
    rows.drop(row)
    this.free.push(row)
  }

  private grow(): void {
    this.room = Math.max(256, this.things.length * 2)
    for (const all of [this.place, this.body] as Record<string, unknown>[]) for (const name in all) {
      if (all[name] instanceof Float64Array) all[name] = new Float64Array(this.room)
      else if (all[name] instanceof Uint8Array) all[name] = new Uint8Array(this.room)
    }
  }
  read(): void {
    if (this.things.length > this.room) this.grow()
    const { things, place: p, body: b } = this
    for (const e of this.bodies.entities) {
      const o = things[e] as Body, { at } = o
      p.x[e] = at.x; p.y[e] = at.y; p.rotation[e] = at.rotation ?? 0; p.floor[e] = at.floor ?? 0
      b.vx[e] = o.vx; b.vy[e] = o.vy; b.spin[e] = o.spin; b.radius[e] = o.radius; b.width[e] = o.width; b.height[e] = o.height
      b.mass[e] = o.mass; b.bounce[e] = o.bounce; b.friction[e] = o.friction; b.gravity[e] = o.gravity; b.layer[e] = o.layer; b.hits[e] = o.hits
      b.turns[e] = o.turns ? 1 : 0; b.sensor[e] = o.sensor ? 1 : 0; b.oneWay[e] = o.oneWay ? 1 : 0; b.points[e] = o.points
    }
    for (const e of this.hills.entities) { const { at } = things[e] as Ground; p.x[e] = at.x; p.y[e] = at.y; p.floor[e] = at.floor ?? 0 }
    for (const e of this.maps.entities) { const t = things[e] as Tiles; p.x[e] = t.x; p.y[e] = t.y; p.floor[e] = t.floor; p.scale[e] = t.scale }
  }
  write(): void {
    const { things, place: p, body: b } = this
    for (const e of this.bodies.entities) {
      const o = things[e] as Body
      o.shock = b.shock[e]
      if (!(b.mass[e] > 0)) continue
      o.at.x = p.x[e]; o.at.y = p.y[e]
      o.vx = b.vx[e]; o.vy = b.vy[e]
      if (b.turns[e]) { o.at.rotation = p.rotation[e]; o.spin = b.spin[e] }
    }
  }
}
