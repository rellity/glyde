import type { Isometric } from './iso/view'
import type { Bounds } from './physics'
import { present, type At } from './thing'

export interface FollowOptions {
  /** Seconds until half of the way is done. 0 sticks to it. */
  smooth?: number
  /** Look this many seconds ahead, in the direction it moves. */
  ahead?: number
  /** Leaves the camera alone while it is less than this far from the middle. */
  restX?: number
  restY?: number
}

const STILL = 1e-3

/** What part of the world is on screen. World (0, 0) is in the middle by default. */
export class Camera {
  x = 0
  y = 0
  /** Which floor it looks at, with an `isometric` view. In between on stairs. */
  floor = 0
  /** The scene sets it, from its own `view`. */
  view: Isometric | null = null
  zoom = 1
  /** Screen size in CSS pixels. */
  width = 800
  height = 600
  /** Never shows what is outside, such as the end of a level. */
  limits: Bounds | null = null

  /** Looks this far beside what it follows, in parts of the screen: 0.25 to the right puts that a quarter to the left. For a menu that covers one side. */
  shiftX = 0
  shiftY = 0

  private target: { thing: At; options: FollowOptions; fresh: boolean; x: number; y: number; aheadX: number; aheadY: number; floor: number } | null = null
  private trembling = 0
  private fade = 0
  private time = 0
  private offX = 0
  private offY = 0

  /** Keep something in view: a thing, or anything with an `x` and a `y`. `null` lets go of it. */
  follow(thing: At | null, options: FollowOptions = { smooth: 0.1 }): void {
    this.target = thing && { thing, options, fresh: true, x: 0, y: 0, aheadX: 0, aheadY: 0, floor: 0 }
  }

  /** Tremble, up to `strength` units of the world, and calm down within `seconds`. A weaker one does not end a stronger one. */
  shake(strength: number, seconds = 0.4): void {
    if (strength < this.trembling) return
    this.trembling = strength
    this.fade = strength / Math.max(seconds, 1e-3)
  }

  /** The scene calls this for each frame, with where the target is drawn. */
  update(dt: number, placeOf: (thing: At) => { x: number; y: number; floor?: number; up?: number }): void {
    const t = this.target
    if (t && !present(t.thing)) this.target = null
    else if (t) {
      const { smooth = 0, ahead = 0, restX = 0, restY = 0 } = t.options
      const { x, y, floor = 0, up = 0 } = placeOf(t.thing)
      const high = this.view ? floor + up / this.view.level : 0
      t.floor = Math.round(high)
      if (t.fresh) { t.x = x; t.y = y; this.x = x; this.y = y; this.floor = high }
      else if (dt > 0) {
        const soft = 1 - 0.5 ** (dt / 0.25)
        t.aheadX += ((x - t.x) / dt * ahead - t.aheadX) * soft
        t.aheadY += ((y - t.y) / dt * ahead - t.aheadY) * soft
        t.x = x; t.y = y
        const part = smooth > 0 ? 1 - 0.5 ** (dt / smooth) : 1
        const toward = (from: number, to: number, rest: number) => {
          const d = to - from
          const move = Math.sign(d) * Math.max(0, Math.abs(d) - rest) * part
          return Math.abs(move) < STILL ? from : from + move
        }
        this.x = toward(this.x, x + t.aheadX, restX)
        this.y = toward(this.y, y + t.aheadY, restY)
        this.floor += Math.abs(high - this.floor) < STILL ? 0 : (high - this.floor) * part
      }
      t.fresh = false
      // Kept inside here too, or it would have to come back from far outside before anything moves.
      this.x = this.inside(this.x, this.limits?.left, this.limits?.right, this.width)
      this.y = this.inside(this.y, this.limits?.top, this.limits?.bottom, this.height)
    }
    this.time += dt
    const far = this.trembling
    this.offX = far && far * Math.sin(this.time * 71) * Math.cos(this.time * 23)
    this.offY = far && far * Math.sin(this.time * 83 + 1) * Math.cos(this.time * 19)
    this.trembling = Math.max(0, far - this.fade * dt)
  }

  private inside(at: number, low: number | undefined, high: number | undefined, screen: number): number {
    if (low === undefined || high === undefined) return at
    // Seen at an angle, the edges of a level are not those of the screen: only the middle stays inside.
    const half = this.view ? 0 : screen / this.zoom / 2
    // A level smaller than the screen goes in the middle.
    return high - low <= half * 2 ? (low + high) / 2 : Math.max(low + half, Math.min(high - half, at))
  }
  /** The middle of the picture, with the limits and the shaking. In the world, or with a `view` on its flat picture. */
  get viewX(): number { return this.picture().x }
  get viewY(): number { return this.picture().y }
  private picture(): { x: number; y: number } {
    const right = this.shiftX * this.width / this.zoom, down = this.shiftY * this.height / this.zoom
    const aside = this.view ? 0 : 1
    const x = this.inside(this.x + right * aside, this.limits?.left, this.limits?.right, this.width), y = this.inside(this.y + down * aside, this.limits?.top, this.limits?.bottom, this.height)
    const at = this.view ? this.view.project(x, y, this.floor) : { x, y }
    if (this.view) { at.x += right; at.y += down }
    at.x += this.offX
    at.y += this.offY
    return at
  }

  /** The part of the picture that is on screen. */
  get bounds(): Bounds {
    const w = this.width / this.zoom / 2, h = this.height / this.zoom / 2
    const { viewX: x, viewY: y } = this
    return { left: x - w, top: y - h, right: x + w, bottom: y + h }
  }
  /** Zoom so that at least this much of the world fits into the given part of the screen. */
  fit(width: number, height: number, screenWidth = this.width, screenHeight = this.height): void {
    this.zoom = Math.max(0.01, Math.min(screenWidth / width, screenHeight / height))
  }
  /** What is under a point of the screen. With a `view` that depends on the floor. It takes the one that the camera follows, unless you say another. */
  toWorld(screenX: number, screenY: number, floor = this.target?.floor ?? Math.round(this.floor)): { x: number; y: number } {
    const at = this.picture()
    at.x += (screenX - this.width / 2) / this.zoom
    at.y += (screenY - this.height / 2) / this.zoom
    return this.view ? this.view.unproject(at.x, at.y, floor) : at
  }
  /** The other way round: where a place in the world is on the screen. */
  toScreen(x: number, y: number, floor = 0, up = 0): { x: number; y: number } {
    const at = this.view ? this.view.project(x, y, floor, up) : { x, y }
    const middle = this.picture()
    return { x: (at.x - middle.x) * this.zoom + this.width / 2, y: (at.y - middle.y) * this.zoom + this.height / 2 }
  }
  /** How far away something is heard, and how far to the side. */
  hear(x: number, y: number): { far: number; side: number } {
    const { view } = this
    const dx = x - (view ? this.x : this.viewX), dy = y - (view ? this.y : this.viewY)
    return { far: Math.hypot(dx, dy), side: view ? (dx - dy) * Math.SQRT1_2 : dx }
  }
}
