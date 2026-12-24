// The same flat world, seen by a camera that stands in it. Places, collisions
// and paths stay those of the map; only the picture has depth.

import { alpha, channels, color, type ColorInput } from '../core/color'
import { smoothstep } from '../core/math'
import { Component, type World } from '../ecs/world'
import { Animated, Label, place, Shape, Sprite, Transform, type Place, type Playing } from '../components'
import type { Camera } from '../camera'
import type { Atlas } from '../gpu/atlas'
import type { Quads } from '../gpu/quads'
import type { Scene } from '../scene'
import { Light } from '../iso/light'
import type { WorldView } from '../view'
import { Mesh, turned } from './mesh'
import type { Pose } from './skeleton'
import { LAMPS, SHADOW, Solids } from './solids'

/**
 * A mesh, standing on the Transform. `rotation` of the Transform turns it on the map, `tilt` lifts its front, and `roll` leans it over.
 * Children turn and lean with it. `color` is multiplied with the colors of the mesh, and `glow` makes it shine by itself.
 * The alpha of `color` lets one see through it. With `clears` that happens by itself, when it is closer than this to the line from the eye to what the camera follows.
 * With `floats` it does not follow the hills, and without `shadow` the sun shines through it.
 */
export const Model = new Component({ mesh: null as Mesh | null, color: 0xffffffff, glow: 0, tilt: 0, roll: 0, floats: false, shadow: true, clears: 0 })

/**
 * For a child of a model from a file: it is held by that joint, and moves and turns with it. Its Transform is where it is from there.
 * `Held.with({ joint: 'Hand.R' })`
 */
export const Held = new Component({ joint: '' })

export interface Sun {
  /** Where it stands: a direction on the map, and how high, both in radians. */
  from: number
  high: number
  color: ColorInput
  /** 0 is night. */
  strength: number
}
export interface PerspectiveOptions {
  /** How much one sees from top to bottom, in radians. */
  wide?: number
  /** How far the eye is from what the camera follows. 0 looks out of its eyes. */
  away?: number
  /** Look at a point that is this high above it. */
  high?: number
  /** Where the camera looks: a direction on the map, and how far down. */
  looks?: number
  down?: number
  /** Nothing is drawn beyond this, and mist hides the edge. */
  sight?: number
  /** Around the camera, things this far away have shadows. A small number makes them sharper. */
  shadows?: number
  /** How high a floor is, for `level` of a Transform. */
  level?: number
  /** Height of the ground. Everything stands on it. */
  ground?: (x: number, y: number) => number
  /** Color above. The `background` of the scene is the one at the horizon, and of the mist. */
  sky?: ColorInput
  sun?: Partial<Sun>
}

const LINEAR = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2)
const NEAR = 4
const NOTHING: readonly Playing[] = []
/** All around, and seen from inside. */
const HEAVEN = /* @__PURE__ */ Mesh.ball(1, '#fff', { sides: 24 }).move(0, 0, -1)

/** The `view` of a scene that is seen by a camera in the world. All of it can be changed at any time. */
export class Perspective implements WorldView {
  wide: number
  away: number
  high: number
  looks: number
  down: number
  sight: number
  shadows: number
  readonly level: number
  ground: ((x: number, y: number) => number) | null
  sky: ColorInput
  sun: Sun
  /** Set by the scene. */
  camera: Camera | null = null
  readonly solids = new Solids()
  /** Where the eye is. */
  readonly eye = { x: 0, y: 0, up: 0 }
  // The way it looks, and what is to the right and above in the picture.
  private ahead = [1, 0, 0]
  private right = [0, 1, 0]
  private above = [0, 0, 1]

  constructor(o: PerspectiveOptions = {}) {
    this.wide = o.wide ?? 0.9; this.away = o.away ?? 200; this.high = o.high ?? 30; this.looks = o.looks ?? -Math.PI / 2; this.down = o.down ?? 0.5
    this.sight = o.sight ?? 1600; this.shadows = o.shadows ?? 500; this.level = o.level ?? 100; this.ground = o.ground ?? null; this.sky = o.sky ?? '#4a7ac0'
    this.sun = { from: -2.2, high: 0.8, color: '#fff2d8', strength: 1, ...o.sun }
  }

