// Daylight, lamps, and what somebody can see, for each tile of a land. All of
// it stops at walls. Pictures blend it from corner to corner.

import { channels, color, rgb, type Color, type ColorInput } from '../core/color'
import { clamp, noise, smoothstep } from '../core/math'
import { everything, Group, present, type At, type GroupOptions, type Place } from '../thing'
import { GROUND, KIND, NORTH, OBJECT, OPEN, PARTS, SOLID, STEP, WEST, type Land } from './land'

export interface LightOptions extends GroupOptions {
  radius?: number
  color?: ColorInput
  strength?: number
  /** With a `spread` below a whole turn it is a beam along `angle`. */
  angle?: number
  spread?: number
}
/** Gives light to a land, on the floor where it is. */
export class Light extends Group {
  radius: number
  color: ColorInput
  strength: number
  angle: number
  spread: number
  constructor(options: LightOptions = {}) {
    super(options)
    const { radius = 160, color = 0xffffffff, strength = 1, angle = 0, spread = Math.PI * 2 } = options
    this.radius = radius; this.color = color; this.strength = strength; this.angle = angle; this.spread = spread
  }
}

export interface Sight {
  /** Whose eyes. */
  from: At
  /** Direction, and how wide the view is, both in radians. */
  looks: number
  spread?: number
  /** How far. */
  reach?: number
  /** So close, it is noticed from all sides. */
  near?: number
}

/** How far one can go from a point in each direction. */
class Rays {
  private far = new Float32Array(0)
  private count = 0
  private x = 0
  private y = 0
  /** `cells` are parts of tiles, with `side` units each. Their corner is at `left`, `top`. */
  cast(cells: Int32Array, columns: number, rows: number, side: number, left: number, top: number, x: number, y: number, reach: number): void {
    const n = (this.count = Math.max(64, Math.min(720, Math.ceil(Math.PI * 2 * reach / side))))
    if (this.far.length < n) this.far = new Float32Array(n)
    this.x = x; this.y = y
    const px = (x - left) / side, py = (y - top) / side, most = reach / side
    for (let i = 0; i < n; i++) {
      const angle = i / n * Math.PI * 2, dx = Math.cos(angle), dy = Math.sin(angle)
      let c = Math.floor(px), r = Math.floor(py), t = 0
      const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1
      const stepX = Math.abs(dx) < 1e-9 ? Infinity : 1 / Math.abs(dx), stepY = Math.abs(dy) < 1e-9 ? Infinity : 1 / Math.abs(dy)
      let nextX = stepX === Infinity ? Infinity : (dx > 0 ? c + 1 - px : px - c) * stepX, nextY = stepY === Infinity ? Infinity : (dy > 0 ? r + 1 - py : py - r) * stepY
      // Out of whatever it starts in.
      let free = false
      while (t < most) {
        const inside = c >= 0 && r >= 0 && c < columns && r < rows
        if (!inside) break
        const solid = cells[r * columns + c] === SOLID
        if (!solid) free = true
        else if (free || t > 1.5) break
        if (nextX < nextY) { t = nextX; nextX += stepX; c += sx } else { t = nextY; nextY += stepY; r += sy }
      }
      this.far[i] = Math.min(t, most) * side
    }
  }
  /** Can one get there? Between two directions it is half and half. */
  reaches(x: number, y: number, spare: number): number {
    const dx = x - this.x, dy = y - this.y
    const far = Math.hypot(dx, dy) - spare
    if (far <= 0) return 1
    const at = ((Math.atan2(dy, dx) / (Math.PI * 2) + 1) % 1) * this.count
    const i = Math.floor(at), part = at - i
    return (this.far[i % this.count] >= far ? 1 - part : 0) + (this.far[(i + 1) % this.count] >= far ? part : 0)
  }
}

interface Lamp { x: number; y: number; floor: number; radius: number; angle: number; spread: number; version: number; at: number[]; much: number[]; used: number }

/** Points of a tile that are not in its walls. */
const POINTS = [0.4, 0.85]
/** Of the daylight that comes from one tile into the next, under a roof. */
const INWARD = 0.8, LEAST = 0.32

