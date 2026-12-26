import { active } from './active'
import { Body, type BodyOptions } from './body'
import { Field, SPAN, type Solid } from './field'
import { Ground, type GroundOptions } from './ground'
import {
  Gear, Hinge, Pulley, Rope, Slider, Spring, Weld, Wheel,
  type AnyJoint, type GearOptions, type HingeOptions, type Joint, type PulleyOptions, type RopeOptions, type SliderOptions, type SpringOptions, type WeldOptions, type WheelOptions,
} from './joints'
import { ray, type Point, type RayHit, type RayOptions } from './ray'
import { endsWith, endsWithout, type At } from './thing'
import { END, LOW, ROW, SLOPE, TileMap, Tiles } from './tiles'
import { needsTurning, turner } from './turning'

export interface Bounds { left: number; top: number; right: number; bottom: number }
export interface PhysicsOptions {
  gravity?: { x: number; y: number }
  /** More substeps make stacks stiffer and cost more. */
  substeps?: number
  /** Walls. A function is read every step, for example to follow the window size. */
  bounds?: Bounds | (() => Bounds)
}

/** Which way the first of two bodies is pushed: `y` is -1 when it is on top. */
export interface Normal { x: number; y: number }
/** Which things: all of a class, those for which a function says yes, or only this one. */
export type Which = (abstract new (...args: any) => object) | ((thing: any) => boolean) | object
/** What is found by it. */
export type Found<W> = W extends abstract new (...args: any) => infer T ? T : W extends (thing: any) => thing is infer T ? T : W extends (thing: any) => boolean ? any : W
type Test = (thing: unknown) => boolean
type Tell = (a: any, b: any, normal: Normal) => void
interface Rule { a: Test; b: Test; touch: Tell | null; part: Tell | null }
interface Pair { a: Solid; b: Solid; x: number; y: number; stamp: number }

function test(which: unknown): Test {
  if (typeof which !== 'function') return (o) => o === which
  // The prototype of a class cannot be replaced, and that of other functions can.
  const own = Object.getOwnPropertyDescriptor(which, 'prototype')
  return own && !own.writable ? (o) => o instanceof which : which as Test
}
/** What the game knows of it. */
const thingOf = (o: Solid): object => (o instanceof Tiles ? o : o.at)
const lives = (o: Solid): boolean => (o instanceof Tiles ? o[ROW] >= 0 : o.row >= 0)

/** How fast overlapping bodies may be pushed apart, so that spawning into a pile does not explode. */
const MAX_PUSH = 300
/** Things this close touch. Bodies at rest are exactly side by side, and rounding must not decide. */
const TOUCH = 0.05
const NO_ENTITY = -1

/** A position and half sizes. */
interface Extent { x: number; y: number; ex: number; ey: number; round: boolean }
interface Hit { nx: number; ny: number; depth: number }

/** How deep a is in b, and the way out. A negative depth is a distance. Boxes do not turn. */
function meet(a: Extent, b: Extent, out: Hit): void {
  const dx = a.x - b.x, dy = a.y - b.y
  if (a.round && b.round) {
    const d = Math.hypot(dx, dy)
    out.nx = d > 1e-9 ? dx / d : 0
    out.ny = d > 1e-9 ? dy / d : 1
    out.depth = a.ex + b.ex - d
    return
  }
  const ox = a.ex + b.ex - Math.abs(dx), oy = a.ey + b.ey - Math.abs(dy)
  if (a.round !== b.round) {
    // The nearest point of the box, seen from the middle of the circle.
    const [box, circle, way] = a.round ? [b, a, 1] : [a, b, -1]
    const cx = dx * way, cy = dy * way
    const px = cx - Math.max(-box.ex, Math.min(box.ex, cx)), py = cy - Math.max(-box.ey, Math.min(box.ey, cy))
    const d = Math.hypot(px, py)
    if (d > 1e-9) {
      out.nx = px / d * way
      out.ny = py / d * way
      out.depth = circle.ex - d
      return
    }
  }
  if (ox < oy) { out.nx = dx < 0 ? -1 : 1; out.ny = 0; out.depth = ox }
  else { out.nx = 0; out.ny = dy < 0 ? -1 : 1; out.depth = oy }
}

/**
 * The same for a tile with a slope, whose floor is at `left` and `right` of its height.
 * The sides and the bottom only push if they are open, or bodies would trip over edges inside the ground.
 */