  /** Pixels for something as wide as it is far away. */
  private get focus(): number { return (this.camera?.height ?? 600) / 2 / Math.tan(this.wide / 2) }

  /** Where everything is seen from now. */
  private aim(): void {
    const { camera, looks, down, eye } = this
    const c = Math.cos(looks), s = Math.sin(looks), cd = Math.cos(down), sd = Math.sin(down)
    this.ahead = [c * cd, s * cd, -sd]
    this.right = [-s, c, 0]
    this.above = [c * sd, s * sd, cd]
    const x = camera?.x ?? 0, y = camera?.y ?? 0
    const h = (this.ground?.(x, y) ?? 0) + (camera?.level ?? 0) * this.level + this.high
    eye.x = x - this.ahead[0] * this.away
    eye.y = y - this.ahead[1] * this.away
    eye.up = h - this.ahead[2] * this.away
    // Never below the hills.
    if (this.ground) eye.up = Math.max(eye.up, this.ground(eye.x, eye.y) + NEAR * 3)
  }

  /** In pixels from the middle of the picture. What is behind the eye is far outside. */
  project(x: number, y: number, level = 0, up = 0): { x: number; y: number } {
    this.aim()
    const { eye, ahead, right, above, focus } = this
    const dx = x - eye.x, dy = y - eye.y, dh = (this.ground?.(x, y) ?? 0) + level * this.level + up - eye.up
    const far = dx * ahead[0] + dy * ahead[1] + dh * ahead[2]
    if (far < NEAR) return { x: 1e6, y: 1e6 }
    return { x: (dx * right[0] + dy * right[1]) / far * focus, y: -(dx * above[0] + dy * above[1] + dh * above[2]) / far * focus }
  }

  /** The ground that is seen there, or where it ends for the sky. */
  unproject(x: number, y: number, level = 0): { x: number; y: number } {
    this.aim()
    const { eye, ahead, right, above, focus, sight } = this
    const way = [0, 1, 2].map((i) => ahead[i] + right[i] * x / focus - above[i] * y / focus)
    const long = Math.hypot(...way)
    const over = (far: number) => {
      const px = eye.x + way[0] / long * far, py = eye.y + way[1] / long * far
      return eye.up + way[2] / long * far - (this.ground?.(px, py) ?? 0) - level * this.level
    }
    // Hills have no formula: walk until it is below them, and then look closer.
    let near = 0, far = sight
    for (let step = 4; near < sight; near += step, step *= 1.06) if (over(near + step) <= 0) { far = near + step; break }
    for (let i = 0; i < 20 && over(far) <= 0; i++) { const half = (near + far) / 2; if (over(half) <= 0) far = half; else near = half }
    far = Math.min(far, sight)
    return { x: eye.x + way[0] / long * far, y: eye.y + way[1] / long * far }
  }

  side(x: number, y: number): number { return -Math.sin(this.looks) * x + Math.cos(this.looks) * y }

  private at: Place = place()
  private own = new Float64Array(12)
  private sum = new Float64Array(12)
  private outer = new Float64Array(12)
  private held = new Float64Array(12)

  /** Of all that move, by row. They are used again in the next picture, and `paint` is when they were worked out. */
  private poses = new Map<number, { pose: Pose; mesh: Mesh; paint: number; first: number }>()
  private paints = 0
  private posed(world: World, e: number) {
    const mesh = world.has(e, Model) ? world.store(Model).mesh[e] : null, skeleton = mesh?.skeleton
    if (!mesh || !skeleton) return null
    let had = this.poses.get(e)
    if (had?.mesh !== mesh) this.poses.set(e, (had = { pose: { rows: new Float32Array(skeleton.count * 12), worlds: new Float32Array(skeleton.names.length * 12) }, mesh, paint: -1, first: -1 }))
    if (had.paint !== this.paints) {
      had.paint = this.paints
      had.first = -1
      skeleton.pose(world.has(e, Animated) ? world.store(Animated).playing[e] : NOTHING, had.pose)
    }
    return had
  }

