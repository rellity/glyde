import { active } from './active'
import type { Body } from './body'
import type { Solid } from './field'
import { piecesOf, type Ground } from './ground'
import type { Edge } from './outline'
import { eachTile, extentOf } from './physics'
import type { At } from './thing'
import { SLOPE, Tiles } from './tiles'

/** Where it is. */
const placed = (o: Solid): At => (o instanceof Tiles ? o : o.at)

/** Rounding must not turn standing side by side into an overlap. */
const NEAR = 0.01
/** The same for slopes, where a step sideways changes the height too. */
const CLOSE = 0.1

export interface MoverOptions {
  /** How well it pushes loose bodies out of the way, from 0 to 1. */
  push?: number
}

const FLAT = [0, 0] as const
/** How thick hills are, for somebody who gets into them. */
const THICK = 24
const piece: Edge = { x0: 0, y0: 0, x1: 0, y1: 0, x2: 0, y2: 0, x3: 0, y3: 0, before: false, after: false }

interface Block { x: number; y: number; ex: number; ey: number; own: Solid; oneWay: boolean; loose: boolean; /** Where the floor of a slope is at its left and right edge. */ sloped: boolean; left: number; right: number }

/**
 * Moves a character that the game controls: it stops at walls, slides along
 * them, stands on the ground, walks up and down slopes and rides on what moves. Set `vx` and `vy`, then
 * call `move` once per step. It needs a body with `mass: 0`, and the
 * character counts as a box: `new Mover(physics.add(hero, { width: 10, height: 20, mass: 0 }))`.
 */
export class Mover {
  vx = 0
  vy = 0
  /** Is there ground under it? */
  floor = false
  ceiling = false
  /** -1 is a wall to the left, 1 to the right. */
  wall: -1 | 0 | 1 = 0
  private under: Solid | null = null
  /** What it stands on: a thing, `Tiles` or a `Ground`. */
  get ground(): any { return this.under && placed(this.under) }
  /** How the ground under it leans, as a rotation. 0 on flat ground. */
  lean = 0
  /** Seconds since it last stood on something. A jump that comes a moment late can still count. */
  air = Infinity
  /** Fall through one-way ground while this is true. */
  drop = false
  private push: number
  private groundX = 0
  private groundY = 0

  constructor(readonly body: Body, { push = 0.5 }: MoverOptions = {}) { this.push = push }