function meetSlope(a: Extent, tile: Extent, left: number, right: number, openLeft: boolean, openRight: boolean, openBottom: boolean, out: Hit): void {
  const x0 = tile.x - tile.ex, x1 = tile.x + tile.ex, bottom = tile.y + tile.ey
  const y0 = bottom - left * tile.ey * 2, y1 = bottom - right * tile.ey * 2
  const long = Math.hypot(x1 - x0, y1 - y0)
  const tx = (x1 - x0) / long, ty = (y1 - y0) / long
  // Up and away from the floor.
  const nx = ty, ny = -tx
  const over = (a.x - x0) * nx + (a.y - y0) * ny
  if (a.round) {
    const along = (a.x - x0) * tx + (a.y - y0) * ty
    if (over > 0 || a.x < x0 || a.x > x1 || a.y > bottom) {
      // Outside: the way from the nearest point.
      const t = Math.max(0, Math.min(long, along))
      let px = x0 + tx * t, py = y0 + ty * t
      let far = Math.hypot(a.x - px, a.y - py)
      const nearer = (x: number, y: number) => { const d = Math.hypot(a.x - x, a.y - y); if (d < far) { far = d; px = x; py = y } }
      if (openLeft) nearer(x0, Math.max(y0, Math.min(bottom, a.y)))
      if (openRight) nearer(x1, Math.max(y1, Math.min(bottom, a.y)))
      if (openBottom) nearer(Math.max(x0, Math.min(x1, a.x)), bottom)
      if (far > 1e-9) { out.nx = (a.x - px) / far; out.ny = (a.y - py) / far; out.depth = a.ex - far; return }
    }
    out.nx = nx; out.ny = ny; out.depth = a.ex - over
    return
  }
  // Boxes: they are apart if any side of one of them is between them, and otherwise leave where it is shortest.
  const floor = a.ex * Math.abs(nx) + a.ey * Math.abs(ny) - over
  const top = a.y + a.ey - Math.min(y0, y1), under = bottom - (a.y - a.ey)
  const toLeft = a.x + a.ex - x0, toRight = x1 - (a.x - a.ex)
  const least = Math.min(floor, top, under, toLeft, toRight)
  out.nx = nx; out.ny = ny; out.depth = floor
  if (least <= -TOUCH) { out.depth = least; return }
  if (top < out.depth) { out.nx = 0; out.ny = -1; out.depth = top }
  if (openLeft && toLeft < out.depth) { out.nx = -1; out.ny = 0; out.depth = toLeft }
  if (openRight && toRight < out.depth) { out.nx = 1; out.ny = 0; out.depth = toRight }
  if (openBottom && under < out.depth) { out.nx = 0; out.ny = 1; out.depth = under }
}

/** Is there ground next to the side of a tile, as high as `height`? `way` is the side that it looks at: -1 for its left one. */
function covers(map: TileMap, column: number, row: number, way: number, height: number): boolean {
  const code = map.code(column, row)
  return code === 1 || code === LOW || (code >= SLOPE && map.slope(code)[way < 0 ? 0 : 1] >= height - 1e-6)
}

/** `meet` for a tile of any kind that is not open. */
function meetTile(a: Extent, map: TileMap, code: number, column: number, row: number, tile: Extent, out: Hit): void {
  if (code < SLOPE) { meet(a, tile, out); return }
  const s = map.slope(code)
  meetSlope(a, tile, s[0], s[1], s[0] > 0 && !covers(map, column - 1, row, 1, s[0]), s[1] > 0 && !covers(map, column + 1, row, -1, s[1]), !covers(map, column, row + 1, -1, 1) || !covers(map, column, row + 1, 1, 1), out)
}

/** The upright box around a shape that is turned. */
function around(out: Extent, points: readonly number[] | null, turn: number): void {
  const c = Math.cos(turn), s = Math.sin(turn)
  out.round = false
  if (!points) {
    const { ex, ey } = out
    out.ex = Math.abs(ex * c) + Math.abs(ey * s); out.ey = Math.abs(ex * s) + Math.abs(ey * c)
    return
  }
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
  for (let i = 0; i < points.length; i += 2) {
    const x = points[i] * c - points[i + 1] * s, y = points[i] * s + points[i + 1] * c
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
  }
  out.x += (left + right) / 2; out.y += (top + bottom) / 2
  out.ex = (right - left) / 2; out.ey = (bottom - top) / 2
}