  /** The matrix of a row, with all its parents. */
  private matrix(scene: Scene, world: World, e: number, blend: number): Float64Array {
    const { at } = this, { tilt, roll, floats } = world.store(Model)
    let m = this.own
    let root = e
    // Rows without a Model can still have the numbers of an old one.
    const own = world.has(e, Model)
    scene.between(e, blend, at)
    turned(m, at.x, at.y, at.up + at.level * this.level, at.rotation, own ? tilt[e] : 0, own ? roll[e] : 0, at.scale)
    const over = (o: Float64Array) => {
      const to = m === this.own ? this.sum : this.own
      for (let r = 0; r < 12; r += 4) {
        for (let c = 0; c < 4; c++) to[r + c] = o[r] * m[c] + o[r + 1] * m[4 + c] + o[r + 2] * m[8 + c]
        to[r + 3] += o[r + 3]
      }
      m = to
    }
    for (let p = world.parents[e], child = e; p >= 0; child = p, p = world.parents[p]) {
      if (world.has(child, Held)) {
        const joint = world.store(Held).joint[child], by = this.posed(world, p)
        if (by && !by.mesh.skeleton!.hold(joint, by.pose, this.held)) throw new Error(`There is no joint "${joint}". There are: ${by.mesh.skeleton!.names.join(', ')}`)
        if (by) over(this.held)
      }
      if (!world.has(p, Transform)) continue
      root = p
      const leans = world.has(p, Model)
      scene.between(p, blend, at)
      over(turned(this.outer, at.x, at.y, at.up + at.level * this.level, at.rotation, leans ? tilt[p] : 0, leans ? roll[p] : 0, at.scale))
    }
    if (this.ground && !(world.has(root, Model) && floats[root])) m[11] += this.ground(at.x, at.y)
    return m
  }

  private cleared(c: number, x: number, y: number, wide: number): number {
    const { eye } = this, { x: cx, y: cy } = this.camera!
    const dx = cx - eye.x, dy = cy - eye.y, long = dx * dx + dy * dy
    const t = long ? ((x - eye.x) * dx + (y - eye.y) * dy) / long : 0
    // Behind the one it follows, it hides nothing.
    if (t > 1) return c
    const k = Math.max(0, t), off = Math.hypot(eye.x + dx * k - x, eye.y + dy * k - y)
    // Right in front of the eye even a little of it would be everywhere.
    const least = 0.12 * smoothstep(wide * 1.2, wide * 2.2, Math.hypot(eye.x - x, eye.y - y))
    return alpha(c, channels(c)[3] * (least + (1 - least) * smoothstep(wide * 0.7, wide * 1.3, off)))
  }

  private groups = new Map<Mesh, number[]>()

