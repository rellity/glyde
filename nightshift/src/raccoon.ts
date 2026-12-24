import { Animated, Body, color, Mover, Sprite, Trail, Transform, type Entity } from 'glyde'
import { raccoon } from './look'
import type { Museum } from './museum'

export const WALK = 74, DASH = 235, DASH_SECONDS = 0.22
const REST = 0.75

/** The one the player moves. */
export class Raccoon {
  readonly entity: Entity
  readonly mover: Mover
  caught = false
  private way = { x: 0, y: 1 }
  private dashing = 0
  private rest = 0
  private facing: 'side' | 'up' | 'down' = 'down'

  constructor(private scene: Museum, x: number, y: number) {
    this.entity = scene.world.spawn(
      Transform.with({ x, y }), Body.with({ width: 10, height: 7, mass: 0, layer: scene.layers.hero }),
      Sprite.with({ sheet: raccoon.sheet, anchorY: 0.85, z: 6 }), Animated.with({ clip: raccoon.clips['idle-down'] }),
      Trail.with({ seconds: 0.28, width: 0, color: color('#7fb4ff90'), colorTo: 0, glow: true, z: 5 }),
    )
    this.mover = new Mover(this.entity)
  }
  get at() { return this.entity.get(Transform) }

  step(dt: number) {
    const { scene: { input }, mover } = this
    const sprite = this.entity.get(Sprite), trail = this.entity.get(Trail)
    let x = this.caught ? 0 : input.axis('left', 'right'), y = this.caught ? 0 : input.axis('up', 'down')
    const far = Math.hypot(x, y)
    // Not faster on the diagonal.
    if (far > 1) { x /= far; y /= far }
    if (far > 0.1) this.way = { x: x / Math.min(1, far), y: y / Math.min(1, far) }

    this.rest -= dt
    if (!this.caught && this.rest <= 0 && input.pressed('dash', 0.12)) {
      this.dashing = DASH_SECONDS
      this.rest = REST
      this.scene.noise(this.at.x, this.at.y)
    }
    this.dashing -= dt
    const fast = this.dashing > 0 && !this.caught
    mover.vx = fast ? this.way.x * DASH : x * WALK
    mover.vy = fast ? this.way.y * DASH : y * WALK
    mover.move(dt)
    trail.width = fast ? 9 : Math.max(0, trail.width - dt * 40)

    if (far > 0.1) {
      if (Math.abs(this.way.x) > Math.abs(this.way.y) * 0.9) { this.facing = 'side'; sprite.flip = this.way.x < 0 }
      else this.facing = this.way.y < 0 ? 'up' : 'down'
    }
    const clip = raccoon.clips[this.caught ? 'caught' : `${fast ? 'dash' : far > 0.1 ? 'run' : 'idle'}-${this.facing}`]
    const now = this.entity.get(Animated)
    if (now.clip !== clip) { now.clip = clip; now.time = 0 }
    sprite.z = 6 + this.at.y / 1e4
  }
}
