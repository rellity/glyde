import { Mover, Sprite, Trail } from 'glyde'
import { raccoon } from './look'
import type { Museum } from './museum'

export const WALK = 74, DASH = 235, DASH_SECONDS = 0.22
const REST = 0.75

/** The one the player moves. */
export class Raccoon extends Sprite {
  readonly mover: Mover
  caught = false
  private way = { x: 0, y: 1 }
  private dashing = 0
  private rest = 0
  // Under the dust.
  private trail = this.add(new Trail({ seconds: 0.28, width: 0, color: '#7fb4ff90', colorTo: 0, glow: true, z: -1.1 }))
  private facing: 'side' | 'up' | 'down' = 'down'

  constructor(private scene: Museum, x: number, y: number) {
    super(raccoon.sheet, { x, y, anchorY: 0.85, z: 6, clip: raccoon.clips['idle-down'] })
    this.mover = new Mover(scene.physics.add(this, { width: 10, height: 7, mass: 0, layer: scene.layers.hero }))
  }

  step(dt: number) {
    const { scene: { input }, mover, trail } = this
    let x = this.caught ? 0 : input.axis('left', 'right'), y = this.caught ? 0 : input.axis('up', 'down')
    const far = Math.hypot(x, y)
    // Not faster on the diagonal.
    if (far > 1) { x /= far; y /= far }
    if (far > 0.1) this.way = { x: x / Math.min(1, far), y: y / Math.min(1, far) }

    this.rest -= dt
    if (!this.caught && this.rest <= 0 && input.pressed('dash', 0.12)) {
      this.dashing = DASH_SECONDS
      this.rest = REST
      this.scene.noise(this.x, this.y)
    }
    this.dashing -= dt
    const fast = this.dashing > 0 && !this.caught
    mover.vx = fast ? this.way.x * DASH : x * WALK
    mover.vy = fast ? this.way.y * DASH : y * WALK
    mover.move(dt)
    trail.width = fast ? 9 : Math.max(0, trail.width - dt * 40)

    if (far > 0.1) {
      if (Math.abs(this.way.x) > Math.abs(this.way.y) * 0.9) { this.facing = 'side'; this.flip = this.way.x < 0 }
      else this.facing = this.way.y < 0 ? 'up' : 'down'
    }
    this.play(raccoon.clips[this.caught ? 'caught' : `${fast ? 'dash' : far > 0.1 ? 'run' : 'idle'}-${this.facing}`])
    this.z = 6 + this.y / 1e4
  }
}
