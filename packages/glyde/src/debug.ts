import { alpha, type Color, rgb } from './core/color'
import type { Atlas } from './gpu/atlas'
import { KIND, NO_CLIP, type Quads } from './gpu/quads'
import { active } from './active'
import type { Ground } from './ground'
import type { Hinge, Pulley } from './joints'
import { stroke } from './line'
import { eachTile, type Physics } from './physics'
import type { Scene } from './scene'
import { everything } from './thing'
import { SLOPE, type Tiles } from './tiles'
import { DEFAULT_FONT } from './ui/layout'

const LOOSE = rgb(80, 220, 120), FIXED = rgb(90, 160, 255), SENSOR = rgb(255, 214, 10), ONE_WAY = rgb(255, 130, 220)
const FONT = { ...DEFAULT_FONT, size: 13, weight: 400 }
const LINE = 18, WIDE = 8, EDGE = 8

export interface DebugNumbers { step: number; draw: number; quads: number; calls: number }

/** Shows what is otherwise invisible: what collides, and how long a frame takes. */
export class DebugView {
  private gaps: number[] = []
  private numbers: DebugNumbers = { step: 0, draw: 0, quads: 0, calls: 0 }

  /** Remember one frame. `gap` is the time since the one before. All in milliseconds. */
  note(gap: number, numbers: DebugNumbers): void {
    if (gap > 0) this.gaps.push(gap)
    if (this.gaps.length > 60) this.gaps.shift()
    // Smoothed, or nobody could read it.
    const n = this.numbers
    n.step += (numbers.step - n.step) * 0.1
    n.draw += (numbers.draw - n.draw) * 0.1
    n.quads = numbers.quads
    n.calls = numbers.calls
  }

  lines(scene: Scene): string[] {
    const { gaps, numbers: n } = this
    const mean = gaps.reduce((s, g) => s + g, 0) / Math.max(1, gaps.length)
    return [
      `${mean ? Math.round(1000 / mean) : 0} frames per second, slowest ${Math.max(0, ...gaps).toFixed(1)} ms`,
      `steps ${n.step.toFixed(2)} ms, drawing ${n.draw.toFixed(2)} ms`,
      `${everything(scene.things).length} things, ${[...active].reduce((n, p) => n + p.bodies.length, 0)} bodies`,
      `${n.quads} quads in ${n.calls} calls`,
    ]
  }

