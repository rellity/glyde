// Puts an isometric picture together: what is further back comes first, floor by floor.

import { place, Body, Label, Shape, Sprite, Transform, type Place } from '../components'
import { Backdrop, drawBackdrop } from '../backdrop'
import type { Component } from '../ecs/world'
import type { Atlas } from '../gpu/atlas'
import { GLOW, KIND as QUAD, NO_CLIP, Quads, STRIDE } from '../gpu/quads'
import type { Shader } from '../gpu/shader'
import { drawMesh, Mesh } from '../mesh'
import { Drawn } from '../pen'
import type { Sheet } from '../gpu/sheet'
import { drawLine, drawTrail, Line, Trail } from '../line'
import type { Scene } from '../scene'
import { GROUND, KIND, NORTH, OBJECT, OPEN, sizeOf, lengthOf, STEP, WEST, type Land } from './land'
import { multiply, pack, pack24, Seen } from './light'
import type { Isometric } from './view'

/** Quads that can be taken one by one, in any order. */
class Loose extends Quads {
  sheets: (Sheet | null)[] = []
  shaders: (Shader | null)[] = []
  override add(...a: Parameters<Quads['add']>): void {
    const from = this.count
    super.add(...a)
    this.shaders[from] = a[15] ?? null
    this.sheets[from] = a[16] ?? null
  }
  /** Forget the last ones. */
  drop(to: number): void { this.count = to; this.sheets.length = this.shaders.length = to }
  /** The same one again, at the end. */
  repeat(i: number): void {
    const to = this.count
    this.take(this, i, this.shaders[i], this.sheets[i])
    this.shaders[to] = this.shaders[i]
    this.sheets[to] = this.sheets[i]
  }
}

/** Something that stands upright. */
interface Item {
  /** What it covers on the ground, in the world. */
  x0: number; y0: number; x1: number; y1: number
  /** What it covers in the picture. */
  left: number; top: number; right: number; bottom: number
  first: number; count: number
  /** The further front, the higher. */
  depth: number
  /** One can stand on it. */
  under: boolean
  /** By floors. */
  floor: number
  state: 0 | 1 | 2
}

/** Is `a` behind `b`, so that it has to be drawn first? */
export function behind(a: Pick<Item, 'x0' | 'y0' | 'x1' | 'y1' | 'depth' | 'under'>, b: Pick<Item, 'x0' | 'y0' | 'x1' | 'y1' | 'depth' | 'under'>): boolean {
  const e = 0.01
  const ab = a.x1 <= b.x0 + e || a.y1 <= b.y0 + e, ba = b.x1 <= a.x0 + e || b.y1 <= a.y0 + e
  if (ab !== ba) return ab
  // Inside each other.
  if (!ab && a.under !== b.under) return a.under
  return a.depth < b.depth
}

/** A house: tiles that have something above them, side by side. */
interface House { id: number; tiles: Set<number>; top: number }

const FADED = 0.3
/** How fast houses open and trees fade, in parts per second. */
const QUICK = 5
const [SHAPE, SPRITE, LABEL, LINE, TRAIL, BACKDROP] = [0, 1, 2, 3, 4, 5]
const TYPES = [Shape, Sprite, Label, Line, Trail, Backdrop]

export class Painter {
  constructor(private view: Isometric) {}
  private loose = new Loose()
  private items: Item[] = []
  private used = 0
  private time = -1

