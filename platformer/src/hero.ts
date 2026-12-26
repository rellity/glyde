import { Mover, Sprite, type Clip } from 'glyde'
import { hurt, idle, jump, run, sprites } from './look'
import type { Quarry } from './quarry'

const SPEED = 118, JUMP = 315, FALL = 330

/** The one the player moves. */
export class Hero extends Sprite {
  readonly mover: Mover
  fallen = false
  private thrown = false

  constructor(private scene: Quarry, x: number, y: number) {
    super(sprites, { x, y, anchorY: 0.59, z: 5, clip: idle })
    this.mover = new Mover(scene.physics.add(this, { width: 9, height: 13, mass: 0 }), { push: 0.45 })
  }

  step(dt: number) {
    const { mover, scene: { input } } = this
    const want = this.fallen ? 0 : Math.max(-1, Math.min(1, input.axis('left', 'right')))
    // Quick to start and to stop on the ground, a little less in the air.
    const grip = 1 - Math.exp(-dt * (mover.floor ? 18 : 9))
    mover.vx += (want * SPEED - mover.vx) * grip

    // A press just before landing counts, and so does one just after running off an edge.
    if (!this.fallen && input.pressed('jump', 0.1) && mover.air < 0.09 && mover.vy >= 0) {
      mover.vy = -JUMP
      mover.air = Infinity
      this.scene.sound('jump')
      this.scene.dust.burst(this.x, this.y + 7, 5, { angle: -Math.PI / 2, spread: 2.4 })
    }
    // Letting go early makes a small jump. A spring throws as far as it does.
    if (mover.vy >= 0) this.thrown = false
    const light = mover.vy >= 0 ? 1.15 : input.down('jump') || this.thrown || this.fallen ? 1 : 2.2
    mover.vy = Math.min(FALL, mover.vy + 900 * light * dt)
    mover.drop = !this.fallen && input.down('down')

    const falling = mover.vy, inAir = !mover.floor
    if (this.fallen) { this.y += mover.vy * dt; this.rotation += dt * 7 }
    else mover.move(dt)
    if (inAir && mover.floor && falling > 120) {
      this.scene.sound('land')
      this.scene.dust.burst(this.x, this.y + 7, 6, { angle: -Math.PI / 2, spread: 3 })
    }
    this.look(want)
    this.scene.embers.stream(this.x, this.y - 7, 14, dt)
  }

  private look(want: number) {
    const { mover } = this
    if (want) this.flip = want < 0
    const next: Clip = this.fallen ? hurt : mover.air > 0.05 ? jump : Math.abs(mover.vx) > 12 || (want && mover.wall) ? run : idle
    this.play(next, { speed: next === run ? Math.max(0.5, Math.abs(mover.vx) / SPEED) : 1 })
  }

  bounce(speed: number, thrown = false) { this.thrown = thrown; this.mover.vy = -speed; this.mover.air = Infinity }
  fall() { this.fallen = true; this.mover.vy = -230 }
  /** Stand somewhere, as good as new. */
  put(x: number, y: number) {
    Object.assign(this, { x, y, rotation: 0 })
    this.fallen = false
    this.mover.vx = this.mover.vy = 0
  }
}
