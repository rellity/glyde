// The solver for worlds in which something turns, hangs or rolls on hills.
// Contacts and joints are forces here, found by going over them again and again
// in small substeps, and remembered for the next step, so that piles stand still.

import { Body, Transform } from './components'
import type { World } from './ecs/world'
import { Ground, piecesOf, SIDE, sidesOf } from './ground'
import { Gear, Hinge, JOINTS, Pulley, Rope, Slider, Spring, Weld, Wheel, type Joint } from './joints'
import { circleEdge, circles, CORNERS, outlineOf, shapeCircle, shapeEdge, shapes, touch, type Edge } from './outline'
import type { Note, PhysicsOptions } from './physics'
import { Tiles } from './tiles'

/** How fast overlapping bodies are pushed apart at most. */
const MAX_PUSH = 200
/** Things this close touch. */
const TOUCH = 0.05
/** What rests may be this deep in each other, or the contact would come and go. */
const SLOP = 0.04
/** Contacts and joints are very stiff springs. These are swings per second. */
const CONTACT = 120, JOINT = 60

/** Numbers for each place where two bodies touch. */
const NX = 0, NY = 1, AX = 2, AY = 3, BX = 4, BY = 5, GAP = 6, MASS = 7, SLIDE = 8, PUSH = 9, GRIP = 10, SPEED = 11, FRICTION = 12, BOUNCE = 13, TOTAL = 14, WIDE = 15

/** A joint, with what it did in the last step. */
interface Row {
  kind: number; entity: number; generation: number; seen: number
  /** Own body and the other one, or 0 for the world. */
  a: number; b: number
  /** From the middle of each to the point, where they are at the start of the step. */
  ax: number; ay: number; bx: number; by: number
  /** Impulses: of the point, of the motor, of both limits, and of the angle or the spring. */
  px: number; py: number; motor: number; low: number; high: number; angle: number
  load: number
}

/** Does this world need it? */
export function needsTurning(world: World): boolean {
  if (world.query([Transform, Ground]).count) return true
  for (const j of JOINTS) if (world.query([j]).count) return true
  const { entities, count } = world.query([Transform, Body])
  const { turns, points } = world.store(Body)
  for (let i = 0; i < count; i++) if (turns[entities[i]] || points[entities[i]]) return true
  return false
}

/** Numbers for a body: how hard it is to turn, and where its middle is. Upright ones cannot be turned. */
const form = { inertia: 0, middleX: 0, middleY: 0 }
function formOf(world: World, e: number): typeof form {
  const b = world.store(Body)
  const points = b.points[e], w = b.width[e], h = b.height[e]
  form.middleX = b.centerX[e]; form.middleY = b.centerY[e]
  if (points) {
    const o = outlineOf(points)
    form.middleX += o.middleX; form.middleY += o.middleY
    form.inertia = o.inertia
  } else form.inertia = w > 0 && h > 0 ? (w * w + h * h) / 12 : b.radius[e] ** 2 / 2
  form.inertia = b.turns[e] ? form.inertia + b.centerX[e] ** 2 + b.centerY[e] ** 2 : 0
  return form
}

/**
 * Hit a body: it gets faster by `by` divided by its mass. If it `turns`, a hit beside its middle also turns it.
 * `at` is a point in the world, and left out it is the middle.
 */
export function push(entity: { world: World; index: number; alive: boolean }, by: { x: number; y: number }, at?: { x: number; y: number }): void {
  if (!entity.alive) throw new Error('The entity was destroyed')
  const { world, index: e } = entity
  if (!world.has(e, Body) || !world.has(e, Transform)) throw new Error('`push` needs an entity with a Transform and a Body')
  const b = world.store(Body), t = world.store(Transform)
  if (!(b.mass[e] > 0)) return
  const { inertia, middleX, middleY } = formOf(world, e)
  b.vx[e] += by.x / b.mass[e]
  b.vy[e] += by.y / b.mass[e]
  if (!at || !(inertia > 0)) return
  const c = Math.cos(t.rotation[e]), s = Math.sin(t.rotation[e])
  const x = at.x - t.x[e] - middleX * c + middleY * s, y = at.y - t.y[e] - middleX * s - middleY * c
  b.spin[e] += (x * by.y - y * by.x) / (b.mass[e] * inertia)
}

export type Broken = (type: Joint, entity: number) => void