  paint(scene: Scene, out: Quads, blend: number, atlas: Atlas | null, dpr: number): boolean {
    const { world, camera, land } = scene
    const { view, loose } = this
    const bounds = camera.bounds, zoom = camera.zoom * dpr
    const { middleX, middleY } = scene.pixels(dpr)
    loose.clear()
    loose.sheets.length = loose.shaders.length = 0
    this.used = 0
    const ago = (1 - blend) / scene.stepRate
    const now = (scene.steps + blend - 1) / scene.stepRate
    // At first, everything is as it should be.
    const past = this.time < 0 ? Infinity : Math.max(0, now - this.time)
    this.time = now
    const floors = land ? land.top : 0
    let fits = true

    const middle = land?.follow?.alive ? scene.placeOf(land.follow, blend) : null
    const light = land?.lighting
    light?.update(world, past, (e) => scene.placeOf(e, blend))
    const seen = land?.sight ? world.store(Seen) : null

    // ---- what is in the world
    const body = world.store(Body)
    /** On the ground of a floor, in front of everything, or behind it. */
    const flat: { z: number; row: number; floor: number; first: number; count: number }[] = []
    const over: typeof flat = [], back: typeof flat = []
    const at = place(), foot = place()
    TYPES.forEach((type, kind) => {
      const { entities, count } = world.query([Transform, type as Component<any>])
      const z = (world.store(type as Component<any>) as unknown as { z: ArrayLike<number> }).z
      for (let i = 0; i < count; i++) {
        const e = entities[i]
        let root = e
        while (world.parents[root] >= 0) root = world.parents[root]
        const fixed = scene.isOverlay(root)
        scene.drawnAt(e, blend, at)
        const level = at.level + at.up / view.level
        const from = loose.count
        if (kind === BACKDROP) {
          drawBackdrop(loose, world, e, at, { x: camera.viewX, y: camera.viewY }, bounds, now, { zoom, middleX, middleY })
          ;(z[e] < 0 ? back : over).push({ z: z[e], row: e, floor: 0, first: from, count: loose.count - from })
          continue
        }
        const { x, y, up } = at
        if (!fixed) {
          const p = view.project(x, y, at.level, up)
          at.x = p.x; at.y = p.y
        } else { at.x += camera.viewX; at.y += camera.viewY }
        if (kind === LINE || kind === TRAIL) {
          const lay = fixed ? undefined : (k: { x: number; y: number }) => { const p = view.project(k.x, k.y, at.level, up); k.x = p.x; k.y = p.y }
          const start = fixed ? at : { ...at, x, y }
          if (kind === LINE) drawLine(loose, world, e, start, lay)
          else drawTrail(loose, world, e, start, ago, lay)
        } else if (kind === LABEL) {
          if (atlas && world.store(Label).text[e]) fits = scene.paintLabel(loose, atlas, dpr, e, at.x, at.y) && fits
        } else scene.figure(loose, e, kind, at, bounds)
        const added = loose.count - from
        const only = !fixed && seen !== null && world.has(root, Seen)
        if (only && root === e) {
          const to = land!.sees({ x, y, level: Math.floor(level + 1e-6) }) > 0.35 ? 1 : 0
          seen.much[e] += Math.max(-past * QUICK, Math.min(past * QUICK, to - seen.much[e]))
        }
        if (!added) continue
        if (!fixed && land) {
          const much = (only ? seen.much[root] : 1) * (middle && level >= Math.floor(middle.level + 1e-6) + 1 ? 1 - this.opened(land, ...tileOf(land, x, y)) : 1)
          if (much <= 0.01) { loose.drop(from); continue }
          const plain = kind === LABEL || !light!.on || loose.floats[from * STRIDE + 20] >= GLOW
          if (!plain || much < 1) {
            const tone = plain ? 0xffffffff : light!.at(x, y, Math.min(land.top, Math.floor(level + 1e-6)))
            for (let k = from; k < loose.count; k++) loose.recolor(k, (c) => fadeTo(multiply(c, tone), much))
          }
        }
        if (fixed) { over.push({ z: z[e], row: e, floor: 0, first: from, count: added }); continue }
        const floor = Math.max(0, Math.min(floors, Math.floor(level + 1e-6)))
        if (root === e && z[e] < 0) { flat.push({ z: z[e], row: e, floor, first: from, count: added }); continue }
        // Children stay with their parent, whatever is around them.
        if (root !== e) scene.drawnAt(root, blend, foot)
        const fx = root === e ? x : foot.x, fy = root === e ? y : foot.y
        const has = world.has(root, Body)
        const box = has && body.width[root] > 0 && body.height[root] > 0
        const hx = box ? body.width[root] / 2 : has ? body.radius[root] : 2, hy = box ? body.height[root] / 2 : hx
        this.item(from, added, fx - hx, fy - hy, fx + hx, fy + hy, floor, false, (fx + fy) + z[e] * 1e-4, floors, at.y + level * view.level, 0)
      }
    })

    // ---- the land
    if (land) this.uprights(land, bounds, zoom, middleX, middleY, middle, past)

    // ---- in order
    const drawers = scene.systems.filter((r) => r.draw)
    const take = (list: typeof flat) => { for (const f of list.sort((a, b) => a.z - b.z || a.row - b.row)) this.give(out, f.first, f.count) }
    take(back)
    for (let floor = 0; floor <= floors; floor++) {
      if (land) this.grounds(land, out, floor, bounds, zoom, middleX, middleY, middle)
      take(flat.filter((f) => f.floor === floor))
      for (const r of drawers) if ((r.z ?? 0) < 0 && (r.level ?? 0) === floor) r.draw!(out, bounds, ago, view)
      this.sorted(out, floor)
    }
    for (const r of drawers.filter((r) => (r.z ?? 0) >= 0).sort((a, b) => (a.z ?? 0) - (b.z ?? 0))) r.draw!(out, bounds, ago, view)
    take(over)
    // By hand, over everything.
    const pen = scene.penOn(out, blend, atlas, dpr)
    const last: { row: number; z: number; mesh: boolean }[] = []
    for (const type of [Mesh, Drawn] as Component<any>[]) {
      const { entities, count } = world.query([Transform, type])
      for (let i = 0; i < count; i++) last.push({ row: entities[i], z: world.store(type).z[entities[i]], mesh: type === Mesh })
    }
    for (const { row, mesh } of last.sort((a, b) => a.z - b.z || a.row - b.row)) {
      scene.drawnAt(row, blend, at)
      Object.assign(at, view.project(at.x, at.y, at.level, at.up))
      if (mesh) drawMesh(out, world, row, at)
      else scene.drawnWith(pen, row, at)
    }
    return scene.drawLast(pen) && fits
  }