/** How bright it is, by tile, in the part of a land that is awake. */
export class Lighting {
  constructor(private land: Land) {}
  private column = 0
  private row = 0
  private columns = 0
  private rows = 0
  private version = -1
  /** For each floor: how much daylight, how well it is seen, the light, and which neighbors are open. */
  private sky: Float32Array[] = []
  private seen: Float32Array[] = []
  private lit: Float32Array[] = []
  private open: Uint8Array[] = []
  private patches = new Float32Array(0)
  private lamps = new Map<Light, Lamp>()
  private rays = new Rays()
  private eyes = new Rays()
  private frame = 0
  /** Is there anything to do? Otherwise pictures are as they were drawn. */
  on = false
  private looking: { x: number; y: number; floor: number; sight: Sight } | null = null
  private unseen: [number, number, number] = [1, 1, 1]

  /** Work out this moment. `past` are the seconds since the last picture. */
  update(things: Group, past: number, placeOf: (thing: At) => Place): void {
    const { land } = this, { window: w } = land
    const lamps = everything(things).filter((t) => t instanceof Light)
    const daylight = color(land.sky)
    this.on = w.version >= 0 && (lamps.length > 0 || (daylight & 0xffffff) !== 0xffffff || land.sight !== null || land.kinds.some((k) => k.patchy))
    if (!this.on) return
    this.frame++
    if (this.version !== land.version || this.column !== w.column || this.row !== w.row || this.columns !== w.columns) this.learn()
    const n = this.columns * this.rows
    const [sr, sg, sb] = channels(daylight).map((v) => v / 255)
    for (let floor = 0; floor <= land.top; floor++) {
      const lit = this.lit[floor], sky = this.sky[floor]
      for (let i = 0; i < n; i++) { const s = sky[i]; lit[i * 3] = sr * s; lit[i * 3 + 1] = sg * s; lit[i * 3 + 2] = sb * s }
    }
    for (const light of lamps) {
      const at = placeOf(light), { strength } = light
      const floor = Math.floor(at.floor + (at.up > 0 ? 0.5 : 0))
      if (floor < 0 || floor > land.top || strength <= 0 || !shown(light)) continue
      const lamp = this.lamp(light, at.x, at.y, floor, light.radius, light.angle, light.spread)
      const [r, g, b] = channels(color(light.color)), lit = this.lit[floor]
      for (let k = 0; k < lamp.at.length; k++) {
        const o = lamp.at[k] * 3, much = lamp.much[k] * strength / 255
        lit[o] += r * much; lit[o + 1] += g * much; lit[o + 2] += b * much
      }
    }
    for (const [light, lamp] of this.lamps) if (lamp.used !== this.frame) this.lamps.delete(light)
    const [ur, ug, ub] = channels(color(land.unseen))
    this.unseen = [ur / 255, ug / 255, ub / 255]
    this.look(past, placeOf)
  }

