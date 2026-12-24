import { Body, Transform } from './components'
import type { Entity } from './ecs/world'
import { eachTile, extentOf } from './physics'
import { Tiles } from './tiles'

/** Rounding must not turn standing side by side into an overlap. */
const NEAR = 0.01

export interface MoverOptions {
  /** How well it pushes loose bodies out of the way, from 0 to 1. */
  push?: number
}

interface Block { x: number; y: number; ex: number; ey: number; row: number; oneWay: boolean; loose: boolean }

/**
 * Moves a character that the game controls: it stops at walls, slides along
 * them, stands on the ground and rides on what moves. Set `vx` and `vy`, then
 * call `move` once per step. The entity needs a Body with `mass: 0`, and the
 * character counts as a box.
 */
export class Mover {
  vx = 0
  vy = 0
  /** Is there ground under it? */
  floor = false
  ceiling = false
  /** -1 is a wall to the left, 1 to the right. */
  wall: -1 | 0 | 1 = 0
  /** What it stands on. */
  ground: Entity | null = null
  /** Seconds since it last stood on something. A jump that comes a moment late can still count. */
  air = Infinity
  /** Fall through one-way ground while this is true. */
  drop = false
  private push: number
  private groundX = 0
  private groundY = 0

  constructor(readonly entity: Entity, { push = 0.5 }: MoverOptions = {}) { this.push = push }

  move(dt: number): void {
    const { entity } = this
    const { world, index: me } = entity
    const at = entity.get(Transform), body = entity.get(Body)
    const own = extentOf(world, me, { x: 0, y: 0, ex: 0, ey: 0, round: false })
    const { ex, ey } = own
    const { x, y, scale } = world.store(Transform)
    const b = world.store(Body)

    // Everything that could matter in this step.
    let carryX = 0, carryY = 0
    const riding = this.ground?.alive ? this.ground.index : -1
    if (riding >= 0) { carryX = x[riding] - this.groundX; carryY = y[riding] - this.groundY }
    const reachX = ex + Math.abs(this.vx * dt) + Math.abs(carryX) + 1, reachY = ey + Math.abs(this.vy * dt) + Math.abs(carryY) + 1
    const blocks: Block[] = []
    const bodies = world.query([Transform, Body])
    for (let i = 0; i < bodies.count; i++) {
      const e = bodies.entities[i]
      if (e === me || b.sensor[e] || !(body.hits & b.layer[e]) || !(b.hits[e] & body.layer)) continue
      const o = extentOf(world, e, { x: 0, y: 0, ex: 0, ey: 0, round: false })
      if (Math.abs(o.x - at.x) > reachX + o.ex || Math.abs(o.y - at.y) > reachY + o.ey) continue
      blocks.push({ x: o.x, y: o.y, ex: o.ex, ey: o.ey, row: e, oneWay: b.oneWay[e] === 1, loose: b.mass[e] > 0 })
    }
    const maps = world.query([Transform, Tiles])
    const { map, layer } = world.store(Tiles)
    for (let i = 0; i < maps.count; i++) {
      const e = maps.entities[i]
      const tiles = map[e]
      if (!tiles || !(body.hits & layer[e])) continue
      eachTile(tiles, x[e], y[e], scale[e], { left: at.x - reachX, top: at.y - reachY, right: at.x + reachX, bottom: at.y + reachY },
        (kind, _c, _r, t) => blocks.push({ x: t.x, y: t.y, ex: t.ex, ey: t.ey, row: e, oneWay: kind === 2, loose: false }))
    }

    const beside = (o: Block) => Math.abs(o.y - at.y) < ey + o.ey - NEAR
    const above = (o: Block) => Math.abs(o.x - at.x) < ex + o.ex - NEAR
    /** Go sideways until something is in the way, and return it. */
    const goX = (d: number, skip = -1): Block | null => {
      let first: Block | null = null
      const way = Math.sign(d)
      for (const o of blocks) {
        if (o.oneWay || o.row === skip || !beside(o)) continue
        const gap = (o.x - at.x) * way - ex - o.ex
        if (gap >= -NEAR && gap < d * way) { d = Math.max(0, gap) * way; first = o }
      }
      at.x += d
      return first
    }
    const goY = (d: number, skip = -1): Block | null => {
      let first: Block | null = null
      const way = Math.sign(d)
      for (const o of blocks) {
        if (o.row === skip || !above(o) || (o.oneWay && (way < 0 || this.drop))) continue
        const gap = (o.y - at.y) * way - ey - o.ey
        if (gap >= -NEAR && gap < d * way) { d = Math.max(0, gap) * way; first = o }
      }
      at.y += d
      return first
    }

    // Ride along with the ground.
    if (carryY) goY(carryY, riding)
    if (carryX) goX(carryX, riding)
    // Something may have moved into it. Leave by the shortest way.
    for (const o of blocks) {
      if (o.oneWay || o.loose) continue
      const ox = ex + o.ex - Math.abs(o.x - at.x), oy = ey + o.ey - Math.abs(o.y - at.y)
      if (ox <= NEAR || oy <= NEAR) continue
      if (ox < oy) at.x += at.x < o.x ? -ox : ox
      else at.y += at.y < o.y ? -oy : oy
    }

    this.wall = 0
    if (this.vx) {
      const speed = this.vx
      const o = goX(speed * dt)
      if (o) {
        this.wall = speed < 0 ? -1 : 1
        // Against something loose it keeps trying, and the other one gives way.
        if (!o.loose) this.vx = 0
        else {
          const slow = speed * this.push
          if (Math.abs(b.vx[o.row]) < Math.abs(slow) || b.vx[o.row] * slow < 0) b.vx[o.row] = slow
        }
      }
    }
    this.floor = this.ceiling = false
    this.ground = null
    if (this.vy) {
      const down = this.vy > 0
      const o = goY(this.vy * dt)
      if (o) {
        this.vy = 0
        if (down) {
          this.floor = true
          this.ground = world.entity(o.row)
          this.groundX = x[o.row]
          this.groundY = y[o.row]
        } else this.ceiling = true
      }
    }
    this.air = this.floor ? 0 : this.air + dt
    // So that loose bodies which it runs into feel how fast it is.
    body.vx = this.vx
    body.vy = this.vy
  }
}
