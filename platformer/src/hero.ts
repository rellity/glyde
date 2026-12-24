import { Animated, Body, Mover, Sprite, Transform, type Clip, type Entity } from 'glyde'
import { hurt, idle, jump, run, sprites } from './look'
import type { Quarry } from './quarry'

const SPEED = 118, JUMP = 315, FALL = 330

/** The one the player moves. */
export class Hero {
  readonly entity: Entity
  readonly mover: Mover
  alive = true
  private facing = 1
  private thrown = false

  constructor(private scene: Quarry, x: number, y: number) {
    this.entity = scene.world.spawn(
      Transform.with({ x, y }),
      Body.with({ width: 9, height: 13, mass: 0 }),
      Sprite.with({ sheet: sprites, anchorY: 0.59, z: 5 }),
      Animated.with({ clip: idle }),
    )
    this.mover = new Mover(this.entity, { push: 0.45 })
  }
  get at() { return this.entity.get(Transform) }

  step(dt: number) {
    const { mover, scene: { input } } = this
    const want = this.alive ? Math.max(-1, Math.min(1, input.axis('left', 'right'))) : 0
    // Quick to start and to stop on the ground, a little less in the air.
    const grip = 1 - Math.exp(-dt * (mover.floor ? 18 : 9))
    mover.vx += (want * SPEED - mover.vx) * grip

    // A press just before landing counts, and so does one just after running off an edge.
    if (this.alive && input.pressed('jump', 0.1) && mover.air < 0.09 && mover.vy >= 0) {
      mover.vy = -JUMP
      mover.air = Infinity
      this.scene.sound('jump')
      this.scene.dust.burst(this.at.x, this.at.y + 7, 5, { angle: -Math.PI / 2, spread: 2.4 })
    }
    // Letting go early makes a small jump. A spring throws as far as it does.
    if (mover.vy >= 0) this.thrown = false
    const light = mover.vy >= 0 ? 1.15 : input.down('jump') || this.thrown || !this.alive ? 1 : 2.2
    mover.vy = Math.min(FALL, mover.vy + 900 * light * dt)
    mover.drop = this.alive && input.down('down')

    const falling = mover.vy, inAir = !mover.floor
    if (this.alive) mover.move(dt)
    else { this.at.y += mover.vy * dt; this.at.rotation += dt * 7 }
    if (inAir && mover.floor && falling > 120) {
      this.scene.sound('land')
      this.scene.dust.burst(this.at.x, this.at.y + 7, 6, { angle: -Math.PI / 2, spread: 3 })
    }
    this.look(want)
    this.scene.embers.stream(this.at.x, this.at.y - 7, 14, dt)
  }

  private look(want: number) {
    const { mover } = this
    if (want) this.facing = Math.sign(want)
    const sprite = this.entity.get(Sprite), state = this.entity.get(Animated)
    sprite.flip = this.facing < 0
    const next: Clip = !this.alive ? hurt : mover.air > 0.05 ? jump : Math.abs(mover.vx) > 12 || (want && mover.wall) ? run : idle
    if (state.clip !== next) { state.clip = next; state.time = 0 }
    state.speed = next === run ? Math.max(0.5, Math.abs(mover.vx) / SPEED) : 1
  }

  bounce(speed: number, thrown = false) { this.thrown = thrown; this.mover.vy = -speed; this.mover.air = Infinity }
  fall() { this.alive = false; this.mover.vy = -230 }
  /** Stand somewhere, as good as new. */
  put(x: number, y: number) {
    Object.assign(this.at, { x, y, rotation: 0 })
    this.alive = true
    this.mover.vx = this.mover.vy = 0
  }
}