  // ---------------------------------------------------------------- items

  /**
   * Remember quads as one thing that stands. What is higher than a floor is cut there, so that the upper part can be in front of what the lower one is behind.
   * `groundY` is where its foot would be on the lowest floor. A thing may be higher by `spare` without a cut.
   */
  private item(first: number, count: number, x0: number, y0: number, x1: number, y1: number, floor: number, under: boolean, depth: number, floors: number, groundY: number, spare: number): void {
    const f = this.loose.floats
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
    for (let i = first; i < first + count; i++) {
      const o = i * STRIDE
      if (f[o + 20] % GLOW === QUAD.line) {
        left = Math.min(left, f[o], f[o + 2]); right = Math.max(right, f[o], f[o + 2])
        top = Math.min(top, f[o + 1], f[o + 3]); bottom = Math.max(bottom, f[o + 1], f[o + 3])
        continue
      }
      const w = f[o + 6] ? f[o + 2] + f[o + 3] : f[o + 2], h = f[o + 6] ? w : f[o + 3]
      left = Math.min(left, f[o] - w); right = Math.max(right, f[o] + w)
      top = Math.min(top, f[o + 1] - h); bottom = Math.max(bottom, f[o + 1] + h)
    }
    const add = (from: number, n: number, onFloor: number, t: number, b: number) => {
      const it = (this.items[this.used] ??= {} as Item)
      this.used++
      it.x0 = x0; it.y0 = y0; it.x1 = x1; it.y1 = y1; it.left = left; it.right = right; it.top = t; it.bottom = b
      it.first = from; it.count = n; it.depth = depth; it.under = under; it.floor = onFloor; it.state = 0
    }
    const o = first * STRIDE
    const kind = f[o + 20] % GLOW
    if (count === 1 && !f[o + 6] && floor < floors && (kind === QUAD.sprite || kind === QUAD.lit)) {
      const { level } = this.view, { zoom, middleY } = this.grid
      let part = first
      for (let next = floor + 1; next <= floors; next++) {
        // Where the next floor begins, right above its foot. On a whole pixel, or there would be a line.
        const cut = (Math.round((groundY - next * level) * zoom + middleY) - middleY) / zoom
        const p = part * STRIDE, g = this.loose.floats
        const t = g[p + 1] - g[p + 3], b = g[p + 1] + g[p + 3]
        if (cut <= t + spare + 0.01) break
        if (cut >= b - 0.01) { floor = next; continue }
        const v = g[p + 9] + (g[p + 11] - g[p + 9]) * (cut - t) / (b - t)
        const upper = this.loose.count
        this.loose.repeat(part)
        const h = this.loose.floats, u = upper * STRIDE
        h[u + 1] = (t + cut) / 2; h[u + 3] = (cut - t) / 2; h[u + 11] = v
        h[p + 1] = (cut + b) / 2; h[p + 3] = (b - cut) / 2; h[p + 9] = v
        add(part, 1, next - 1, cut, b)
        bottom = cut
        part = upper
        floor = next
      }
      add(part, 1, floor, top, bottom)
      return
    }
    add(first, count, floor, top, bottom)
  }
  /** For whole pixels. */
  private grid = { zoom: 1, middleX: 0, middleY: 0 }