/** Reads a body into an extent. One that is turned is as large as the upright box around it. */
export function extentOf(b: Body, out: Extent): Extent {
  const { at } = b
  out.x = at.x; out.y = at.y
  out.round = !(b.width > 0 && b.height > 0)
  out.ex = out.round ? b.radius : b.width / 2
  out.ey = out.round ? b.radius : b.height / 2
  if (b.points || (b.turns && !out.round)) around(out, b.points, at.rotation ?? 0)
  return out
}
const extent = (): Extent => ({ x: 0, y: 0, ex: 0, ey: 0, round: false })

/** Calls `visit` for the tiles that an area reaches. */
export function eachTile(map: TileMap, x: number, y: number, scale: number, area: Bounds, visit: (kind: number, column: number, row: number, tile: Extent) => void): void {
  const w = map.tileWidth * scale, h = map.tileHeight * scale
  const right = Math.min(map.columns - 1, Math.floor((area.right - x) / w)), bottom = Math.min(map.rows - 1, Math.floor((area.bottom - y) / h))
  for (let row = Math.max(0, Math.floor((area.top - y) / h)); row <= bottom; row++) {
    for (let column = Math.max(0, Math.floor((area.left - x) / w)); column <= right; column++) {
      const kind = map.code(column, row)
      if (kind) visit(kind, column, row, { x: x + (column + 0.5) * w, y: y + (row + 0.5) * h, ex: w / 2, ey: h / 2, round: false })
    }
  }
}

/**
 * Moves things, and keeps them out of each other. `add` anything that has an `x` and a `y`, and call `step` once in each step
 * of the game, where it fits.
 * Circles and upright boxes: move, push overlaps apart, then derive the
 * velocity from how far each body really moved. Many small substeps keep that stable.
 * As soon as a body `turns`, or there are joints or a `ground`, all of them are handled in turning.ts instead.
 */
export class Physics {
  private rules: Rule[] = []
  private pairs = new Map<number, Pair>()
  private stamp = 0
  private solve: (field: Field, dt: number, note: Note | null) => void
  private turn: ReturnType<typeof turner>
  private breaks: ((joint: AnyJoint) => void)[] = []
  private known = new Map<object, Body>()
  /** For the engine. */
  readonly field = new Field()
  /** Change it at any time, for example for a world on its head. */
  readonly gravity: { x: number; y: number }
  constructor({ gravity = { x: 0, y: 980 }, ...options }: PhysicsOptions = {}) {
    this.gravity = { ...gravity }
    const all = { ...options, gravity: this.gravity }
    this.solve = solver(all)
    this.turn = turner(all)
  }

  // ------------------------------------------------------- what is in it

  /** Give a thing a body: a `Sprite`, an object of yours, or just `{ x, y }`. Physics moves its `x` and `y`, and its `rotation` if it `turns`. Not for what is in something else. */
  add(thing: At, options: BodyOptions = {}): Body {
    if (this.known.has(thing)) throw new Error('This thing has a body already. `physics.bodyOf(thing)` finds it.')
    const body = new Body(this, thing, options)
    body.row = this.field.add(body, this.field.bodies)
    this.known.set(thing, body)
    endsWith(thing, body)
    return body
  }
  /** The body of a thing, if it has one. */
  bodyOf(thing: object): Body | undefined {
    const body = this.known.get(thing)
    return body instanceof Body ? body : undefined      // the same, and compilers believe it
  }
  /** All of them. */
  get bodies(): Body[] { return this.field.bodies.entities.map((row) => this.field.things[row] as Body) }
  get joints(): AnyJoint[] { return this.field.joints.flat() as AnyJoint[] }
  /** Forget a thing, a ground or a map. What was made with `scene.add` is forgotten by itself when it is removed. */
  remove(thing: object): void {
    if (thing instanceof Tiles) { endsWithout(thing, this.forget(thing)); this.drop(thing) }
    else if (thing instanceof Ground) thing.remove()
    else this.known.get(thing)?.remove()
  }
  private forget(tiles: Tiles): { remove(): void } { return (tiles[END] ??= { remove: () => this.drop(tiles) }) }