  paint(scene: Scene, quads: Quads, blend: number, atlas: Atlas | null, dpr: number): boolean {
    const { world } = scene, { solids, eye, ahead, right, above, sight, camera } = this
    if (!camera) return true
    this.aim()
    solids.clear()
    this.paints++
    // Rows of things that are gone, now and then.
    if (this.paints % 600 === 0) for (const [e, { paint }] of this.poses) if (this.paints - paint > 600) this.poses.delete(e)
    const w = camera.width / 2 / this.focus / camera.zoom, h = camera.height / 2 / this.focus / camera.zoom
    const leanX = Math.hypot(1, w), leanY = Math.hypot(1, h)
    const model = world.store(Model), transform = world.store(Transform)
    const found = world.query([Transform, Model])
    const { ahead: [ax, ay, ah], right: [rx, ry], above: [ux, uy, uh] } = this
    for (const list of this.groups.values()) list.length = 0
    for (let i = 0; i < found.count; i++) {
      const e = found.entities[i], mesh = model.mesh[e]
      if (!mesh?.triangles.length) continue
      if (world.parents[e] < 0) {
        // Most things are far away or behind, and are left out before anything is calculated.
        const r = mesh.radius * transform.scale[e] + 60, dx = transform.x[e] - eye.x, dy = transform.y[e] - eye.y
        if (dx * dx + dy * dy > (sight + r) ** 2) continue
      }
      let list = this.groups.get(mesh)
      if (!list) this.groups.set(mesh, (list = []))
      list.push(e)
    }
    for (const [mesh, list] of this.groups) {
      if (!list.length) { this.groups.delete(mesh); continue }
      for (const casts of [true, false]) {
        const start = solids.count
        for (const e of list) {
          if (Boolean(model.shadow[e]) !== casts) continue
          const m = this.matrix(scene, world, e, blend)
          // Something that moves can reach farther than when it rests.
          const r = mesh.radius * Math.hypot(m[0], m[4], m[8]) * (mesh.skeleton ? 1.6 : 1)
          const dx = m[3] - eye.x, dy = m[7] - eye.y, dh = m[11] - eye.up
          const far = dx * ax + dy * ay + dh * ah
          const seen = far > -r && far < sight + r && Math.abs(dx * rx + dy * ry) < far * w + r * leanX && Math.abs(dx * ux + dy * uy + dh * uh) < far * h + r * leanY
          // Something beside the picture can throw a shadow into it.
          if (!seen && !(casts && Math.hypot(m[3] - camera.x, m[7] - camera.y) < this.shadows + r)) continue
          const o = solids.next()
          for (let k = 0; k < 12; k++) solids.things[o + k] = m[k]
          const clears = model.clears[e] * Math.hypot(m[0], m[4], m[8])
          solids.words[o + 12] = clears > 0 ? this.cleared(model.color[e], m[3], m[7], clears) : model.color[e]
          solids.things[o + 13] = model.glow[e]
          const moved = this.posed(world, e)
          if (moved && moved.first < 0) moved.first = solids.pose(moved.pose.rows)
          solids.things[o + 14] = moved ? moved.first : -1
        }
        if (solids.count > start) solids.batches.push({ mesh, start, count: solids.count - start, casts })
      }
    }
    const o = solids.next(), size = sight * 1.1
    solids.things.set([-size, 0, 0, eye.x, 0, size, 0, eye.y, 0, 0, size, eye.up], o)
    solids.words[o + 12] = 0xffffffff
    solids.things[o + 13] = -1
    solids.things[o + 14] = -1
    solids.batches.push({ mesh: HEAVEN, start: solids.count - 1, count: 1, casts: false })
    this.numbers(scene, blend, w, h)

    // On top: words in the world, and what belongs to the screen.
    let fits = true
    const l = world.store(Label), labels = world.query([Transform, Label])
    for (let i = 0; i < labels.count; i++) {
      const e = labels.entities[i]
      if (!l.text[e] || !atlas) continue
      const m = this.matrix(scene, world, e, blend)
      const dx = m[3] - eye.x, dy = m[7] - eye.y, dh = m[11] - eye.up, far = dx * ax + dy * ay + dh * ah
      if (far < NEAR || far > sight) continue
      fits = scene.paintLabel(quads, atlas, dpr, e, (dx * rx + dy * ry) / far * this.focus, -(dx * ux + dy * uy + dh * uh) / far * this.focus) && fits
    }
    const s = world.store(Shape), p = world.store(Sprite), at = place(), { bounds } = camera
    const flat = [Shape, Sprite].flatMap((type, kind) => {
      const { entities, count } = world.query([Transform, type])
      return Array.from({ length: count }, (_, i) => ({ e: entities[i], kind, z: (kind ? p : s).z[entities[i]] })).filter(({ e }) => {
        let root = e
        while (world.parents[root] >= 0) root = world.parents[root]
        return scene.isOverlay(root)
      })
    }).sort((a, b) => a.z - b.z || a.e - b.e)
    for (const { e, kind } of flat) {
      scene.drawnAt(e, blend, at)
      at.x += camera.viewX; at.y += camera.viewY
      scene.figure(quads, e, kind, at, bounds)
    }
    return fits
  }