  private give(out: Quads, first: number, count: number): void {
    for (let i = first; i < first + count; i++) out.take(this.loose, i, this.loose.shaders[i], this.loose.sheets[i])
  }

  /** Everything that stands on one floor, from the back to the front. */
  private sorted(out: Quads, floor: number): void {
    const list: Item[] = []
    let widest = 0
    for (let i = 0; i < this.used; i++) {
      const it = this.items[i]
      if (it.floor !== floor) continue
      list.push(it)
      widest = Math.max(widest, it.right - it.left)
    }
    list.sort((a, b) => a.depth - b.depth || a.first - b.first)
    // Depth alone is not enough: next to a long wall it is wrong. Before each one comes
    // whatever is behind it and touches it in the picture. That cannot be further away than both are wide.
    const { tile, width } = this.view
    const reach = widest * 2 / width * tile + tile
    let start = 0
    const draw = (it: Item) => {
      it.state = 1
      for (let j = start; j < list.length; j++) {
        const o = list[j]
        if (o.depth > it.depth + reach) break
        if (o.state || o.left >= it.right || o.right <= it.left || o.top >= it.bottom || o.bottom <= it.top) continue
        if (behind(o, it)) draw(o)
      }
      it.state = 2
      this.give(out, it.first, it.count)
    }
    for (let i = 0; i < list.length; i++) {
      start = i
      if (!list[i].state) draw(list[i])
    }
  }

  // ----------------------------------------------------------------- land

  private houses = { version: -1, of: new Map<number, House>(), open: new Map<number, number>(), column: 0, row: 0 }
  private ghosts = new Map<number, number>()

  /** The house that a tile is in, or null. */
  house(land: Land, column: number, row: number): House | null {
    const { houses } = this
    if (houses.version !== land.version) { houses.version = land.version; houses.of.clear() }
    const key = row * land.columns + column
    if (!roofed(land, column, row)) return null
    const known = houses.of.get(key)
    if (known) return known
    const house: House = { id: key, tiles: new Set([key]), top: 0 }
    const open = [key]
    while (open.length) {
      const k = open.pop()!, c = k % land.columns, r = Math.floor(k / land.columns)
      house.id = Math.min(house.id, k)
      houses.of.set(k, house)
      for (let l = land.top; l > house.top; l--) if (land.read(c, r, l, GROUND) || land.read(c, r, l, OBJECT)) house.top = l
      for (const [dx, dy] of STEP) {
        const x = c + dx, y = r + dy, n = y * land.columns + x
        if (x < 0 || y < 0 || x >= land.columns || y >= land.rows || house.tiles.has(n) || !roofed(land, x, y)) continue
        house.tiles.add(n)
        open.push(n)
      }
    }
    return house
  }
  /** How far the house of a tile is open, from 0 to 1. */
  private opened(land: Land, column: number, row: number): number {
    if (!this.houses.open.size) return 0
    const house = this.house(land, column, row)
    return house ? this.houses.open.get(house.id) ?? 0 : 0
  }