export function turner(options: PhysicsOptions): (world: World, dt: number, note: Note | null, broken: Broken) => void {
  const { gravity = { x: 0, y: 980 }, substeps = 4 } = options
  // Bodies are numbered from 1. Number 0 is the world, which never moves.
  let room = 0
  let X!: Float64Array, Y!: Float64Array, startX!: Float64Array, startY!: Float64Array, C!: Float64Array, S!: Float64Array, angle!: Float64Array
  let VX!: Float64Array, VY!: Float64Array, W!: Float64Array, light!: Float64Array, easy!: Float64Array
  let left!: Float64Array, right!: Float64Array, top!: Float64Array, bottom!: Float64Array, size!: Float64Array, inner!: Float64Array
  let midX!: Float64Array, midY!: Float64Array
  let order = new Int32Array(0), round!: Uint8Array, rows!: Int32Array
  const corners = { x: new Float64Array(0), y: new Float64Array(0), nx: new Float64Array(0), ny: new Float64Array(0), count: new Uint8Array(0) }
  const number = new Map<number, number>()

  // Places where bodies touch, now and in the last step.
  let points = new Float64Array(WIDE * 256), A = new Int32Array(256), B = new Int32Array(256), ids = new Int32Array(256), count = 0
  let oldPush = new Float64Array(256), oldGrip = new Float64Array(256), oldIds = new Int32Array(256), oldNormals = new Float64Array(512)
  /** Of a pair: where its places begin, times 4, plus how many there are. */
  let pairs = new Map<number, number>(), last = new Map<number, number>()
  /** Where a round body touches a hill or a map. While it rolls, that is another piece of it all the time. */
  let rolls = new Map<number, number>(), rolled = new Map<number, number>()
  // Pairs to tell about: rows of both, their first place and how many, and whether they touch already.
  let told = new Float64Array(6 * 64), tells = 0
  const joints = new Map<number, Row>()
  const joined = new Set<number>()
  const gone: Row[] = []
  let stamp = 0
  const edge: Edge = { x0: 0, y0: 0, x1: 0, y1: 0, x2: 0, y2: 0, x3: 0, y3: 0, before: false, after: false }

  const grow = (n: number) => {
    if (room > n) return
    room = Math.max(64, n * 2)
    const make = () => new Float64Array(room)
    X = make(); Y = make(); startX = make(); startY = make(); C = make(); S = make(); angle = make()
    VX = make(); VY = make(); W = make(); light = make(); easy = make()
    left = make(); right = make(); top = make(); bottom = make(); size = make(); inner = make(); midX = make(); midY = make()
    round = new Uint8Array(room); rows = new Int32Array(room)
    corners.x = new Float64Array(room * CORNERS); corners.y = new Float64Array(room * CORNERS)
    corners.nx = new Float64Array(room * CORNERS); corners.ny = new Float64Array(room * CORNERS)
    corners.count = new Uint8Array(room)
  }

  // For a spring with this many swings per second: how hard it corrects, and how soft that makes it.
  let rate = 0, firm = 1, loose = 0
  const soften = (swings: number, damping: number, h: number) => {
    if (!(swings > 0)) { rate = 0; firm = 1; loose = 0; return }
    const w = 2 * Math.PI * swings, a = 2 * damping + h * w, b = h * w * a
    loose = 1 / (1 + b); firm = b * loose; rate = w / a
  }

  return (world, dt, note, broken) => {
    const { entities, count: bodies } = world.query([Transform, Body])
    if (!bodies) return
    const t = world.store(Transform), body = world.store(Body)
    const { mass, friction, bounce, sensor, oneWay, layer, hits, shock } = body
    const { level } = t
    const h = dt / substeps
    grow(bodies + 1)
    stamp++
    number.clear()
    C[0] = 1; S[0] = 0; round[0] = 0; X[0] = Y[0] = VX[0] = VY[0] = W[0] = light[0] = easy[0] = 0; rows[0] = -1

    /** Corners of a body where it is now, and the area it covers. */
    const shape = (k: number) => {
      const e = rows[k], x = X[k], y = Y[k], c = C[k], s = S[k]
      if (round[k]) {
        const px = x - midX[k] * c + midY[k] * s, py = y - midX[k] * s - midY[k] * c, r = size[k]
        // The middle of a circle, where others look for their corners.
        corners.x[k * CORNERS] = px; corners.y[k * CORNERS] = py
        left[k] = px - r; right[k] = px + r; top[k] = py - r; bottom[k] = py + r
        return
      }
      const o = k * CORNERS, own = body.points[e], cx = x - midX[k] * c + midY[k] * s, cy = y - midX[k] * s - midY[k] * c
      if (own) {
        const f = outlineOf(own)
        corners.count[k] = f.count
        for (let i = 0; i < f.count; i++) {
          corners.x[o + i] = cx + f.x[i] * c - f.y[i] * s; corners.y[o + i] = cy + f.x[i] * s + f.y[i] * c
          corners.nx[o + i] = f.nx[i] * c - f.ny[i] * s; corners.ny[o + i] = f.nx[i] * s + f.ny[i] * c
        }
      } else {
        const hx = body.width[e] / 2, hy = body.height[e] / 2
        corners.count[k] = 4
        for (let i = 0; i < 4; i++) {
          const px = i === 1 || i === 2 ? hx : -hx, py = i > 1 ? hy : -hy
          const nx = i === 1 ? 1 : i === 3 ? -1 : 0, ny = i === 0 ? -1 : i === 2 ? 1 : 0
          corners.x[o + i] = cx + px * c - py * s; corners.y[o + i] = cy + px * s + py * c
          corners.nx[o + i] = nx * c - ny * s; corners.ny[o + i] = nx * s + ny * c
        }
      }
      let l = Infinity, r = -Infinity, u = Infinity, d = -Infinity
      for (let i = o; i < o + corners.count[k]; i++) {
        const px = corners.x[i], py = corners.y[i]
        if (px < l) l = px
        if (px > r) r = px
        if (py < u) u = py
        if (py > d) d = py
      }
      left[k] = l; right[k] = r; top[k] = u; bottom[k] = d
    }

    for (let i = 0; i < bodies; i++) {
      const k = i + 1, e = entities[i]
      rows[k] = e
      number.set(e, k)
      const own = body.points[e], box = body.width[e] > 0 && body.height[e] > 0
      const { inertia, middleX, middleY } = formOf(world, e)
      round[k] = own || box ? 0 : 1
      size[k] = own ? outlineOf(own).outer : box ? Math.hypot(body.width[e], body.height[e]) / 2 : body.radius[e]
      inner[k] = own ? outlineOf(own).inner : box ? Math.min(body.width[e], body.height[e]) / 2 : body.radius[e]
      midX[k] = middleX; midY[k] = middleY
      angle[k] = body.turns[e] ? t.rotation[e] : 0
      C[k] = body.turns[e] ? Math.cos(angle[k]) : 1; S[k] = body.turns[e] ? Math.sin(angle[k]) : 0
      X[k] = startX[k] = t.x[e] + middleX * C[k] - middleY * S[k]
      Y[k] = startY[k] = t.y[e] + middleX * S[k] + middleY * C[k]
      VX[k] = body.vx[e]; VY[k] = body.vy[e]; W[k] = body.turns[e] ? body.spin[e] : 0
      light[k] = mass[e] > 0 ? 1 / mass[e] : 0
      easy[k] = inertia > 0 ? light[k] / inertia : 0
      shock[e] = 0
      shape(k)
    }

    // --- Joints: who hangs on whom?
    joined.clear()
    const pairKey = (a: number, b: number) => (a < b ? a * world.capacity + b : b * world.capacity + a)
    for (let kind = 0; kind < JOINTS.length; kind++) {
      const type = JOINTS[kind], list = world.query([type])
      const j = world.store(type as typeof Hinge)
      for (let i = 0; i < list.count; i++) {
        const e = list.entities[i], from = j.from[e], to = j.to[e]
        const key = e * 8 + kind
        let row = joints.get(key)
        const own = from ? (from.alive ? from.index : -1) : e
        const a = number.get(own) ?? 0, b = to?.alive ? number.get(to.index) ?? 0 : 0
        // One side is gone, so it lets go.
        if (!a || (to && !b)) {
          if (from ? !from.alive : false) gone.push(row ?? blank(kind, e, world.generation(e)))
          else if (to && !to.alive) gone.push(row ?? blank(kind, e, world.generation(e)))
          continue
        }
        if (!row || row.generation !== world.generation(e)) joints.set(key, (row = blank(kind, e, world.generation(e))))
        row.seen = stamp
        if (row.a !== a || row.b !== b) { row.a = a; row.b = b }
        const ax = j.x[e] - midX[a], ay = j.y[e] - midY[a]
        row.ax = ax * C[a] - ay * S[a]; row.ay = ax * S[a] + ay * C[a]
        const px = X[a] + row.ax, py = Y[a] + row.ay
        if (Number.isNaN(j.toX[e]) || Number.isNaN(j.toY[e])) {
          const dx = px - X[b], dy = py - Y[b]
          const x = dx * C[b] + dy * S[b] + (b ? midX[b] : 0), y = -dx * S[b] + dy * C[b] + (b ? midY[b] : 0)
          if (Number.isNaN(j.toX[e])) j.toX[e] = x
          if (Number.isNaN(j.toY[e])) j.toY[e] = y
        }
        const bx = j.toX[e] - (b ? midX[b] : 0), by = j.toY[e] - (b ? midY[b] : 0)
        row.bx = bx * C[b] - by * S[b]; row.by = bx * S[b] + by * C[b]
        const type2 = type as unknown
        if ((type2 === Hinge || type2 === Weld || type2 === Slider) && Number.isNaN(j.rest[e])) j.rest[e] = angle[a] - angle[b]
        if (type2 === Gear) { const g = world.store(Gear); if (Number.isNaN(g.rest[e])) g.rest[e] = angle[a] + g.ratio[e] * angle[b] }
        if (type2 === Pulley) {
          const p = world.store(Pulley)
          if (Number.isNaN(p.length[e])) p.length[e] = Math.hypot(px - p.rollX[e], py - p.rollY[e]) + p.ratio[e] * Math.hypot(X[b] + row.bx - p.toRollX[e], Y[b] + row.by - p.toRollY[e])
        }
        if (type2 === Rope || type2 === Spring) {
          const r = world.store(Rope)
          if (Number.isNaN(r.length[e])) r.length[e] = Math.hypot(X[b] + row.bx - px, Y[b] + row.by - py)
        }
        if (to && !j.collide[e]) joined.add(pairKey(own, to.index))
      }
    }
    for (const row of gone) { joints.delete(row.entity * 8 + row.kind); world.remove(row.entity, JOINTS[row.kind]) }
    gone.length = 0
    for (const [key, row] of joints) if (row.seen !== stamp) joints.delete(key)

    // --- Who touches whom?
    const spare = pairs; pairs = last; last = spare
    pairs.clear()
    const others = rolls; rolls = rolled; rolled = others
    rolls.clear()
    if (oldPush.length < A.length) { oldPush = new Float64Array(A.length); oldGrip = new Float64Array(A.length); oldIds = new Int32Array(A.length); oldNormals = new Float64Array(A.length * 2) }
    for (let i = 0; i < count; i++) { oldPush[i] = points[i * WIDE + PUSH]; oldGrip[i] = points[i * WIDE + GRIP]; oldIds[i] = ids[i]; oldNormals[i * 2] = points[i * WIDE + NX]; oldNormals[i * 2 + 1] = points[i * WIDE + NY] }
    count = 0
    tells = 0
    const rest = 4 * Math.hypot(gravity.x, gravity.y) * h + 1
    /** So far two things can come closer in a step. More than their own size would make them hit what they only pass. */
    const reachOf = (a: number, b: number) => {
      const speed = Math.hypot(VX[a] - VX[b], VY[a] - VY[b]) + Math.abs(W[a]) * size[a] + Math.abs(W[b]) * size[b]
      return Math.max(0.5, Math.min(speed * dt * 1.5, inner[a], b ? inner[b] : Infinity))
    }

    const tell = (a: number, b: number, first: number, n: number) => {
      if (tells * 6 + 6 > told.length) { const more = new Float64Array(told.length * 2); more.set(told); told = more }
      const o = tells++ * 6
      told[o] = a; told[o + 1] = b; told[o + 2] = first; told[o + 3] = n; told[o + 4] = touch.nx; told[o + 5] = touch.ny
    }
    /** Remember what `touch` has. `other` is the row of the second one, which can be a map. */
    const keep = (a: number, b: number, other: number, key: number, grip: number, jump: number, ghost: boolean, base = 0) => {
      let near = Infinity
      for (let i = 0; i < touch.count; i++) near = Math.min(near, touch.gap[i])
      if (ghost) { if (note && near < TOUCH) tell(rows[a], other, -1, 0); return }
      const old = last.get(key), first = count
      for (let i = 0; i < touch.count; i++) {
        if (count === A.length) {
          const size = count * 2, p = new Float64Array(size * WIDE), a2 = new Int32Array(size), b2 = new Int32Array(size), i2 = new Int32Array(size)
          p.set(points); a2.set(A); b2.set(B); i2.set(ids)
          points = p; A = a2; B = b2; ids = i2
        }
        const q = count * WIDE, nx = touch.nx, ny = touch.ny
        const ax = touch.x[i] - X[a], ay = touch.y[i] - Y[a], bx = b ? touch.x[i] - X[b] : 0, by = b ? touch.y[i] - Y[b] : 0
        A[count] = a; B[count] = b; ids[count] = touch.id[i]
        points[q + NX] = nx; points[q + NY] = ny
        points[q + AX] = ax; points[q + AY] = ay; points[q + BX] = bx; points[q + BY] = by
        points[q + GAP] = touch.gap[i]
        const m = light[a] + light[b]
        const na = ax * ny - ay * nx, nb = bx * ny - by * nx, ta = ax * nx + ay * ny, tb = bx * nx + by * ny
        points[q + MASS] = 1 / (m + easy[a] * na * na + easy[b] * nb * nb)
        points[q + SLIDE] = 1 / (m + easy[a] * ta * ta + easy[b] * tb * tb)
        points[q + SPEED] = (VX[b] - W[b] * by - VX[a] + W[a] * ay) * nx + (VY[b] + W[b] * bx - VY[a] - W[a] * ax) * ny
        points[q + FRICTION] = grip; points[q + BOUNCE] = jump
        points[q + PUSH] = points[q + GRIP] = points[q + TOTAL] = 0
        if (old !== undefined) {
          const from = old >> 2, n = old & 3
          for (let j = from; j < from + n; j++) if (oldIds[j] === ids[count]) { points[q + PUSH] = oldPush[j]; points[q + GRIP] = oldGrip[j]; break }
        }
        if (base && round[a]) {
          // From the piece before, if it leans about the same way.
          const j = old === undefined ? rolled.get(base) : undefined
          if (j !== undefined && oldNormals[j * 2] * nx + oldNormals[j * 2 + 1] * ny > 0.8) { points[q + PUSH] = oldPush[j]; points[q + GRIP] = oldGrip[j]; oldPush[j] = oldGrip[j] = 0 }
          rolls.set(base, count)
        }
        count++
      }
      pairs.set(key, first * 4 + touch.count)
      tell(rows[a], other, first, touch.count)
    }
    /** May something that goes one way hold it? Only what comes from above, or what it held before. */
    const holds = (a: number, b: number, key: number, up: boolean): boolean => {
      if (last.has(key)) return true
      if (!up) return false
      let near = Infinity
      for (let i = 0; i < touch.count; i++) near = Math.min(near, touch.gap[i])
      return near >= -0.5 && VY[a] >= VY[b]
    }

    const pair = (a: number, b: number) => {
      const ea = rows[a], eb = rows[b]
      if (light[a] + light[b] === 0 && !note) return
      if (!(hits[ea] & layer[eb]) || !(hits[eb] & layer[ea]) || level[ea] !== level[eb]) return
      if (joined.size && joined.has(pairKey(ea, eb))) return
      // Always the same way around, whatever the order they come in.
      if (ea > eb) { const k = a; a = b; b = k }
      const reach = reachOf(a, b)
      if (left[a] > right[b] + reach || left[b] > right[a] + reach || top[a] > bottom[b] + reach || top[b] > bottom[a] + reach) return
      if (round[a] && round[b]) circles(corners.x[a * CORNERS], corners.y[a * CORNERS], size[a], corners.x[b * CORNERS], corners.y[b * CORNERS], size[b], reach)
      else if (round[b]) shapeCircle(corners, a, corners.x[b * CORNERS], corners.y[b * CORNERS], size[b], reach)
      else if (round[a]) {
        shapeCircle(corners, b, corners.x[a * CORNERS], corners.y[a * CORNERS], size[a], reach)
        touch.nx = -touch.nx; touch.ny = -touch.ny
      } else shapes(corners, a, b, reach)
      if (!touch.count) return
      const ra = rows[a], rb = rows[b], key = (ra * world.capacity + rb) * 1048576
      if (oneWay[rb] && !holds(a, b, key, touch.ny > 0.5)) return
      if (oneWay[ra] && !holds(b, a, key, touch.ny < -0.5)) return
      keep(a, b, rb, key, Math.sqrt(friction[ra] * friction[rb]), Math.max(bounce[ra], bounce[rb]), light[a] + light[b] === 0 || sensor[ra] === 1 || sensor[rb] === 1)
    }

    // Sorted from left to right, which changes little between two steps.
    if (order.length !== bodies) order = Int32Array.from({ length: bodies }, (_, i) => i + 1).sort((a, b) => left[a] - left[b])
    for (let i = 1; i < bodies; i++) {
      const k = order[i], at = left[k]
      let j = i - 1
      while (j >= 0 && left[order[j]] > at) { order[j + 1] = order[j]; j-- }
      order[j + 1] = k
    }
    for (let i = 0; i < bodies; i++) {
      // `reachOf` is never more than this.
      const a = order[i], reach = Math.max(0.5, inner[a]), end = right[a] + reach
      for (let j = i + 1; j < bodies; j++) {
        const b = order[j]
        if (left[b] > end) break
        if (top[a] > bottom[b] + reach || top[b] > bottom[a] + reach) continue
        pair(a, b)
      }
    }

    // --- Hills and tiles.
    const hills = world.query([Transform, Ground]), hill = world.store(Ground)
    const maps = world.query([Transform, Tiles]), tiles = world.store(Tiles)
    const against = (k: number, reach: number) => {
      if (round[k]) circleEdge(corners.x[k * CORNERS], corners.y[k * CORNERS], size[k], edge, reach)
      else shapeEdge(corners, k, X[k], Y[k], edge, reach)
    }
    const readSide = (sides: Float64Array, o: number, x: number, y: number, w: number, tall: number) => {
      edge.x0 = x + sides[o] * w; edge.y0 = y + sides[o + 1] * tall; edge.x1 = x + sides[o + 2] * w; edge.y1 = y + sides[o + 3] * tall
      edge.x2 = x + sides[o + 4] * w; edge.y2 = y + sides[o + 5] * tall; edge.x3 = x + sides[o + 6] * w; edge.y3 = y + sides[o + 7] * tall
      edge.before = sides[o + 8] === 1; edge.after = sides[o + 9] === 1
    }
    for (let i = 0; i < hills.count; i++) {
      const g = hills.entities[i], list = hill.points[g], gx = t.x[g], gy = t.y[g], slip = hill.friction[g]
      if (list.length < 4) continue
      const pieces = piecesOf(list, hill.closed[g] === 1)
      for (let k = 1; k <= bodies; k++) {
        const e = rows[k]
        if ((light[k] === 0 && !note) || level[g] !== level[e] || !(hits[e] & hill.layer[g])) continue
        const reach = reachOf(k, 0), key = (e * world.capacity + g) * 1048576
        pieces.each(left[k] - reach - gx, top[k] - reach - gy, right[k] + reach - gx, bottom[k] + reach - gy, (n) => {
          pieces.read(n, gx, gy, edge)
          against(k, reach)
          if (touch.count) keep(k, 0, g, key + n, friction[e] * slip, bounce[e], light[k] === 0 || sensor[e] === 1, key + 1048575)
        })
      }
    }
    for (let i = 0; i < maps.count; i++) {
      const m = maps.entities[i], map = tiles.map[m]
      if (!map) continue
      const w = map.tileWidth * t.scale[m], tall = map.tileHeight * t.scale[m], mx = t.x[m], my = t.y[m]
      for (let k = 1; k <= bodies; k++) {
        const e = rows[k]
        if ((light[k] === 0 && !note) || level[m] !== level[e] || !(hits[e] & tiles.layer[m])) continue
        const reach = reachOf(k, 0), key = (e * world.capacity + m) * 1048576
        const c1 = Math.min(map.columns - 1, Math.floor((right[k] + reach - mx) / w)), r1 = Math.min(map.rows - 1, Math.floor((bottom[k] + reach - my) / tall))
        for (let r = Math.max(0, Math.floor((top[k] - reach - my) / tall)); r <= r1; r++) for (let c = Math.max(0, Math.floor((left[k] - reach - mx) / w)); c <= c1; c++) {
          const sides = sidesOf(map, c, r)
          for (let o = 0; o < sides.length; o += SIDE) {
            readSide(sides, o, mx, my, w, tall)
            against(k, reach)
            if (!touch.count) continue
            const own = key + ((r * map.columns + c) * 4 + o / SIDE) % 1048576
            if (sides[o + 10] && !holds(k, 0, own, touch.ny > 0.5)) continue
            keep(k, 0, m, own, friction[e], bounce[e], light[k] === 0 || sensor[e] === 1, key + 1048575)
          }
        }
      }
    }

    // --- Walls of the scene.
    const walls = typeof options.bounds === 'function' ? options.bounds() : options.bounds
    if (walls) for (let k = 1; k <= bodies; k++) {
      const e = rows[k]
      if (light[k] === 0 || sensor[e]) continue
      const reach = reachOf(k, 0), key = (e * world.capacity + e) * 1048576
      for (let side = 0; side < 4; side++) {
        const nx = side === 0 ? -1 : side === 1 ? 1 : 0, ny = side === 2 ? -1 : side === 3 ? 1 : 0
        const at = side === 0 ? -walls.left : side === 1 ? walls.right : side === 2 ? -walls.top : walls.bottom
        const far = at - (side === 0 ? -left[k] : side === 1 ? right[k] : side === 2 ? -top[k] : bottom[k])
        if (far > reach) continue
        touch.count = 0; touch.nx = nx; touch.ny = ny
        if (round[k]) {
          touch.count = 1; touch.gap[0] = far; touch.id[0] = 0
          touch.x[0] = corners.x[k * CORNERS] + nx * size[k]; touch.y[0] = corners.y[k * CORNERS] + ny * size[k]
        } else {
          // The two corners that are nearest.
          let one = -1, two = -1, d1 = Infinity, d2 = Infinity
          for (let i = 0; i < corners.count[k]; i++) {
            const d = at - corners.x[k * CORNERS + i] * nx - corners.y[k * CORNERS + i] * ny
            if (d < d1) { two = one; d2 = d1; one = i; d1 = d } else if (d < d2) { two = i; d2 = d }
          }
          for (let j = 0; j < 2; j++) {
            const i = j ? two : one, d = j ? d2 : d1
            if (i < 0 || d > reach) continue
            const n = touch.count++
            touch.x[n] = corners.x[k * CORNERS + i]; touch.y[n] = corners.y[k * CORNERS + i]; touch.gap[n] = d; touch.id[n] = i
          }
        }
        keep(k, 0, -1, key + side, friction[e], bounce[e], false)
      }
    }

    // --- Move, a bit at a time.
    /** An impulse at a point of two bodies, forwards on b and backwards on a. */
    const hit = (a: number, b: number, ax: number, ay: number, bx: number, by: number, x: number, y: number) => {
      VX[a] -= x * light[a]; VY[a] -= y * light[a]; W[a] -= (ax * y - ay * x) * easy[a]
      VX[b] += x * light[b]; VY[b] += y * light[b]; W[b] += (bx * y - by * x) * easy[b]
    }
    const contactSwings = Math.min(CONTACT, 0.25 / h), jointSwings = Math.min(JOINT, 0.25 / h)

    // From here on, C and S count from the start of the step. The points of contacts and joints are turned with them.
    for (let k = 0; k <= bodies; k++) { C[k] = 1; S[k] = 0 }

    const contacts = (soft: boolean) => {
      soften(contactSwings, 10, h)
      const contactRate = rate, contactFirm = firm, contactLoose = loose
      soften(contactSwings * 2, 10, h)
      const wallRate = rate, wallFirm = firm, wallLoose = loose
      for (let i = 0; i < count; i++) {
        const q = i * WIDE, a = A[i], b = B[i], nx = points[q + NX], ny = points[q + NY]
        const ax0 = points[q + AX], ay0 = points[q + AY], bx0 = points[q + BX], by0 = points[q + BY]
        // How far apart they are now, with the points moved along with their bodies.
        // Not with round ones: they touch with another place of theirs when they turn, but it is where this one was.
        let ax = ax0, ay = ay0, bx = bx0, by = by0
        if (!round[a]) { ax = ax0 * C[a] - ay0 * S[a]; ay = ax0 * S[a] + ay0 * C[a] }
        if (!round[b]) { bx = bx0 * C[b] - by0 * S[b]; by = bx0 * S[b] + by0 * C[b] }
        const gap = points[q + GAP] + ((X[b] - startX[b]) - (X[a] - startX[a]) + (bx - bx0) - (ax - ax0)) * nx + ((Y[b] - startY[b]) - (Y[a] - startY[a]) + (by - by0) - (ay - ay0)) * ny
        let bias = 0, f = 1, l = 0
        if (gap > 0) bias = gap / h
        else if (soft) {
          const still = light[a] === 0 || light[b] === 0
          bias = Math.max((still ? wallRate : contactRate) * Math.min(0, gap + SLOP), -MAX_PUSH)
          f = still ? wallFirm : contactFirm; l = still ? wallLoose : contactLoose
        }
        const before = points[q + PUSH]
        const speed = (VX[b] - W[b] * by0 - VX[a] + W[a] * ay0) * nx + (VY[b] + W[b] * bx0 - VY[a] - W[a] * ax0) * ny
        const now = Math.max(0, before - points[q + MASS] * f * (speed + bias) - l * before)
        points[q + PUSH] = now
        let d = now - before
        hit(a, b, ax0, ay0, bx0, by0, nx * d, ny * d)
        // The harder they are pressed together, the more it holds.
        const most = points[q + FRICTION] * now, grip = points[q + GRIP]
        if (most <= 0 && grip === 0) continue
        const tx = -ny, ty = nx
        const slide = (VX[b] - W[b] * by0 - VX[a] + W[a] * ay0) * tx + (VY[b] + W[b] * bx0 - VY[a] - W[a] * ax0) * ty
        const held = Math.max(-most, Math.min(most, grip - points[q + SLIDE] * slide))
        points[q + GRIP] = held
        d = held - grip
        hit(a, b, ax0, ay0, bx0, by0, tx * d, ty * d)
      }
    }

    const hinge = world.store(Hinge), wheel = world.store(Wheel), rope = world.store(Rope), spring = world.store(Spring), weld = world.store(Weld)
    const slider = world.store(Slider), pulley = world.store(Pulley), gear = world.store(Gear)
    /** Two directions at once: brings the points of both together. */
    const pin = (r: Row, ax: number, ay: number, bx: number, by: number, dx: number, dy: number) => {
      const { a, b } = r, m = light[a] + light[b], ia = easy[a], ib = easy[b]
      const xx = m + ay * ay * ia + by * by * ib, xy = -ax * ay * ia - bx * by * ib, yy = m + ax * ax * ia + bx * bx * ib
      const vx = VX[b] - W[b] * by - VX[a] + W[a] * ay + rate * dx, vy = VY[b] + W[b] * bx - VY[a] - W[a] * ax + rate * dy
      const det = xx * yy - xy * xy, k = det > 0 ? 1 / det : 0
      const x = -firm * k * (yy * vx - xy * vy) - loose * r.px, y = -firm * k * (xx * vy - xy * vx) - loose * r.py
      r.px += x; r.py += y
      hit(a, b, ax, ay, bx, by, x, y)
    }
    const solve = (r: Row, soft: boolean, warm: boolean) => {
      const { a, b, entity: e } = r
      const ax = r.ax * C[a] - r.ay * S[a], ay = r.ax * S[a] + r.ay * C[a], bx = r.bx * C[b] - r.by * S[b], by = r.bx * S[b] + r.by * C[b]
      const dx = X[b] + bx - X[a] - ax, dy = Y[b] + by - Y[a] - ay
      const ia = easy[a], ib = easy[b], turn = ia + ib > 0 ? 1 / (ia + ib) : 0
      const jointSoft = () => { if (soft) soften(jointSwings, 2, h); else { rate = 0; firm = 1; loose = 0 } }
      if (r.kind === 0 || r.kind === 4) {
        if (warm) {
          hit(a, b, ax, ay, bx, by, r.px, r.py)
          const all = r.motor + r.low - r.high + r.angle
          W[a] += all * ia; W[b] -= all * ib
          return
        }
        if (r.kind === 4) {
          jointSoft()
          const off = angle[a] - angle[b] - weld.rest[e]
          const d = -firm * turn * (W[a] - W[b] + rate * off) - loose * r.angle
          r.angle += d; W[a] += d * ia; W[b] -= d * ib
        } else {
          if (hinge.torque[e] > 0) {
            const most = hinge.torque[e] * h, old = r.motor
            r.motor = Math.max(-most, Math.min(most, old - turn * (W[a] - W[b] - hinge.speed[e])))
            const d = r.motor - old
            W[a] += d * ia; W[b] -= d * ib
          } else r.motor = 0
          const now = angle[a] - angle[b] - hinge.rest[e]
          const limit = (gap: number, old: number, way: number): number => {
            let bias = 0
            jointSoft()
            if (gap > 0) { bias = gap / h; firm = 1; loose = 0 } else bias = rate * gap
            const next = Math.max(0, old - firm * turn * ((W[a] - W[b]) * way + bias) - loose * old)
            const d = (next - old) * way
            W[a] += d * ia; W[b] -= d * ib
            return next
          }
          r.low = hinge.min[e] > -Infinity ? limit(now - hinge.min[e], r.low, 1) : 0
          r.high = hinge.max[e] < Infinity ? limit(hinge.max[e] - now, r.high, -1) : 0
        }
        jointSoft()
        pin(r, ax, ay, bx, by, dx, dy)
        return
      }
      if (r.kind === 1) {
        // The way of the spring turns with the other body. `s` is how far the wheel is down it.
        const way = angle[b] + wheel.angle[e], ux = -Math.sin(way), uy = Math.cos(way), px = uy, py = -ux
        const s = -(dx * ux + dy * uy), off = -(dx * px + dy * py)
        // On the other body, the force works where the wheel is.
        const ox = bx - dx, oy = by - dy
        const m = light[a] + light[b]
        const ua = ax * uy - ay * ux, ub = ox * uy - oy * ux, pa = ax * py - ay * px, pb = ox * py - oy * px
        const alongMass = 1 / (m + ia * ua * ua + ib * ub * ub), sideMass = 1 / (m + ia * pa * pa + ib * pb * pb)
        const give = (x: number, y: number, amount: number) => hit(b, a, ox, oy, ax, ay, x * amount, y * amount)
        if (warm) {
          give(ux, uy, r.angle + r.low - r.high)
          give(px, py, r.px)
          W[a] += r.motor * ia; W[b] -= r.motor * ib
          return
        }
        if (wheel.force[e] > 0) {
          const most = wheel.force[e] * size[a] * h, old = r.motor
          r.motor = Math.max(-most, Math.min(most, old - turn * (W[a] - W[b] - wheel.speed[e])))
          const d = r.motor - old
          W[a] += d * ia; W[b] -= d * ib
        } else r.motor = 0
        const along = () => (VX[a] - W[a] * ay - VX[b] + W[b] * oy) * ux + (VY[a] + W[a] * ax - VY[b] - W[b] * ox) * uy
        // The spring is soft on purpose, so it is the same with and without `soft`.
        soften(wheel.bounce[e], wheel.damping[e], h)
        let d = -firm * alongMass * (along() + rate * s) - loose * r.angle
        r.angle += d
        give(ux, uy, d)
        const limit = (gap: number, old: number, sign: number): number => {
          let bias = 0
          jointSoft()
          if (gap > 0) { bias = gap / h; firm = 1; loose = 0 } else bias = rate * gap
          const next = Math.max(0, old - firm * alongMass * (along() * sign + bias) - loose * old)
          give(ux, uy, (next - old) * sign)
          return next
        }
        r.low = limit(s + wheel.travel[e], r.low, 1)
        r.high = limit(wheel.travel[e] - s, r.high, -1)
        jointSoft()
        const aside = (VX[a] - W[a] * ay - VX[b] + W[b] * oy) * px + (VY[a] + W[a] * ax - VY[b] - W[b] * ox) * py
        d = -firm * sideMass * (aside + rate * off) - loose * r.px
        r.px += d
        give(px, py, d)
        return
      }
      if (r.kind === 5) {
        // Like a wheel without its spring, along the line instead of down, and it cannot turn.
        const way = angle[b] + slider.angle[e], ux = Math.cos(way), uy = Math.sin(way), px = -uy, py = ux
        const s = -(dx * ux + dy * uy), off = -(dx * px + dy * py), ox = bx - dx, oy = by - dy
        const m = light[a] + light[b]
        const ua = ax * uy - ay * ux, ub = ox * uy - oy * ux, pa = ax * py - ay * px, pb = ox * py - oy * px
        const alongMass = 1 / (m + ia * ua * ua + ib * ub * ub), sideMass = 1 / (m + ia * pa * pa + ib * pb * pb)
        const give = (x: number, y: number, amount: number) => hit(b, a, ox, oy, ax, ay, x * amount, y * amount)
        if (warm) {
          give(ux, uy, r.motor + r.low - r.high)
          give(px, py, r.px)
          W[a] += r.angle * ia; W[b] -= r.angle * ib
          return
        }
        const along = () => (VX[a] - W[a] * ay - VX[b] + W[b] * oy) * ux + (VY[a] + W[a] * ax - VY[b] - W[b] * ox) * uy
        if (slider.force[e] > 0) {
          const most = slider.force[e] * h, old = r.motor
          r.motor = Math.max(-most, Math.min(most, old - alongMass * (along() - slider.speed[e])))
          give(ux, uy, r.motor - old)
        } else r.motor = 0
        const limit = (gap: number, old: number, sign: number): number => {
          let bias = 0
          jointSoft()
          if (gap > 0) { bias = gap / h; firm = 1; loose = 0 } else bias = rate * gap
          const next = Math.max(0, old - firm * alongMass * (along() * sign + bias) - loose * old)
          give(ux, uy, (next - old) * sign)
          return next
        }
        r.low = slider.min[e] > -Infinity ? limit(s - slider.min[e], r.low, 1) : 0
        r.high = slider.max[e] < Infinity ? limit(slider.max[e] - s, r.high, -1) : 0
        jointSoft()
        let d = -firm * turn * (W[a] - W[b] + rate * (angle[a] - angle[b] - slider.rest[e])) - loose * r.angle
        r.angle += d; W[a] += d * ia; W[b] -= d * ib
        const aside = (VX[a] - W[a] * ay - VX[b] + W[b] * oy) * px + (VY[a] + W[a] * ax - VY[b] - W[b] * ox) * py
        d = -firm * sideMass * (aside + rate * off) - loose * r.px
        r.px += d
        give(px, py, d)
        return
      }
      if (r.kind === 6) {
        const ratio = pulley.ratio[e]
        // From the rolls to both ends.
        const qx = X[a] + ax - pulley.rollX[e], qy = Y[a] + ay - pulley.rollY[e], wx = X[b] + bx - pulley.toRollX[e], wy = Y[b] + by - pulley.toRollY[e]
        const far = Math.hypot(qx, qy), far2 = Math.hypot(wx, wy)
        const ux = far > 1e-9 ? qx / far : 0, uy = far > 1e-9 ? qy / far : 1, vx = far2 > 1e-9 ? wx / far2 : 0, vy = far2 > 1e-9 ? wy / far2 : 1
        const ca = ax * uy - ay * ux, cb = bx * vy - by * vx
        const tug = (amount: number) => {
          VX[a] -= ux * amount * light[a]; VY[a] -= uy * amount * light[a]; W[a] -= ca * amount * ia
          VX[b] -= vx * amount * ratio * light[b]; VY[b] -= vy * amount * ratio * light[b]; W[b] -= cb * amount * ratio * ib
        }
        if (warm) { tug(r.angle); return }
        const m = 1 / (light[a] + ia * ca * ca + ratio * ratio * (light[b] + ib * cb * cb))
        const slack = pulley.length[e] - far - ratio * far2
        const speed = -(VX[a] - W[a] * ay) * ux - (VY[a] + W[a] * ax) * uy - ratio * ((VX[b] - W[b] * by) * vx + (VY[b] + W[b] * bx) * vy)
        let bias: number
        jointSoft()
        if (slack > 0) { bias = slack / h; firm = 1; loose = 0 } else bias = rate * slack
        const next = Math.max(0, r.angle - firm * m * (speed + bias) - loose * r.angle)
        tug(next - r.angle)
        r.angle = next
        return
      }
      if (r.kind === 7) {
        const ratio = gear.ratio[e], m = ia + ratio * ratio * ib
        if (m === 0) return
        if (warm) { W[a] += r.angle * ia; W[b] += r.angle * ratio * ib; return }
        jointSoft()
        const d = -firm / m * (W[a] + ratio * W[b] + rate * (angle[a] + ratio * angle[b] - gear.rest[e])) - loose * r.angle
        r.angle += d
        W[a] += d * ia; W[b] += d * ratio * ib
        return
      }
      const long = r.kind === 2 ? rope.length[e] : spring.length[e]
      if (r.kind === 3) soften(spring.bounce[e], spring.damping[e], h)
      if (r.kind === 3 && long === 0) {
        if (warm) hit(a, b, ax, ay, bx, by, r.px, r.py)
        else pin(r, ax, ay, bx, by, dx, dy)
        return
      }
      const far = Math.hypot(dx, dy)
      const ux = far > 1e-9 ? dx / far : 0, uy = far > 1e-9 ? dy / far : 1
      if (warm) { hit(a, b, ax, ay, bx, by, ux * r.angle, uy * r.angle); return }
      const ca = ax * uy - ay * ux, cb = bx * uy - by * ux
      const m = 1 / (light[a] + light[b] + ia * ca * ca + ib * cb * cb)
      const speed = (VX[b] - W[b] * by - VX[a] + W[a] * ay) * ux + (VY[b] + W[b] * bx - VY[a] - W[a] * ax) * uy
      let next: number
      if (r.kind === 3) next = r.angle - firm * m * (speed + rate * (far - long)) - loose * r.angle
      else {
        let bias: number
        jointSoft()
        if (far < long) { bias = (far - long) / h; firm = 1; loose = 0 } else bias = rate * (far - long)
        next = Math.min(0, r.angle - firm * m * (speed + bias) - loose * r.angle)
      }
      const d = next - r.angle
      r.angle = next
      hit(a, b, ax, ay, bx, by, ux * d, uy * d)
    }

    for (let step = 0; step < substeps; step++) {
      for (let k = 1; k <= bodies; k++) if (light[k] > 0) {
        const pull = body.gravity[rows[k]] * h
        VX[k] += gravity.x * pull
        VY[k] += gravity.y * pull
      }
      for (const r of joints.values()) solve(r, true, true)
      for (let i = 0; i < count; i++) {
        const q = i * WIDE, p = points[q + PUSH], g = points[q + GRIP], nx = points[q + NX], ny = points[q + NY]
        hit(A[i], B[i], points[q + AX], points[q + AY], points[q + BX], points[q + BY], nx * p - ny * g, ny * p + nx * g)
      }
      for (const r of joints.values()) solve(r, true, false)
      contacts(true)
      for (let k = 1; k <= bodies; k++) if (light[k] > 0) {
        X[k] += VX[k] * h
        Y[k] += VY[k] * h
        if (W[k] === 0 && S[k] === 0) continue
        const a = W[k] * h, c = Math.cos(a), s = Math.sin(a), old = C[k]
        angle[k] += a
        C[k] = old * c - S[k] * s
        S[k] = S[k] * c + old * s
      }
      for (const r of joints.values()) solve(r, false, false)
      contacts(false)
      for (let i = 0; i < count; i++) points[i * WIDE + TOTAL] += points[i * WIDE + PUSH]
    }

    // Bounce. Slow contacts do not, or resting piles would jitter.
    for (let i = 0; i < count; i++) {
      const q = i * WIDE
      if (points[q + SPEED] > -rest || points[q + TOTAL] === 0 || points[q + BOUNCE] === 0) continue
      const a = A[i], b = B[i], nx = points[q + NX], ny = points[q + NY], ax = points[q + AX], ay = points[q + AY], bx = points[q + BX], by = points[q + BY]
      const now = (VX[b] - W[b] * by - VX[a] + W[a] * ay) * nx + (VY[b] + W[b] * bx - VY[a] - W[a] * ax) * ny
      const old = points[q + PUSH], next = Math.max(0, old - points[q + MASS] * (now + points[q + BOUNCE] * points[q + SPEED]))
      points[q + PUSH] = next
      points[q + TOTAL] += next - old
      hit(a, b, ax, ay, bx, by, nx * (next - old), ny * (next - old))
    }

    // --- What is so fast that it could have passed something.
    for (let k = 1; k <= bodies; k++) if (light[k] > 0) {
      const dx = X[k] - startX[k], dy = Y[k] - startY[k], far = Math.hypot(dx, dy)
      if (far > inner[k]) sweep(k, dx, dy, far)
    }

    /** Goes along the way with the largest circle that fits into the body, and stops it at the first thing. */
    function sweep(k: number, dx: number, dy: number, far: number): void {
      const e = rows[k], r = inner[k], sx = startX[k], sy = startY[k]
      const x0 = Math.min(sx, sx + dx) - r, x1 = Math.max(sx, sx + dx) + r, y0 = Math.min(sy, sy + dy) - r, y1 = Math.max(sy, sy + dy) + r
      let first = 1
      const look = (stride: number, inside: (x: number, y: number) => boolean): number => {
        const n = Math.ceil(far * first / Math.max(stride, 1e-3))
        const at = (f: number) => inside(sx + dx * f, sy + dy * f)
        if (at(0)) return 1 // already there: the usual way handles that
        for (let i = 1; i <= n; i++) {
          if (!at(first * i / n)) continue
          let low = first * (i - 1) / n, high = first * i / n
          for (let j = 0; j < 8; j++) { const f = (low + high) / 2; if (at(f)) high = f; else low = f }
          return high
        }
        return 1
      }
      for (let o = 1; o <= bodies; o++) {
        const b = rows[o]
        if (o === k || left[o] > x1 || right[o] < x0 || top[o] > y1 || bottom[o] < y0) continue
        if (!(hits[e] & layer[b]) || !(hits[b] & layer[e]) || level[e] !== level[b] || oneWay[b] || oneWay[e]) continue
        if (joined.size && joined.has(pairKey(e, b))) continue
        const seen = sensor[e] === 1 || sensor[b] === 1
        if (seen && !note) continue
        const f = look((r + inner[o]) / 2, (x, y) => {
          if (round[o]) circles(x, y, r, corners.x[o * CORNERS], corners.y[o * CORNERS], size[o], 0)
          else { shapeCircle(corners, o, x, y, r, 0); touch.nx = -touch.nx; touch.ny = -touch.ny }
          return touch.count > 0
        })
        if (f >= 1) continue
        if (seen) note!(e, b, -touch.nx, -touch.ny)
        else first = f
      }
      /** Does the middle cross it, from the front? */
      const cross = (other: number) => {
        const ex = edge.x2 - edge.x1, ey = edge.y2 - edge.y1, long = Math.hypot(ex, ey)
        const nx = ey / long, ny = -ex / long
        const over = (sx - edge.x1) * nx + (sy - edge.y1) * ny, toward = -(dx * nx + dy * ny)
        if (over < 0 || toward <= 0 || over / toward > first) return
        const f = over / toward, x = sx + dx * f - edge.x1, y = sy + dy * f - edge.y1, along = (x * ex + y * ey) / long
        if (along < 0 || along > long) return
        // A little before that, or it would be on the other side.
        if (sensor[e]) note?.(e, other, nx, ny)
        else first = Math.max(0, f - r * 0.5 / toward)
      }
      for (let i = 0; i < hills.count; i++) {
        const g = hills.entities[i], list = hill.points[g], gx = t.x[g], gy = t.y[g]
        if (level[g] !== level[e] || !(hits[e] & hill.layer[g]) || list.length < 4) continue
        const pieces = piecesOf(list, hill.closed[g] === 1)
        pieces.each(x0 - gx, y0 - gy, x1 - gx, y1 - gy, (n) => { pieces.read(n, gx, gy, edge); cross(g) })
      }
      for (let i = 0; i < maps.count; i++) {
        const m = maps.entities[i], map = tiles.map[m]
        if (!map || level[m] !== level[e] || !(hits[e] & tiles.layer[m])) continue
        const w = map.tileWidth * t.scale[m], tall = map.tileHeight * t.scale[m], mx = t.x[m], my = t.y[m]
        const c1 = Math.min(map.columns - 1, Math.floor((x1 - mx) / w)), r1 = Math.min(map.rows - 1, Math.floor((y1 - my) / tall))
        for (let row = Math.max(0, Math.floor((y0 - my) / tall)); row <= r1; row++) for (let c = Math.max(0, Math.floor((x0 - mx) / w)); c <= c1; c++) {
          const sides = sidesOf(map, c, row)
          for (let o = 0; o < sides.length; o += SIDE) if (!sides[o + 10]) { readSide(sides, o, mx, my, w, tall); cross(m) }
        }
      }
      X[k] = sx + dx * first
      Y[k] = sy + dy * first
    }

    // --- Back into the world.
    for (let k = 1; k <= bodies; k++) if (light[k] > 0) {
      const e = rows[k], turns = body.turns[e] === 1, c = turns ? Math.cos(angle[k]) : 1, s = turns ? Math.sin(angle[k]) : 0
      t.x[e] = X[k] - midX[k] * c + midY[k] * s
      t.y[e] = Y[k] - midX[k] * s - midY[k] * c
      body.vx[e] = VX[k]; body.vy[e] = VY[k]
      if (turns) { t.rotation[e] = angle[k]; body.spin[e] = W[k] }
    }
    for (let i = 0; i < tells; i++) {
      const o = i * 6, a = told[o], b = told[o + 1], first = told[o + 2], n = told[o + 3]
      let all = 0, near = first < 0
      for (let j = first; j < first + n; j++) {
        all += points[j * WIDE + TOTAL]
        near ||= points[j * WIDE + GAP] < TOUCH
      }
      if (all > 0 && first >= 0) {
        shock[a] = Math.max(shock[a], all * light[A[first]])
        if (B[first]) { const other = rows[B[first]]; shock[other] = Math.max(shock[other], all * light[B[first]]) }
      }
      // From the second to the first, as everywhere else.
      if (note && b >= 0 && (near || all > 0)) note(a, b, -told[o + 4], -told[o + 5])
    }
    for (const r of joints.values()) {
      const type = JOINTS[r.kind], e = r.entity, j = world.store(type as typeof Hinge)
      r.load = Math.hypot(r.px, r.py, r.kind === 4 ? 0 : r.angle, r.kind === 1 ? r.low - r.high : r.kind === 5 ? r.motor + r.low - r.high : 0) / h
      j.load[e] = r.load
      if (r.load > j.breaks[e]) gone.push(r)
    }
    for (const r of gone) { joints.delete(r.entity * 8 + r.kind); world.remove(r.entity, JOINTS[r.kind]); broken(JOINTS[r.kind], r.entity) }
    gone.length = 0
  }

  function blank(kind: number, entity: number, generation: number): Row {
    return { kind, entity, generation, seen: 0, a: 0, b: 0, ax: 0, ay: 0, bx: 0, by: 0, px: 0, py: 0, motor: 0, low: 0, high: 0, angle: 0, load: 0 }
  }
}
