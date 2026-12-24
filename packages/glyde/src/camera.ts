import type { Entity } from './ecs/world'
import type { Bounds } from './physics'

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
  zoom = 1
  /** Screen size in CSS pixels. */
  width = 800
  height = 600
  /** Never shows what is outside, such as the end of a level. */
  limits: Bounds | null = null

  private target: { entity: Entity; options: FollowOptions; fresh: boolean; x: number; y: number; aheadX: number; aheadY: number } | null = null
  private trembling = 0
  private fade = 0
  private time = 0
  private offX = 0
  private offY = 0

  /** Keep something in view. `null` lets go of it. */
  follow(entity: Entity | null, options: FollowOptions = { smooth: 0.1 }): void {
    this.target = entity && { entity, options, fresh: true, x: 0, y: 0, aheadX: 0, aheadY: 0 }
  }

  /** Tremble, up to `strength` units of the world, and calm down within `seconds`. A weaker one does not end a stronger one. */
  shake(strength: number, seconds = 0.4): void {
    if (strength < this.trembling) return
    this.trembling = strength
    this.fade = strength / Math.max(seconds, 1e-3)
  }

  /** The scene calls this for each frame, with where the target is drawn. */
  update(dt: number, placeOf: (entity: Entity) => { x: number; y: number }): void {
    const t = this.target
    if (t && !t.entity.alive) this.target = null
    else if (t) {
      const { smooth = 0, ahead = 0, restX = 0, restY = 0 } = t.options
      const { x, y } = placeOf(t.entity)
      if (t.fresh) { t.x = x; t.y = y; this.x = x; this.y = y }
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
    const half = screen / this.zoom / 2
    // A level smaller than the screen goes in the middle.
    return high - low <= half * 2 ? (low + high) / 2 : Math.max(low + half, Math.min(high - half, at))
  }
  /** Where it really looks, with the limits and the shaking. */
  get viewX(): number { return this.inside(this.x, this.limits?.left, this.limits?.right, this.width) + this.offX }
  get viewY(): number { return this.inside(this.y, this.limits?.top, this.limits?.bottom, this.height) + this.offY }

  get bounds(): Bounds {
    const w = this.width / this.zoom / 2, h = this.height / this.zoom / 2
    const { viewX: x, viewY: y } = this
    return { left: x - w, top: y - h, right: x + w, bottom: y + h }
  }
  /** Zoom so that at least this much of the world fits into the given part of the screen. */
  fit(width: number, height: number, screenWidth = this.width, screenHeight = this.height): void {
    this.zoom = Math.max(0.01, Math.min(screenWidth / width, screenHeight / height))
  }
  toWorld(screenX: number, screenY: number): { x: number; y: number } {
    return { x: (screenX - this.width / 2) / this.zoom + this.viewX, y: (screenY - this.height / 2) / this.zoom + this.viewY }
  }
}