  /** Outlines, in the world. */
  world(quads: Quads, scene: Scene, blend: number): void {
    for (const physics of active) this.bodies(quads, scene, physics, blend)
  }
  private bodies(quads: Quads, scene: Scene, physics: Physics, blend: number): void {
    const { camera } = scene, { things, hills, maps } = physics.field
    const line = 1.5 / camera.zoom
    const view = camera.bounds
    const { view: tilted } = scene
    // Tilted, a circle is an ellipse, and a square a diamond: both are drawn as lines from corner to corner.
    const around = (x: number, y: number, hx: number, hy: number, c: Color, radius: number, floor: number, up: number) => {
      const n = radius ? 12 : 4, points = Array.from({ length: n }, (_, i) => {
        const a = i / n * Math.PI * 2
        const [u, v] = radius ? [Math.cos(a) * radius, Math.sin(a) * radius] : [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]][i]
        return tilted!.project(x + u, y + v, floor, up)
      })
      if (points[0].x + 99 < view.left || points[0].x - 99 > view.right || points[0].y + 99 < view.top || points[0].y - 99 > view.bottom) return
      points.forEach((p, i) => { const q = points[(i + 1) % n]; quads.add(KIND.line, p.x, p.y, q.x, q.y, c, NO_CLIP, line, 0, line, 0, line) })
    }
    if (tilted) {
      for (const b of physics.bodies) {
        const at = scene.placeOf(b.at, blend)
        const c = b.sensor ? SENSOR : b.mass > 0 ? LOOSE : FIXED
        around(at.x, at.y, b.width / 2, b.height / 2, c, b.width > 0 && b.height > 0 ? 0 : b.radius, at.floor, at.up)
      }
      const { land, camera } = scene, floor = Math.round(camera.floor)
      for (const t of land?.solids(floor, camera.x, camera.y, 400) ?? []) around((t.left + t.right) / 2, (t.top + t.bottom) / 2, (t.right - t.left) / 2, (t.bottom - t.top) / 2, FIXED, 0, floor, 0)
      return
    }
    const outline = (x: number, y: number, hx: number, hy: number, c: Color, radius = 0) => {
      if (x + hx < view.left || x - hx > view.right || y + hy < view.top || y - hy > view.bottom) return
      quads.add(KIND.shape, x, y, hx, hy, alpha(c, 0.15), NO_CLIP, radius, c, line)
    }
    for (const row of maps.entities) {
      const tiles = things[row] as Tiles, { map } = tiles, at = scene.placeOf(tiles, blend)
      if (map) eachTile(map, at.x, at.y, at.scale, view, (kind, _c, _r, t) => {
        if (kind === 1) outline(t.x, t.y, t.ex, t.ey, FIXED)
        else if (kind >= SLOPE) {
          const [left, right] = map.slope(kind), low = t.y + t.ey, tall = t.ey * 2
          quads.add(KIND.line, t.x - t.ex, low - left * tall, t.x + t.ex, low - right * tall, FIXED, NO_CLIP, line, 0, line, 0, line)
        } else outline(t.x, t.y - t.ey + line, t.ex, line, ONE_WAY)
      })
    }
    for (const b of physics.bodies) {
      const { x, y, rotation } = scene.placeOf(b.at, blend)
      const c = b.sensor ? SENSOR : b.oneWay ? ONE_WAY : b.mass > 0 ? LOOSE : FIXED
      const box = b.width > 0 && b.height > 0
      if (b.points || b.turns) {
        const hx = b.width / 2, hy = b.height / 2, r = b.radius
        // For a circle, a line from its middle shows how it is turned.
        const points = b.points ?? (box ? [-hx, -hy, hx, -hy, hx, hy, -hx, hy] : [0, 0, r, 0])
        const s = b.turns ? Math.sin(rotation) : 0, k = b.turns ? Math.cos(rotation) : 1
        const knots = Array.from({ length: points.length / 2 }, (_, i) => ({ x: x + points[i * 2] * k - points[i * 2 + 1] * s, y: y + points[i * 2] * s + points[i * 2 + 1] * k, half: line / 2, color: c }))
        if (knots.some((p) => p.x > view.left && p.x < view.right && p.y > view.top && p.y < view.bottom)) stroke(quads, knots, knots.length > 2, false)
        if (knots.length > 2) continue
      }
      if (box) outline(x, y, b.width / 2, b.height / 2, c)
      else outline(x, y, b.radius, b.radius, c, b.radius)
    }
    for (const row of hills.entities) {
      const hill = things[row] as Ground, { points } = hill, { x, y } = scene.placeOf(hill.at, blend), n = points.length / 2
      for (let j = 0; j + 1 < n + Number(hill.closed); j++) {
        const x1 = x + points[j * 2], y1 = y + points[j * 2 + 1], x2 = x + points[(j + 1) % n * 2], y2 = y + points[(j + 1) % n * 2 + 1]
        if (Math.max(x1, x2) > view.left && Math.min(x1, x2) < view.right && Math.max(y1, y2) > view.top && Math.min(y1, y2) < view.bottom) quads.add(KIND.line, x1, y1, x2, y2, FIXED, NO_CLIP, line, 0, line, 0, line)
      }
    }
    // Joints, from one point to the other.
    for (const joint of physics.field.joints.flat()) {
      const { body, to } = joint, j = joint as Hinge
      const a = scene.placeOf(body.at, blend), o = to ? scene.placeOf(to.at, blend) : { x: 0, y: 0, rotation: 0 }
      const ca = Math.cos(a.rotation), sa = Math.sin(a.rotation), cb = Math.cos(o.rotation), sb = Math.sin(o.rotation)
      const x1 = a.x + j.x * ca - j.y * sa, y1 = a.y + j.x * sa + j.y * ca
      const x2 = Number.isNaN(j.toX) ? x1 : o.x + j.toX * cb - j.toY * sb, y2 = Number.isNaN(j.toY) ? y1 : o.y + j.toX * sb + j.toY * cb
      const wire = (x1: number, y1: number, x2: number, y2: number) => { if (Math.hypot(x2 - x1, y2 - y1) > line) quads.add(KIND.line, x1, y1, x2, y2, SENSOR, NO_CLIP, line, 0, line, 0, line) }
      quads.add(KIND.shape, x1, y1, line * 2, line * 2, SENSOR, NO_CLIP, line * 2)
      // Teeth have no place, and a pulley goes over its rolls.
      if (joint.kind === 7) continue
      if (joint.kind !== 6) { wire(x1, y1, x2, y2); continue }
      const q = joint as Pulley
      wire(x1, y1, q.rollX, q.rollY)
      wire(q.rollX, q.rollY, q.toRollX, q.toRollY)
      wire(q.toRollX, q.toRollY, x2, y2)
    }
  }

  /** Numbers, on the screen. */
  text(quads: Quads, scene: Scene, atlas: Atlas, dpr: number): void {
    const lines = this.lines(scene)
    const w = Math.max(...lines.map((l) => l.length)) * WIDE + EDGE * 2, h = lines.length * LINE + EDGE * 2
    quads.add(KIND.shape, EDGE + w / 2, EDGE + h / 2, w / 2, h / 2, rgb(0, 0, 0, 0.75), NO_CLIP, 4)
    // One letter at a time: whole lines would fill the atlas with numbers that are never seen again.
    lines.forEach((line, row) => [...line].forEach((letter, i) => {
      if (letter === ' ') return
      const g = atlas.get(letter, FONT, dpr, 0xffffffff)
      if (!g) return
      const left = Math.round((EDGE * 2 + (i + 0.5) * WIDE) * dpr - g.width / 2), top = Math.round((EDGE * 2 + row * LINE + 13) * dpr) - g.originY
      quads.add(KIND.mask, (left + g.width / 2) / dpr, (top + g.height / 2) / dpr, g.width / 2 / dpr, g.height / 2 / dpr, rgb(255, 255, 255),
        NO_CLIP, 0, 0, 0, 0, 0, rgb(255, 255, 255), 0, [g.u, g.v, g.u + g.width, g.v + g.height])
    }))
  }
}