  private uprights(land: Land, bounds: { left: number; top: number; right: number; bottom: number }, zoom: number, middleX: number, middleY: number, middle: Place | null, past: number): void {
    const { view, houses, ghosts } = this
    this.grid = { zoom, middleX, middleY }
    const { tile } = land
    // Which houses are open: the one that they are in, or that hides them.
    const wanted = new Set<number>()
    const onFloor = middle ? Math.max(0, Math.floor(middle.level + 1e-6)) : land.levels
    if (middle) {
      const { column, row } = land.at(middle.x, middle.y)
      const look = (c: number, r: number, far: number) => {
        const h = this.house(land, c, r)
        if (h && h.top >= onFloor && far * view.height < (h.top - onFloor + 1) * view.level + view.height / 2) wanted.add(h.id)
      }
      for (let k = 0; k <= land.levels * 2; k++) { look(column + k, row + k, k); look(column + k + 1, row + k, k + 0.5); look(column + k, row + k + 1, k + 0.5) }
    }
    for (const id of wanted) if (!houses.open.has(id)) houses.open.set(id, 0)
    for (const [id, much] of houses.open) {
      const to = wanted.has(id) ? 1 : 0
      const next = much + Math.max(-past * QUICK, Math.min(past * QUICK, to - much))
      if (next <= 0 && !to) houses.open.delete(id)
      else houses.open.set(id, next)
    }

    const self = middle && view.project(middle.x, middle.y, middle.level, middle.up)
    const tall = Math.max(view.level + view.height, ...land.kinds.map((k, i) => (k.object !== undefined || k.wall || k.stairs ? land.sheets[i]?.frameHeight ?? 0 : 0)))
    const wide = Math.max(0, ...land.kinds.map((k, i) => (k.object !== undefined ? land.sheets[i]?.frameWidth ?? 0 : 0)))
    for (let level = 0; level <= land.top; level++) {
      const above = level > onFloor
      each(view, land, bounds, level, wide / 2, tall, (c, r) => {
        const opened = this.opened(land, c, r)
        const show = above ? 1 - opened : 1
        const north = land.read(c, r, level, NORTH), west = land.read(c, r, level, WEST), object = land.read(c, r, level, OBJECT)
        const x = c * tile, y = r * tile
        for (const [code, side] of [[north, 0], [west, 1]] as const) {
          if (!code) continue
          const kind = land.kinds[(code & KIND) - 1], sheet = land.sheets[(code & KIND) - 1]
          const frames = code & OPEN && kind.open ? kind.open : kind.wall!
          // The room behind it is on the other side of this edge.
          const hides = side ? this.opened(land, c - 1, r) : this.opened(land, c, r - 1)
          const open = Math.max(hides, opened)
          const x1 = side ? x + tile / 4 : x + tile, y1 = side ? y + tile : y + tile / 4
          if (above) { if (open < 1) this.frame(land, sheet, frames[side], c, r, 1, 1, level, x, y, x1, y1, 1 - open, false, bounds, side + 1); continue }
          const cut = level === onFloor && kind.cut ? hides : 0
          if (cut > 0) this.frame(land, sheet, (code & OPEN && kind.cutOpen ? kind.cutOpen : kind.cut!)[side], c, r, 1, 1, level, x, y, x1, y1, 1, false, bounds, side + 1)
          if (cut < 1) this.frame(land, sheet, frames[side], c, r, 1, 1, level, x, y, x1, y1, 1 - cut, false, bounds, side + 1)
        }
        if (!north && !west) {
          const corner = land.corner(c, r, level), post = corner && land.kinds[(corner & KIND) - 1].post
          if (post) {
            const open = this.opened(land, c - 1, r - 1), sheet = land.sheets[(corner & KIND) - 1]
            if (above) { if (open < 1) this.frame(land, sheet, post[0], c, r, 1, 1, level, x, y, x + tile / 4, y + tile / 4, 1 - open, false, bounds, 3) }
            else {
              const cut = level === onFloor ? open : 0
              if (cut > 0) this.frame(land, sheet, post[1], c, r, 1, 1, level, x, y, x + tile / 4, y + tile / 4, 1, false, bounds, 3)
              if (cut < 1) this.frame(land, sheet, post[0], c, r, 1, 1, level, x, y, x + tile / 4, y + tile / 4, 1 - cut, false, bounds, 3)
            }
          }
        }
        if (!object || show <= 0) return
        const id = (object & KIND) - 1, kind = land.kinds[id], sheet = land.sheets[id]
        const which = object >> 10 & 31
        if (kind.stairs) {
          const [dx, dy] = STEP[which & 3], long = lengthOf(kind) - 1
          const c0 = Math.min(c, c + dx * long), r0 = Math.min(r, r + dy * long)
          const w = Math.abs(dx) * long + 1, h = Math.abs(dy) * long + 1
          this.frame(land, sheet, kind.stairs[which & 3], c0, r0, w, h, level, c0 * tile, r0 * tile, (c0 + w) * tile, (r0 + h) * tile, show, dx + dy < 0, bounds, 4)
          return
        }
        const [w, h] = sizeOf(kind)
        const frame = typeof kind.object === 'number' ? kind.object : kind.object![which]
        // A trunk does not reach as far as its crown.
        const least = typeof kind.solid === 'number' ? (1 - kind.solid) * tile / 2 : 0
        const key = (r * land.columns + c) * land.levels + level
        let much = ghosts.get(key) ?? 1
        if (self && sheet) {
          const front = view.project((c + w) * tile, (r + h) * tile, level)
          const [l, t, rt] = opaque(sheet, frame)
          const left = front.x - sheet.frameWidth / 2, top = front.y - sheet.frameHeight
          // Only what is high enough to hide somebody.
          const hides = front.y - (top + t) > view.height * 1.8 && (c + w) * tile + (r + h) * tile > middle!.x + middle!.y + tile &&
            self.x > left + l - 6 && self.x < left + rt + 6 && self.y - 8 > top + t && self.y - 40 < front.y - view.height
          const to = hides ? FADED : 1
          much += Math.max(-past * QUICK, Math.min(past * QUICK, to - much))
          if (much < 1) ghosts.set(key, much); else ghosts.delete(key)
        }
        this.frame(land, sheet, frame, c, r, w, h, level, c * tile + least, r * tile + least, (c + w) * tile - least, (r + h) * tile - least, show * much, false, bounds, 0)
      })
    }
  }