  /** Ground along a line: hills, or a whole cave with `closed`. */
  ground(points: readonly number[], options?: GroundOptions): Ground {
    const ground = new Ground(this, points, options)
    ground.row = this.field.add(ground, this.field.hills)
    endsWith(ground.at, ground)
    return ground
  }
  /** Lets bodies collide with a map, by the kinds of its tiles. A map alone has its corner at 0, 0. */
  tiles(map: TileMap | Tiles, layer?: number): Tiles {
    const tiles = map instanceof TileMap ? new Tiles(map) : map
    if (layer !== undefined) tiles.layer = layer
    if (tiles[ROW] >= 0) throw new Error('These tiles are in physics already')
    tiles[ROW] = this.field.add(tiles, this.field.maps)
    endsWith(tiles, this.forget(tiles))
    return tiles
  }
  /** For the engine: is it still in here? */
  has(o: Solid): boolean { return lives(o) }
  /** For the engine: `remove` of a body, a ground or tiles ends here. */
  drop(o: Solid): void {
    const { field } = this
    if (o instanceof Tiles) { if (o[ROW] >= 0) field.drop(o[ROW], field.maps); o[ROW] = -1; return }
    if (o.row < 0) return
    field.drop(o.row, o instanceof Body ? field.bodies : field.hills)
    if (o instanceof Body) this.known.delete(o.at)
    o.row = -1
  }

  // -------------------------------------------------------------- joints

  private find(thing: object): Body {
    const body = thing instanceof Body ? thing : this.known.get(thing)
    if (!body) throw new Error('A joint holds bodies. Give this thing one first, with `physics.add(thing)`.')
    return body
  }
  private join<J extends Joint, O>(Kind: new (physics: Physics, body: Body, to: Body | null, options?: O) => J, thing: object, to: object | null, options?: O): J {
    const joint = new Kind(this, this.find(thing), to && this.find(to), options)
    this.field.joints[joint.kind].push(joint)
    return joint
  }
  /** For the engine: `joint.remove()` ends here. */
  loosen(joint: Joint): void {
    const list = this.field.joints[joint.kind], at = list.indexOf(joint)
    joint.alive = false
    if (at < 0) return
    const last = list.pop()!
    if (last !== joint) list[at] = last
  }
  /** A pin through two bodies, around which they turn: a door, a flail. With a `torque` a motor. Without `to` it hangs on the world. */
  hinge(thing: object, to: object | null = null, options?: HingeOptions): Hinge { return this.join(Hinge, thing, to, options) }
  /** A wheel with a spring, on the body of a car. */
  wheel(thing: object, to: object | null = null, options?: WheelOptions): Wheel { return this.join(Wheel, thing, to, options) }
  /** Keeps two points from getting further apart than its `length`. */
  rope(thing: object, to: object | null = null, options?: RopeOptions): Rope { return this.join(Rope, thing, to, options) }
  /** Pulls and pushes until two points are `length` apart. */
  spring(thing: object, to: object | null = null, options?: SpringOptions): Spring { return this.join(Spring, thing, to, options) }
  /** Holds two bodies together as if they were one. */
  weld(thing: object, to: object | null = null, options?: WeldOptions): Weld { return this.join(Weld, thing, to, options) }
  /** Slides along a line: a lift, a drawer, a piston. */
  slider(thing: object, to: object | null = null, options?: SliderOptions): Slider { return this.join(Slider, thing, to, options) }
  /** A rope over two rolls: one goes down, the other up. */
  pulley(thing: object, to: object, options?: PulleyOptions): Pulley { return this.join(Pulley, thing, to, options) }
  /** Teeth: both turn together. */
  gear(thing: object, to: object, options?: GearOptions): Gear { return this.join(Gear, thing, to, options) }

  // ------------------------------------------------------------ what happens

  /**
   * Call `fn` when one of the first starts to touch one of the second: `physics.touch(Hero, Coin, (hero, coin) => coin.remove())`.
   * Each is a class, a function that says yes or no, or a single thing.
   */
  touch<A extends Which, B extends Which>(first: A, second: B, fn: (a: Found<A>, b: Found<B>, normal: Normal) => void): this { this.rules.push({ a: test(first), b: test(second), touch: fn, part: null }); return this }
  /** Call `fn` when they no longer touch. Not when one of them was removed. */
  part<A extends Which, B extends Which>(first: A, second: B, fn: (a: Found<A>, b: Found<B>) => void): this { this.rules.push({ a: test(first), b: test(second), touch: null, part: fn }); return this }
  /** Call `fn` when a joint had to hold more than its `breaks`. It is gone already. */
  broke(fn: (joint: AnyJoint) => void): this { this.breaks.push(fn); return this }
  /** The first thing on a straight way: can they see each other, how far is the wall? */
  ray(from: Point, to: Point, options?: RayOptions): RayHit | null { active.add(this); return ray(this.field, from, to, options) }