  move(dt: number): void {
    const { body } = this, { at, physics } = body, { things, bodies, hills, maps } = physics.field
    active.add(physics)
    const own = extentOf(body, { x: 0, y: 0, ex: 0, ey: 0, round: false })
    const { ex, ey } = own, floor = at.floor ?? 0

    // Everything that could matter in this step.
    let carryX = 0, carryY = 0
    const riding = this.under && physics.has(this.under) ? this.under : null
    if (riding) { const o = placed(riding); carryX = o.x - this.groundX; carryY = o.y - this.groundY }
    /** How much the steepest slope here rises, for each step sideways. */
    let steep = 0
    for (const row of maps.entities) {
      const { map, layer, floor: on } = things[row] as Tiles
      if (map && on === floor && body.hits & layer) steep = Math.max(steep, map.steepest * map.tileHeight / map.tileWidth)
    }
    const wide = Math.abs(this.vx * dt) + Math.abs(carryX)
    /** Calls `visit` for the pieces of hills that are near. Steeper than 2 to 1 they are walls. */
    const near = (reachX: number, reachY: number, visit: (own: Ground, kind: 'floor' | 'wall' | 'ceiling') => void) => {
      for (const row of hills.entities) {
        const hill = things[row] as Ground, { points } = hill
        if ((hill.at.floor ?? 0) !== floor || !(body.hits & hill.layer) || points.length < 4) continue
        const pieces = piecesOf(points, hill.closed), gx = hill.at.x, gy = hill.at.y
        pieces.each(at.x - reachX - gx, at.y - reachY - gy, at.x + reachX - gx, at.y + reachY - gy, (n) => {
          pieces.read(n, gx, gy, piece)
          const wx = piece.x2 - piece.x1, wy = piece.y2 - piece.y1
          visit(hill, Math.abs(wy) > Math.abs(wx) * 2 ? 'wall' : wx > 0 ? 'floor' : 'ceiling')
        })
      }
    }
    if (hills.count) near(ex + wide + 1, ey + Math.abs(this.vy * dt) + Math.abs(carryY) + wide * 2 + 1 + THICK, (_, kind) => { if (kind === 'floor') steep = Math.max(steep, Math.abs((piece.y2 - piece.y1) / (piece.x2 - piece.x1))) })
    const reachX = ex + wide + 1, reachY = ey + Math.abs(this.vy * dt) + Math.abs(carryY) + wide * steep + 1
    const blocks: Block[] = []
    for (const row of bodies.entities) {
      const b = things[row] as Body
      if (b === body || (b.at.floor ?? 0) !== floor || b.sensor || !(body.hits & b.layer) || !(b.hits & body.layer)) continue
      const o = extentOf(b, { x: 0, y: 0, ex: 0, ey: 0, round: false })
      if (Math.abs(o.x - at.x) > reachX + o.ex || Math.abs(o.y - at.y) > reachY + o.ey) continue
      blocks.push({ x: o.x, y: o.y, ex: o.ex, ey: o.ey, own: b, oneWay: b.oneWay, loose: b.mass > 0, sloped: false, left: 0, right: 0 })
    }
    for (const row of maps.entities) {
      const own = things[row] as Tiles, { map: tiles } = own
      if (!tiles || own.floor !== floor || !(body.hits & own.layer)) continue
      eachTile(tiles, own.x, own.y, own.scale, { left: at.x - reachX, top: at.y - reachY, right: at.x + reachX, bottom: at.y + reachY },
        (kind, _c, _r, t) => {
          const [left, right] = kind >= SLOPE ? tiles.slope(kind) : FLAT
          const low = t.y + t.ey, tall = t.ey * 2
          blocks.push({ x: t.x, y: t.y, ex: t.ex, ey: t.ey, own, oneWay: kind === 2, loose: false, sloped: kind >= SLOPE, left: low - left * tall, right: low - right * tall })
        })
    }

    if (hills.count) near(reachX, reachY + THICK, (own, kind) => {
      const { x1, y1, x2, y2 } = piece
      let left = Math.min(x1, x2), right = Math.max(x1, x2), top = Math.min(y1, y2), bottom = Math.max(y1, y2)
      if (kind === 'floor') bottom += THICK
      else if (kind === 'ceiling') top -= THICK
      else if (y2 < y1) right += THICK
      else left -= THICK
      blocks.push({ x: (left + right) / 2, y: (top + bottom) / 2, ex: (right - left) / 2, ey: (bottom - top) / 2, own, oneWay: false, loose: false, sloped: kind === 'floor', left: y1, right: y2 })
    })

    const beside = (o: Block) => Math.abs(o.y - at.y) < ey + o.ey - NEAR
    const above = (o: Block) => Math.abs(o.x - at.x) < ex + o.ex - NEAR
    /** The highest point of a slope that is under it. */
    const top = (o: Block): number => {
      const start = o.x - o.ex, rise = (o.right - o.left) / (o.ex * 2)
      const a = Math.max(at.x - ex, start) - start, b = Math.min(at.x + ex, o.x + o.ex) - start
      return o.left + rise * (rise < 0 ? b : a)
    }
    /** Go sideways until something is in the way, and return it. */
    const goX = (d: number, skip: Solid | null = null): Block | null => {
      let first: Block | null = null
      const way = Math.sign(d)
      for (const o of blocks) {
        if (o.oneWay || o.own === skip || !beside(o)) continue
        // A slope is only a wall if its edge is above the feet.
        if (o.sloped && at.y + ey <= (way > 0 ? o.left : o.right) + CLOSE) continue
        const gap = (o.x - at.x) * way - ex - o.ex
        if (gap >= -NEAR && gap < d * way) { d = Math.max(0, gap) * way; first = o }
      }
      at.x += d
      return first
    }
    const goY = (d: number, skip: Solid | null = null): Block | null => {
      let first: Block | null = null
      const way = Math.sign(d)
      for (const o of blocks) {
        if (o.own === skip || !above(o) || (o.oneWay && (way < 0 || this.drop))) continue
        const gap = o.sloped && way > 0 ? top(o) - at.y - ey : (o.y - at.y) * way - ey - o.ey
        if (gap >= (o.sloped ? -CLOSE : -NEAR) && gap < d * way) { d = Math.max(0, gap) * way; first = o }
      }
      at.y += d
      return first
    }

    /** Get out of a slope upwards. False if there is no room. */
    const rise = (): boolean => {
      let high = Infinity
      for (const o of blocks) if (o.sloped && above(o) && beside(o)) high = Math.min(high, top(o))
      const d = at.y + ey - high
      if (d <= 1e-9) return true
      goY(-d)
      return at.y + ey <= high + NEAR
    }
    /** Go sideways, up and down with the ground. */
    const walk = (d: number): Block | null => {
      if (!steep) return goX(d)
      const way = Math.sign(d)
      const held = this.floor && this.vy >= 0
      for (let left = Math.abs(d); left > 1e-9;) {
        const step = Math.min(left, 1), fromX = at.x, fromY = at.y
        const hit = goX(step * way)
        if (!rise()) {
          at.x = fromX; at.y = fromY
          return hit ?? blocks.find((o) => o.sloped)!
        }
        if (held && at.y === fromY && !goY(step * steep + NEAR)) at.y = fromY
        const went = Math.abs(at.x - fromX)
        left -= went
        // Where a slope ends at a tile, it only had to get up to its top first.
        if (hit && went < 1e-9 && Math.abs(at.y - fromY) < 1e-9) return hit
        if (!hit && went < 1e-9) break
      }
      return null
    }

    // Ride along with the ground.
    if (carryY) goY(carryY, riding)
    if (carryX) goX(carryX, riding)
    // Something may have moved into it. Leave by the shortest way.
    for (const o of blocks) {
      if (o.oneWay || o.loose || o.sloped) continue
      const ox = ex + o.ex - Math.abs(o.x - at.x), oy = ey + o.ey - Math.abs(o.y - at.y)
      if (ox <= NEAR || oy <= NEAR) continue
      if (ox < oy) at.x += at.x < o.x ? -ox : ox
      else at.y += at.y < o.y ? -oy : oy
    }

    if (steep) rise()

    this.wall = 0
    if (this.vx) {
      const speed = this.vx
      const o = walk(speed * dt)
      if (o) {
        this.wall = speed < 0 ? -1 : 1
        // Against something loose it keeps trying, and the other one gives way.
        if (!o.loose) this.vx = 0
        else {
          const slow = speed * this.push, b = o.own as Body
          if (Math.abs(b.vx) < Math.abs(slow) || b.vx * slow < 0) b.vx = slow
        }
      }
    }
    this.floor = this.ceiling = false
    this.under = null
    this.lean = 0
    if (this.vy) {
      const down = this.vy > 0
      const o = goY(this.vy * dt)
      if (o) {
        this.vy = 0
        if (down) {
          this.floor = true
          if (o.sloped) this.lean = Math.atan2(o.right - o.left, o.ex * 2)
          this.under = o.own
          const { x, y } = placed(o.own)
          this.groundX = x
          this.groundY = y
        } else this.ceiling = true
      }
    }
    this.air = this.floor ? 0 : this.air + dt
    // So that loose bodies which it runs into feel how fast it is.
    body.vx = this.vx
    body.vy = this.vy
  }
}