  /** One picture that stands on tiles, with the front corner of the last one at its bottom. */
  private frame(land: Land, sheet: Sheet | null, frame: number, c: number, r: number, w: number, h: number, level: number,
    x0: number, y0: number, x1: number, y1: number, much: number, under: boolean, bounds: { left: number; top: number; right: number; bottom: number }, face: number): void {
    if (!sheet) return
    const { view, loose } = this, { zoom, middleX, middleY } = this.grid
    const front = view.project((c + w) * land.tile, (r + h) * land.tile, level)
    const [l, t, rt, b] = opaque(sheet, frame)
    if (rt <= l) return
    const left = front.x - sheet.frameWidth / 2, top = front.y - sheet.frameHeight
    const X0 = (Math.round((left + l) * zoom + middleX) - middleX) / zoom, X1 = (Math.round((left + rt) * zoom + middleX) - middleX) / zoom
    const Y0 = (Math.round((top + t) * zoom + middleY) - middleY) / zoom, Y1 = (Math.round((top + b) * zoom + middleY) - middleY) / zoom
    if (X1 < bounds.left || X0 > bounds.right || Y1 < bounds.top || Y0 > bounds.bottom) return
    const [u, v] = sheet.rect(frame)
    const from = loose.count
    const { lighting } = land
    if (!lighting.on) loose.add(QUAD.sprite, (X0 + X1) / 2, (Y0 + Y1) / 2, (X1 - X0) / 2, (Y1 - Y0) / 2, white(much), NO_CLIP, 0, 0, 0, 0, 0, 0, sheet.smooth ? 1 : 0, [u + l, v + t, u + rt, v + b], null, sheet)
    else {
      // The face of a wall is in the tile that it belongs to. It goes from one corner to the other.
      const k = lighting.tile(face === 4 ? c + w - 1 : c, face === 4 ? r + h - 1 : r, level)
      const one = face === 1 ? 0 : face === 2 ? 3 : -1
      const tone = one < 0 ? pack(mean(k), 0, much) : 0
      loose.add(QUAD.lit, (X0 + X1) / 2, (Y0 + Y1) / 2, (X1 - X0) / 2, (Y1 - Y0) / 2, one < 0 ? tone : pack(k, one, much), NO_CLIP, 0, 0, 0, 0, 0,
        one < 0 ? tone : pack(k, face === 1 ? 1 : 0), sheet.smooth ? 1 : 0, [u + l, v + t, u + rt, v + b], null, sheet)
    }
    // Only what is much higher than a floor is cut, such as a tree. Walls reach up to the next one and no further.
    const foot = view.project((x0 + x1) / 2, (y0 + y1) / 2)
    this.item(from, 1, x0, y0, x1, y1, level, under, (x0 + x1 + y0 + y1) / 2, face ? 0 : land.top, foot.y, view.height)
  }