  /** Move everything on by `dt` seconds. */
  step(dt: number): void {
    const { field } = this
    active.add(this)
    if (!needsTurning(field)) { this.advance(dt, this.solve); return }
    const broken: Joint[] = []
    this.advance(dt, (f, d, note) => this.turn(f, d, note, (joint) => { this.loosen(joint); broken.push(joint) }, (joint) => this.loosen(joint)))
    for (const joint of broken) for (const fn of this.breaks) if (joint.body.alive) fn(joint as AnyJoint)
  }

  private advance(dt: number, solve: (field: Field, dt: number, note: Note | null) => void): void {
    const { rules, pairs, field } = this
    field.read()
    if (!rules.length) { solve(field, dt, null); field.write(); return }
    const stamp = ++this.stamp
    const { things } = field
    const fresh: Pair[] = []
    solve(field, dt, (a, b, x, y) => {
      if (a > b) { [a, b] = [b, a]; x = -x; y = -y }
      const key = a * SPAN + b, one = things[a]!, two = things[b]!
      const old = pairs.get(key)
      if (old && old.a === one && old.b === two) { old.stamp = stamp; return }
      const c = thingOf(one), d = thingOf(two)
      if (!rules.some((r) => (r.a(c) && r.b(d)) || (r.a(d) && r.b(c)))) return
      const pair = { a: one, b: two, x, y, stamp }
      pairs.set(key, pair)
      fresh.push(pair)
    })
    field.write()
    const gone: Pair[] = []
    for (const [key, p] of pairs) if (p.stamp !== stamp) { pairs.delete(key); gone.push(p) }
    // Only now, so that what is called can change the world in any way.
    const tell = ({ a, b, x, y }: Pair, kind: 'touch' | 'part') => {
      const c = thingOf(a), d = thingOf(b)
      for (const r of rules) {
        const fn = r[kind]
        if (!fn || !lives(a) || !lives(b)) continue
        if (r.a(c) && r.b(d)) fn(c, d, { x, y })
        else if (r.a(d) && r.b(c)) fn(d, c, { x: -x, y: -y })
      }
    }
    for (const p of gone) tell(p, 'part')
    for (const p of fresh) tell(p, 'touch')
  }
}

/** Two rows touch, with the direction from the second to the first. */
export type Note = (a: number, b: number, nx: number, ny: number) => void