  private lamp(light: Light, x: number, y: number, floor: number, radius: number, angle: number, spread: number): Lamp {
    const { land } = this
    let lamp = this.lamps.get(light)
    const whole = spread >= Math.PI * 2 - 1e-6
    if (lamp && lamp.version === this.version && lamp.floor === floor && Math.hypot(lamp.x - x, lamp.y - y) < 1 && lamp.radius === radius && lamp.spread === spread && (whole || lamp.angle === angle)) {
      lamp.used = this.frame
      return lamp
    }
    lamp = { x, y, floor, radius, angle, spread, version: this.version, at: [], much: [], used: this.frame }
    this.lamps.set(light, lamp)
    const { tile } = land
    this.cast(this.rays, floor, x, y, radius)
    this.around(x, y, radius, (c, r, i) => {
      let sum = 0
      for (const v of POINTS) for (const u of POINTS) {
        const px = (c + u) * tile, py = (r + v) * tile
        const far = Math.hypot(px - x, py - y) / radius
        if (far >= 1) continue
        const beam = whole ? 1 : cone(px - x, py - y, angle, spread)
        if (beam > 0) sum += (1 - far * far) ** 2 * beam * this.rays.reaches(px, py, 1)
      }
      if (sum > 0) { lamp.at.push(i); lamp.much.push(sum / 4) }
    })
    return lamp
  }
  private cast(rays: Rays, floor: number, x: number, y: number, reach: number): void {
    const { tile, window: w } = this.land
    rays.cast(w.floors[floor].cells, w.columns * PARTS, w.rows * PARTS, tile / PARTS, w.column * tile, w.row * tile, x, y, reach)
  }
  private around(x: number, y: number, reach: number, visit: (column: number, row: number, i: number) => void): void {
    const { tile } = this.land
    const left = Math.max(this.column, Math.floor((x - reach) / tile)), right = Math.min(this.column + this.columns - 1, Math.floor((x + reach) / tile))
    const top = Math.max(this.row, Math.floor((y - reach) / tile)), bottom = Math.min(this.row + this.rows - 1, Math.floor((y + reach) / tile))
    for (let r = top; r <= bottom; r++) for (let c = left; c <= right; c++) visit(c, r, (r - this.row) * this.columns + c - this.column)
  }

  private target = new Float32Array(0)
  private look(past: number, placeOf: (thing: At) => Place): void {
    const { land, target } = this, { sight, tile } = land
    if (!sight || !present(sight.from)) { this.looking = null; return }
    const at = placeOf(sight.from)
    const floor = Math.max(0, Math.min(land.top, Math.round(at.floor + (at.up / (land.view?.level ?? 48)))))
    this.looking = { x: at.x, y: at.y, floor, sight }
    const { reach = 480 } = sight
    this.cast(this.eyes, floor, at.x, at.y, reach)
    const soft = 1 - Math.exp(-past * 9)
    for (let l = 0; l <= land.top; l++) {
      target.fill(0)
      this.around(at.x, at.y, reach, (c, r, i) => {
        // From a high place one looks down, but not through a floor. From below, only houses can be seen, not into them.
        if (l < floor && covered(land, c, r, l, floor)) return
        let sum = 0
        for (const v of POINTS) for (const u of POINTS) sum += this.view((c + u) * tile, (r + v) * tile, l > floor)
        target[i] = sum / 4
      })
      const seen = this.seen[l]
      for (let i = 0; i < seen.length; i++) if (seen[i] !== target[i]) { const d = target[i] - seen[i]; seen[i] = Math.abs(d) < 0.004 ? target[i] : seen[i] + d * soft }
    }
  }
  /** How well a place is seen. */
  private view(x: number, y: number, through: boolean): number {
    const { x: fromX, y: fromY, sight: { looks, spread = Math.PI * 0.8, reach = 480, near = 60 } } = this.looking!
    const dx = x - fromX, dy = y - fromY, far = Math.hypot(dx, dy)
    if (far >= reach) return 0
    const much = Math.max(1 - smoothstep(near * 0.7, near * 1.3, far), cone(dx, dy, looks, spread) * (1 - smoothstep(reach * 0.8, reach, far)))
    return much && (through ? much : much * this.eyes.reaches(x, y, 3))
  }
  /** Can the `sight` of the land see this place? From 0 to 1. Without a sight everything is seen. */
  sees(x: number, y: number, floor: number): number {
    const { land, looking } = this
    if (!land.sight) return 1
    if (!looking) return 0
    if (floor > looking.floor) return 0
    const { column, row } = land.at(x, y)
    if (floor < looking.floor && covered(land, column, row, floor, looking.floor)) return 0
    return this.view(x, y, false)
  }