  private grounds(land: Land, out: Quads, level: number, bounds: { left: number; top: number; right: number; bottom: number }, zoom: number, middleX: number, middleY: number, middle: Place | null): void {
    const { view } = this
    const above = middle !== null && level > Math.floor(middle.level + 1e-6)
    const edges = land.kinds.some((k) => k.edge)
    each(view, land, bounds, level, 0, 0, (c, r) => {
      const code = land.read(c, r, level, GROUND)
      if (!code) return
      const show = above ? 1 - this.opened(land, c, r) : 1
      if (show <= 0) return
      const id = (code & KIND) - 1, kind = land.kinds[id], sheet = land.sheets[id]
      if (!sheet) return
      const frame = typeof kind.ground === 'number' ? kind.ground : kind.ground![code >> 10 & 31]
      const p = view.project(c * land.tile, r * land.tile, level)
      const X0 = (Math.round((p.x - sheet.frameWidth / 2) * zoom + middleX) - middleX) / zoom, X1 = (Math.round((p.x + sheet.frameWidth / 2) * zoom + middleX) - middleX) / zoom
      const Y0 = (Math.round(p.y * zoom + middleY) - middleY) / zoom, Y1 = (Math.round((p.y + sheet.frameHeight) * zoom + middleY) - middleY) / zoom
      const { lighting } = land
      const draw = (sheet: Sheet, frame: number, patchy?: number) => {
        if (lighting.on) {
          const k = lighting.tile(c, r, level, patchy)
          out.add(QUAD.lit, (X0 + X1) / 2, (Y0 + Y1) / 2, (X1 - X0) / 2, (Y1 - Y0) / 2, pack(k, 0, show), NO_CLIP, pack24(k, 3), pack(k, 2), view.height, 0, 0, pack(k, 1), sheet.smooth ? 1 : 0, sheet.rect(frame), null, sheet)
        } else out.add(QUAD.sprite, (X0 + X1) / 2, (Y0 + Y1) / 2, (X1 - X0) / 2, (Y1 - Y0) / 2, white(show), NO_CLIP, 0, 0, 0, 0, 0, 0, sheet.smooth ? 1 : 0, sheet.rect(frame), null, sheet)
      }
      draw(sheet, frame, kind.patchy)
      if (edges) for (let way = 0; way < 4; way++) {
        const next = land.read(c + STEP[way][0], r + STEP[way][1], level, GROUND)
        if (!next || (next & KIND) - 1 === id) continue
        const other = land.kinds[(next & KIND) - 1]
        if (!other.edge || (other.rank ?? 0) <= (kind.rank ?? 0)) continue
        if (way === 0 ? land.read(c, r, level, NORTH) : way === 1 ? land.read(c + 1, r, level, WEST) : way === 2 ? land.read(c, r + 1, level, NORTH) : land.read(c, r, level, WEST)) continue
        const from = land.sheets[(next & KIND) - 1]
        if (from) draw(from, other.edge[way], other.patchy)
      }
    })
  }
}