function solver(options: PhysicsOptions): (field: Field, dt: number, note: Note | null) => void {
  const { gravity = { x: 0, y: 980 }, substeps = 4 } = options
  // Per body: position before the substep, half sizes, and whether it is a circle.
  let px = new Float64Array(0), py = px, ex = px, ey = px
  let round = new Uint8Array(0), large = round
  let cellX = new Int32Array(0), cellY = cellX, sorted = cellX
  let starts = new Int32Array(0)
  // Contacts of this substep: rows a and b (-1 = something fixed), normal from b to a, approach speed, push
  let ca: number[] = [], cb: number[] = [], cx: number[] = [], cy: number[] = [], cv: number[] = [], cp: number[] = []
  const A = extent(), B = extent()
  const hit: Hit = { nx: 0, ny: 0, depth: 0 }

  return (field, dt, note) => {
    const { entities, count } = field.bodies
    if (!count) return
    const { x, y, floor } = field.place
    const { vx, vy, radius, width, height, mass, bounce, friction, gravity: pull, sensor, oneWay, layer, hits, shock } = field.body
    const bounds = typeof options.bounds === 'function' ? options.bounds() : options.bounds
    const { maps, place, things } = field
    const h = dt / substeps
    if (px.length < count) {
      const n = count * 2
      px = new Float64Array(n); py = new Float64Array(n); ex = new Float64Array(n); ey = new Float64Array(n)
      round = new Uint8Array(n); large = new Uint8Array(n)
      cellX = new Int32Array(n); cellY = new Int32Array(n); sorted = new Int32Array(n)
      let buckets = 64
      while (buckets < n * 2) buckets *= 2
      starts = new Int32Array(buckets + 1)
    }
    const mask = starts.length - 2

    let sum = 0
    for (let k = 0; k < count; k++) {
      const e = entities[k]
      const box = width[e] > 0 && height[e] > 0
      round[k] = box ? 0 : 1
      ex[k] = box ? width[e] / 2 : radius[e]
      ey[k] = box ? height[e] / 2 : radius[e]
      shock[e] = 0
      sum += Math.max(ex[k], ey[k])
    }
    // The grid has to fit the usual body. A few very large ones would make every
    // cell so large that all bodies share a few, so those are compared with everything instead.
    const usual = sum / count * 4
    let largest = 0
    const giants: number[] = []
    for (let k = 0; k < count; k++) {
      const size = Math.max(ex[k], ey[k])
      large[k] = size > usual ? 1 : 0
      if (large[k]) giants.push(k)
      else largest = Math.max(largest, size)
    }
    const cell = Math.max(largest * 2 + TOUCH, 1e-3)
    const bucket = (gx: number, gy: number) => (Math.imul(gx, 73856093) ^ Math.imul(gy, 19349663)) & mask

    const read = (k: number, out: Extent) => { const e = entities[k]; out.x = x[e]; out.y = y[e]; out.ex = ex[k]; out.ey = ey[k]; out.round = round[k] === 1 }
    /** Do they take part in each other at all? */
    const related = (a: number, b: number) => (hits[a] & layer[b]) !== 0 && (hits[b] & layer[a]) !== 0 && floor[a] === floor[b]
    const contact = (a: number, b: number, nx: number, ny: number, push: number) => {
      ca.push(a); cb.push(b); cx.push(nx); cy.push(ny); cp.push(push)
      cv.push((vx[a] - (b < 0 ? 0 : vx[b])) * nx + (vy[a] - (b < 0 ? 0 : vy[b])) * ny)
      return cv[cv.length - 1]
    }
    const wall = (e: number, depth: number, nx: number, ny: number) => {
      if (depth <= 0) return
      contact(e, NO_ENTITY, nx, ny, depth)
      x[e] += nx * depth
      y[e] += ny * depth
    }
    /** Was a above b before this substep, and is it not going up? */
    const lands = (a: number, k: number, bottom: number, top: number) => vy[a] >= 0 && py[k] + bottom <= top + 0.5

    const pair = (k: number, other: number) => {
      const a = entities[k], b = entities[other]
      const wa = mass[a] > 0 ? 1 / mass[a] : 0
      const wb = mass[b] > 0 ? 1 / mass[b] : 0
      if (wa + wb === 0 && !note) return
      // A quick look first: most pairs are apart.
      if (Math.abs(x[a] - x[b]) > ex[k] + ex[other] + TOUCH || Math.abs(y[a] - y[b]) > ey[k] + ey[other] + TOUCH || !related(a, b)) return
      read(k, A)
      read(other, B)
      meet(A, B, hit)
      const { nx, ny, depth } = hit
      if (depth <= -TOUCH) return
      // Something to stand on from above, and to pass from everywhere else.
      if (oneWay[b] && !(ny < -0.5 && lands(a, k, ey[k], y[b] - ey[other]))) return
      if (oneWay[a] && !(ny > 0.5 && lands(b, other, ey[other], y[a] - ey[k]))) return
      note?.(a, b, nx, ny)
      if (depth <= 0 || wa + wb === 0 || sensor[a] || sensor[b]) return
      const speed = contact(a, b, nx, ny, depth)
      const push = Math.min(depth, (Math.max(0, -speed) + MAX_PUSH) * h) / (wa + wb)
      x[a] += nx * push * wa
      y[a] += ny * push * wa
      x[b] -= nx * push * wb
      y[b] -= ny * push * wb
    }

    const ground = (k: number) => {
      const e = entities[k]
      for (let m = 0; m < maps.count; m++) {
        const at = maps.entities[m]
        const { map, layer } = things[at] as Tiles
        if (!map || floor[at] !== floor[e] || !(hits[e] & layer)) continue
        const area = { left: x[e] - ex[k] - TOUCH, top: y[e] - ey[k] - TOUCH, right: x[e] + ex[k] + TOUCH, bottom: y[e] + ey[k] + TOUCH }
        eachTile(map, place.x[at], place.y[at], place.scale[at], area, (kind, column, row, tile) => {
          read(k, A)
          meetTile(A, map, kind, column, row, tile, hit)
          let { nx, ny, depth } = hit
          if (depth <= -TOUCH) return
          const solid = (c: number, r: number) => { const way = column - c; return way ? covers(map, c, r, way, 1) : map.code(c, r) === 1 || map.code(c, r) === LOW }
          if (kind === 2) { if (!(ny < -0.5 && lands(e, k, ey[k], tile.y - tile.ey))) return }
          else if (kind >= SLOPE) { /* It knows its neighbours already. */ }
          else if (Math.abs(nx) > 1e-6 && solid(column + Math.sign(nx), row)) {
            // An edge between two tiles is not an edge. The one next to it holds the body up.
            if (!A.round && depth > 0 && !solid(column, row + (A.y < tile.y ? -1 : 1))) {
              nx = 0; ny = A.y < tile.y ? -1 : 1
              depth = A.ey + tile.ey - Math.abs(A.y - tile.y)
            } else return
          } else if (Math.abs(ny) > 1e-6 && solid(column, row + Math.sign(ny))) {
            if (!A.round && depth > 0) {
              nx = A.x < tile.x ? -1 : 1; ny = 0
              depth = A.ex + tile.ex - Math.abs(A.x - tile.x)
            } else return
          }
          note?.(e, at, nx, ny)
          if (depth <= 0 || sensor[e] || !(mass[e] > 0)) return
          const speed = contact(e, NO_ENTITY, nx, ny, depth)
          const push = Math.min(depth, (Math.max(0, -speed) + MAX_PUSH) * h)
          x[e] += nx * push
          y[e] += ny * push
        })
      }
    }

    /** So fast that it could pass something between two looks: look in between, and stop it at the first thing. */
    const sweep = (k: number) => {
      const e = entities[k]
      const dx = x[e] - px[k], dy = y[e] - py[k]
      const far = Math.hypot(dx, dy)
      const own = Math.min(ex[k], ey[k])
      if (far <= own) return
      const midX = px[k] + dx / 2, midY = py[k] + dy / 2, reachX = Math.abs(dx) / 2 + ex[k], reachY = Math.abs(dy) / 2 + ey[k]
      read(k, A)
      let first = 1
      /** The part of the way after which `inside` is true for the first time. */
      const look = (step: number, inside: () => boolean): number => {
        const n = Math.ceil(far * first / Math.max(step, 1e-3))
        const goes = (t: number) => { A.x = px[k] + dx * t; A.y = py[k] + dy * t; return inside() }
        if (goes(0)) return 1 // already there: the usual way handles that
        for (let i = 1; i <= n; i++) {
          if (!goes(first * i / n)) continue
          let low = first * (i - 1) / n, high = first * i / n
          for (let j = 0; j < 8; j++) { const t = (low + high) / 2; if (goes(t)) high = t; else low = t }
          return high
        }
        return 1
      }
      for (let other = 0; other < count; other++) {
        if (other === k) continue
        const b = entities[other]
        if (Math.abs(x[b] - midX) > reachX + ex[other] || Math.abs(y[b] - midY) > reachY + ey[other] || !related(e, b) || oneWay[b] || oneWay[e]) continue
        read(other, B)
        const seen = sensor[e] || sensor[b]
        if (seen && !note) continue
        const t = look((own + Math.min(ex[other], ey[other])) / 2, () => { meet(A, B, hit); return hit.depth > 0 })
        if (t >= 1) continue
        if (seen) note!(e, b, hit.nx, hit.ny)
        else first = t
      }
      for (let m = 0; m < maps.count; m++) {
        const at = maps.entities[m]
        const { map, layer } = things[at] as Tiles
        if (!map || floor[at] !== floor[e] || !(hits[e] & layer)) continue
        const scale = place.scale[at]
        const t = look(Math.min(map.tileWidth, map.tileHeight) * scale / 2, () => {
          let inside = false
          eachTile(map, place.x[at], place.y[at], scale, { left: A.x - A.ex, top: A.y - A.ey, right: A.x + A.ex, bottom: A.y + A.ey }, (kind, column, row, tile) => {
            if (kind === 2 || inside) return
            meetTile(A, map, kind, column, row, tile, hit)
            inside = hit.depth > 0
          })
          return inside
        })
        if (t >= 1) continue
        if (sensor[e]) note?.(e, at, hit.nx, hit.ny)
        else first = t
      }
      if (first >= 1) return
      x[e] = px[k] + dx * first
      y[e] = py[k] + dy * first
      // As if it had come from just as far away, so that it keeps its speed along the surface.
      px[k] = x[e] - dx
      py[k] = y[e] - dy
    }

    for (let s = 0; s < substeps; s++) {
      ca.length = cb.length = cx.length = cy.length = cv.length = cp.length = 0
      for (let k = 0; k < count; k++) {
        const e = entities[k]
        px[k] = x[e]
        py[k] = y[e]
        if (mass[e] > 0) {
          vx[e] += gravity.x * pull[e] * h
          vy[e] += gravity.y * pull[e] * h
          x[e] += vx[e] * h
          y[e] += vy[e] * h
        }
      }
      for (let k = 0; k < count; k++) if (mass[entities[k]] > 0) sweep(k)

      starts.fill(0)
      for (let k = 0; k < count; k++) {
        const e = entities[k]
        cellX[k] = Math.floor(x[e] / cell)
        cellY[k] = Math.floor(y[e] / cell)
        starts[bucket(cellX[k], cellY[k])]++
      }
      // Counting sort into buckets: bucket b holds sorted[starts[b] .. starts[b + 1]].
      for (let b = 1; b < starts.length; b++) starts[b] += starts[b - 1]
      for (let k = count - 1; k >= 0; k--) sorted[--starts[bucket(cellX[k], cellY[k])]] = k

      for (let k = 0; k < count; k++) {
        if (large[k]) continue
        for (let gy = cellY[k] - 1; gy <= cellY[k] + 1; gy++) for (let gx = cellX[k] - 1; gx <= cellX[k] + 1; gx++) {
          const b0 = bucket(gx, gy)
          for (let q = starts[b0]; q < starts[b0 + 1]; q++) {
            const other = sorted[q]
            // Each pair once, and only from its real cell, because buckets are shared.
            if (other > k && !large[other] && cellX[other] === gx && cellY[other] === gy) pair(k, other)
          }
        }
      }
      for (const g of giants) for (let k = 0; k < count; k++) if (k !== g && !(large[k] && k < g)) pair(k, g)
      if (maps.count) for (let k = 0; k < count; k++) if (mass[entities[k]] > 0 || note) ground(k)

      if (bounds) {
        for (let k = 0; k < count; k++) {
          const e = entities[k]
          if (mass[e] <= 0 || sensor[e]) continue
          wall(e, bounds.left + ex[k] - x[e], 1, 0)
          wall(e, x[e] + ex[k] - bounds.right, -1, 0)
          wall(e, bounds.top + ey[k] - y[e], 0, 1)
          wall(e, y[e] + ey[k] - bounds.bottom, 0, -1)
        }
      }

      for (let k = 0; k < count; k++) {
        const e = entities[k]
        if (mass[e] <= 0) continue
        vx[e] = (x[e] - px[k]) / h
        vy[e] = (y[e] - py[k]) / h
      }

      // Bounce. Slow contacts do not, or resting piles would jitter.
      const rest = 4 * Math.hypot(gravity.x, gravity.y) * h + 1
      for (let c = 0; c < ca.length; c++) {
        const a = ca[c], b = cb[c], nx = cx[c], ny = cy[c]
        const wa = mass[a] > 0 ? 1 / mass[a] : 0
        const wb = b >= 0 && mass[b] > 0 ? 1 / mass[b] : 0
        const grip = b < 0 ? friction[a] : Math.sqrt(friction[a] * friction[b])
        if (grip > 0) {
          const along = (vx[a] - (b < 0 ? 0 : vx[b])) * -ny + (vy[a] - (b < 0 ? 0 : vy[b])) * nx
          // The harder they are pressed together, the more it holds.
          const change = -Math.sign(along) * Math.min(Math.abs(along), grip * Math.min(cp[c] / h, MAX_PUSH)) / (wa + wb)
          vx[a] += -ny * change * wa
          vy[a] += nx * change * wa
          if (wb) { vx[b] -= -ny * change * wb; vy[b] -= nx * change * wb }
        }
        const jolt = -cv[c] / (wa + wb)
        if (jolt * wa > shock[a]) shock[a] = jolt * wa
        if (b >= 0 && jolt * wb > shock[b]) shock[b] = jolt * wb
        if (cv[c] > -rest) continue
        const now = (vx[a] - (b < 0 ? 0 : vx[b])) * nx + (vy[a] - (b < 0 ? 0 : vy[b])) * ny
        const e = b < 0 ? bounce[a] : Math.max(bounce[a], bounce[b])
        const change = (-e * cv[c] - now) / (wa + wb)
        vx[a] += nx * change * wa
        vy[a] += ny * change * wa
        if (wb) {
          vx[b] -= nx * change * wb
          vy[b] -= ny * change * wb
        }
      }
    }
  }
}