  private numbers(scene: Scene, blend: number, w: number, h: number): void {
    const { eye, ahead, right, above, sight, sun, shadows } = this, out = this.solids.space, camera = this.camera!
    const row = (at: number, r: number, x: number, y: number, up: number, rest: number) => { out[at + r] = x; out[at + 4 + r] = y; out[at + 8 + r] = up; out[at + 12 + r] = rest }
    const dot = (a: readonly number[], x: number, y: number, up: number) => a[0] * x + a[1] * y + a[2] * up
    const put = (at: number, c: ColorInput | number, much: number, last: number) => {
      const [r, g, b] = channels(typeof c === 'number' ? c : color(c))
      out[at] = LINEAR[r] * much; out[at + 1] = LINEAR[g] * much; out[at + 2] = LINEAR[b] * much; out[at + 3] = last
    }
    const { x: ex, y: ey, up: eh } = eye
    // The camera shakes by moving the whole picture.
    const shakeX = -camera.viewX / this.focus / w, shakeY = camera.viewY / this.focus / h, deep = sight * 1.2 / (sight * 1.2 - NEAR)
    const back = -dot(ahead, ex, ey, eh)
    row(0, 0, right[0] / w + ahead[0] * shakeX, right[1] / w + ahead[1] * shakeX, right[2] / w + ahead[2] * shakeX, -dot(right, ex, ey, eh) / w + back * shakeX)
    row(0, 1, above[0] / h + ahead[0] * shakeY, above[1] / h + ahead[1] * shakeY, above[2] / h + ahead[2] * shakeY, -dot(above, ex, ey, eh) / h + back * shakeY)
    row(0, 2, ahead[0] * deep, ahead[1] * deep, ahead[2] * deep, (back - NEAR) * deep)
    row(0, 3, ahead[0], ahead[1], ahead[2], back)

    // What the sun sees: a square around the camera, moved in whole texels so that edges of shadows do not crawl.
    const c = Math.cos(sun.from), s = Math.sin(sun.from), ch = Math.cos(sun.high), sh = Math.sin(sun.high)
    const texel = shadows * 2 / SHADOW, long = shadows * 3
    const mx = camera.x, my = camera.y, mh = this.ground?.(mx, my) ?? 0
    const across = [s, -c, 0], over = [-c * sh, -s * sh, ch], to = [c * ch, s * ch, sh]
    const snap = (a: number[]) => Math.round(dot(a, mx, my, mh) / texel) * texel
    row(16, 0, across[0] / shadows, across[1] / shadows, 0, -snap(across) / shadows)
    row(16, 1, over[0] / shadows, over[1] / shadows, over[2] / shadows, -snap(over) / shadows)
    row(16, 2, -to[0] / long / 2, -to[1] / long / 2, -to[2] / long / 2, 0.5 + dot(to, mx, my, mh) / long / 2)
    row(16, 3, 0, 0, 0, 1)

    out[32] = ex; out[33] = ey; out[34] = eh; out[35] = sight
    out[36] = to[0]; out[37] = to[1]; out[38] = to[2]; out[39] = texel
    put(44, this.sky, 1, 0)
    // What comes back from the ground.
    put(48, scene.background, 0.35, 0)
    put(52, scene.background, 1, 1)

    // The lamps that matter most here.
    const { world } = scene, lamps = world.query([Transform, Light]), l = world.store(Light)
    const near: { e: number; far: number; x: number; y: number; up: number }[] = []
    for (let i = 0; i < lamps.count; i++) {
      const e = lamps.entities[i]
      if (l.strength[e] <= 0) continue
      const m = this.matrix(scene, world, e, blend)
      const far = Math.hypot(m[3] - mx, m[7] - my) - l.radius[e]
      if (far < sight) near.push({ e, far, x: m[3], y: m[7], up: m[11] })
    }
    near.sort((a, b) => a.far - b.far)
    near.length = Math.min(near.length, LAMPS)
    near.forEach(({ e, x, y, up }, i) => {
      const o = 56 + i * 8
      out[o] = x; out[o + 1] = y; out[o + 2] = up; out[o + 3] = l.radius[e]
      put(o + 4, l.color[e], l.strength[e] * 1.8, 0)
    })
    put(40, sun.color, Math.max(0, sun.strength) * 1.1 * Math.min(1, Math.max(0, sh * 6 + 0.3)), near.length)
  }
}

/** For `view` in a scene: a camera that stands in the world. */
export const perspective = (options?: PerspectiveOptions): Perspective => new Perspective(options)