const average = new Float32Array(3)
/** Of all four corners. */
const mean = (k: Float32Array) => { for (let i = 0; i < 3; i++) average[i] = (k[i] + k[i + 3] + k[i + 6] + k[i + 9]) / 4; return average }
const tileOf = (land: Land, x: number, y: number): [number, number] => { const { column, row } = land.at(x, y); return [column, row] }
const fadeTo = (c: number, much: number) => (much >= 1 ? c : ((c & 0xffffff) | Math.round((c >>> 24) * much) << 24) >>> 0)
const white = (much: number) => (0xffffff | Math.round(Math.max(0, Math.min(1, much)) * 255) << 24) >>> 0
const roofed = (land: Land, column: number, row: number): boolean => {
  for (let l = 1; l <= land.top; l++) if (land.read(column, row, l, GROUND) || land.read(column, row, l, OBJECT)) return true
  return false
}

/** Tiles of a floor that can be seen, from the back to the front. `wide` and `tall` are how far things on them reach to the sides and up. */
function each(view: Isometric, land: Land, bounds: { left: number; top: number; right: number; bottom: number }, level: number, wide: number, tall: number, visit: (column: number, row: number) => void): void {
  const halfX = view.width / 2, halfY = view.height / 2, high = level * view.level
  const first = Math.max(0, Math.floor((bounds.top + high) / halfY) - 2), last = Math.min(land.columns + land.rows - 2, Math.ceil((bounds.bottom + high + tall) / halfY))
  const left = Math.floor((bounds.left - wide) / halfX) - 1, right = Math.ceil((bounds.right + wide) / halfX) + 1
  for (let s = first; s <= last; s++) {
    const from = Math.max(left, -s, s - 2 * (land.rows - 1)), to = Math.min(right, s, 2 * (land.columns - 1) - s)
    for (let d = from + ((from + s) & 1); d <= to; d += 2) visit((s + d) / 2, (s - d) / 2)
  }
}

const trimmed = new WeakMap<Sheet, Map<number, readonly [number, number, number, number]>>()
/** The part of a frame that is not empty. */
function opaque(sheet: Sheet, frame: number): readonly [left: number, top: number, right: number, bottom: number] {
  const { pixels, frameWidth: w, frameHeight: h, width } = sheet
  if (!pixels) return [0, 0, w, h]
  let known = trimmed.get(sheet)
  if (!known) trimmed.set(sheet, (known = new Map()))
  let part = known.get(frame)
  if (!part) {
    const [u, v] = sheet.rect(frame)
    let left = w, top = h, right = 0, bottom = 0
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!pixels[((v + y) * width + u + x) * 4 + 3]) continue
      if (x < left) left = x
      if (x >= right) right = x + 1
      if (y < top) top = y
      if (y >= bottom) bottom = y + 1
    }
    known.set(frame, (part = right ? [left, top, right, bottom] : [0, 0, 0, 0]))
  }
  return part
}