  /** What only changes with the land. */
  private learn(): void {
    const { land } = this, { window: w } = land
    const n = w.columns * w.rows
    const moved = this.column !== w.column || this.row !== w.row || this.columns !== w.columns || !this.sky.length
    const old = { column: this.column, row: this.row, columns: this.columns, rows: this.rows, seen: this.seen }
    this.version = land.version
    this.column = w.column; this.row = w.row; this.columns = w.columns; this.rows = w.rows
    if (this.target.length !== n) this.target = new Float32Array(n)
    if (moved || this.seen.length < land.floors) {
      this.seen = Array.from({ length: land.floors }, () => new Float32Array(n))
      // What was seen stays seen while the part moves.
      old.seen.forEach((from, l) => {
        for (let r = 0; r < old.rows; r++) for (let c = 0; c < old.columns; c++) {
          const x = c + old.column - w.column, y = r + old.row - w.row
          if (x >= 0 && y >= 0 && x < w.columns && y < w.rows) this.seen[l][y * w.columns + x] = from[r * old.columns + c]
        }
      })
      this.sky = this.seen.map(() => new Float32Array(n))
      this.lit = this.seen.map(() => new Float32Array(n * 3))
      this.open = this.seen.map(() => new Uint8Array(n))
      this.patches = new Float32Array((w.columns + 1) * (w.rows + 1))
      for (let r = 0; r <= w.rows; r++) for (let c = 0; c <= w.columns; c++) {
        const x = c + w.column, y = r + w.row
        this.patches[r * (w.columns + 1) + c] = noise(x * 0.17 + 7, y * 0.17) * 0.65 + noise(x * 0.51, y * 0.51 + 9) * 0.35
      }
    }
    const { columns, rows, column, row } = this
    for (let floor = 0; floor <= land.top; floor++) {
      const open = this.open[floor], sky = this.sky[floor]
      /** Nothing at all between two tiles, or at least something that lets light through. */
      const free = (c: number, r: number, way: number, light: boolean): boolean => {
        const code = way === 0 ? land.read(c, r, floor, NORTH) : way === 1 ? land.read(c + 1, r, floor, WEST) : way === 2 ? land.read(c, r + 1, floor, NORTH) : land.read(c, r, floor, WEST)
        return !code || (code & OPEN) !== 0 || (light && land.kinds[(code & KIND) - 1].clear === true)
      }
      const queue: number[] = []
      for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
        const x = c + column, y = r + row, i = r * columns + c
        let mask = 0
        for (let way = 0; way < 4; way++) if (free(x, y, way, false)) mask |= 1 << way
        // Around each corner: from the back one, clockwise.
        for (let k = 0; k < 4; k++) {
          const a = (k + 3) % 4, b = k
          const [ax, ay] = STEP[a], [bx, by] = STEP[b]
          if ((mask >> a & 1 && free(x + ax, y + ay, b, false)) || (mask >> b & 1 && free(x + bx, y + by, a, false))) mask |= 16 << k
        }
        open[i] = mask
        const roofed = covered(land, x, y, floor, land.top + 1)
        sky[i] = roofed ? 0 : 1
        if (!roofed) queue.push(i)
      }
      // Daylight goes inside through doors and windows, less with each tile.
      for (let q = 0; q < queue.length; q++) {
        const i = queue[q], c = i % columns, r = Math.floor(i / columns), next = sky[i] * INWARD
        if (next <= LEAST) continue
        for (let way = 0; way < 4; way++) {
          const x = c + STEP[way][0], y = r + STEP[way][1], j = y * columns + x
          if (x < 0 || y < 0 || x >= columns || y >= rows || sky[j] >= next || !free(c + column, r + row, way, true)) continue
          sky[j] = next
          queue.push(j)
        }
      }
      for (let i = 0; i < n; i++) if (sky[i] < LEAST) sky[i] = LEAST
    }
  }

  private corners = new Float32Array(12)
  /** The light in the corners of a tile: back, right, front, left, with three colors each. Only good until the next call. */
  tile(c: number, r: number, floor: number, patchy = 0): Float32Array {
    const out = this.corners, { columns, rows, unseen } = this
    const x = c - this.column, y = r - this.row
    if (x < 0 || y < 0 || x >= columns || y >= rows || floor >= this.lit.length) {
      const [sr, sg, sb] = channels(color(this.land.sky))
      for (let k = 0; k < 4; k++) { out[k * 3] = sr / 255 * (this.looking ? unseen[0] : 1); out[k * 3 + 1] = sg / 255 * (this.looking ? unseen[1] : 1); out[k * 3 + 2] = sb / 255 * (this.looking ? unseen[2] : 1) }
      return out
    }
    const lit = this.lit[floor], seen = this.looking ? this.seen[floor] : null
    const i = y * columns + x, mask = this.open[floor][i]
    for (let k = 0; k < 4; k++) {
      const a = (k + 3) % 4, b = k
      const [ax, ay] = STEP[a], [bx, by] = STEP[b]
      let red = 0, green = 0, blue = 0, much = 0, count = 0
      for (let j = 0; j < 4; j++) {
        // This one, the two beside it, and the one across.
        const nx = j === 0 ? x : j === 1 ? x + ax : j === 2 ? x + bx : x + ax + bx, ny = j === 0 ? y : j === 1 ? y + ay : j === 2 ? y + by : y + ay + by
        if (j === 1 && !(mask >> a & 1) || j === 2 && !(mask >> b & 1) || j === 3 && !(mask >> 4 + k & 1)) continue
        if (nx < 0 || ny < 0 || nx >= columns || ny >= rows) continue
        const o = ny * columns + nx
        red += lit[o * 3]; green += lit[o * 3 + 1]; blue += lit[o * 3 + 2]
        much += seen ? seen[o] : 1
        count++
      }
      const s = much / count
      const p = patchy ? 1 - patchy * this.patches[(y + (k > 1 ? 1 : 0)) * (columns + 1) + x + (k === 1 || k === 2 ? 1 : 0)] : 1
      out[k * 3] = Math.min(1, red / count) * p * (unseen[0] + (1 - unseen[0]) * s)
      out[k * 3 + 1] = Math.min(1, green / count) * p * (unseen[1] + (1 - unseen[1]) * s)
      out[k * 3 + 2] = Math.min(1, blue / count) * p * (unseen[2] + (1 - unseen[2]) * s)
    }
    return out
  }
  /** The light at a place, as a color. */
  at(x: number, y: number, floor: number): Color {
    const { tile } = this.land
    const c = Math.floor(x / tile), r = Math.floor(y / tile), u = x / tile - c, v = y / tile - r
    const k = this.tile(c, r, floor)
    const mix = (i: number) => ((k[i] * (1 - u) + k[i + 3] * u) * (1 - v) + (k[i + 9] * (1 - u) + k[i + 6] * u) * v) * 255
    return rgb(mix(0), mix(1), mix(2))
  }
}

/** Neither it nor what it is in is hidden. */
const shown = (thing: Group): boolean => { for (let t: Group | null = thing; t; t = t.parent) if (!t.visible) return false; return true }
/** Is there anything above a tile, below the floor `until`? */
const covered = (land: Land, column: number, row: number, floor: number, until: number): boolean => {
  for (let l = floor + 1; l <= Math.min(land.top, until); l++) if (land.read(column, row, l, GROUND) || land.read(column, row, l, OBJECT)) return true
  return false
}
/** 1 inside of an angle, with a soft edge. */
function cone(dx: number, dy: number, angle: number, spread: number): number {
  if (spread >= Math.PI * 2) return 1
  const off = Math.abs(((Math.atan2(dy, dx) - angle) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI)
  return clamp((spread / 2 - off) / 0.25 + 0.5)
}
/** Three channels from 0 to 1. */
export const pack = (k: Float32Array, i: number, alpha = 1): Color => rgb(k[i * 3] * 255, k[i * 3 + 1] * 255, k[i * 3 + 2] * 255, alpha)
/** The same without alpha, as a whole number that also a float can hold. */
export const pack24 = (k: Float32Array, i: number): number => Math.round(k[i * 3] * 255) + Math.round(k[i * 3 + 1] * 255) * 256 + Math.round(k[i * 3 + 2] * 255) * 65536
export function multiply(a: Color, b: Color): Color {
  const [r, g, bl, al] = channels(a), [x, y, z] = channels(b)
  return rgb(r * x / 255, g * y / 255, bl * z / 255, al)
}
