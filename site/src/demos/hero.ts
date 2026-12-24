import { animate, Animated, clip, Label, Scene, Sheet, Sprite, Transform } from 'glyde'
import heroes from '../../art/heroes.png'

const sheet = new Sheet(heroes, { frameWidth: 32, frameHeight: 32 })
const walk = clip([2, 0], 7)
const strike = clip([3, 4, 4, 4], 9, false)

export class Hero extends Scene {
  assets = [sheet]
  systems = [animate]
  private hero = this.world.spawn(
    Transform.with({ x: 90, y: 60 }),
    Sprite.with({ sheet, width: 128, height: 128, anchorY: 1 }),
    Animated.with({ clip: walk }),
  )
  private name = this.hero.spawn(Transform.with({ y: 18 }), Label.with({ text: 'Bram', size: 15 }))

  step(dt: number) {
    const at = this.hero.get(Transform)
    const sprite = this.hero.get(Sprite)
    const playing = this.hero.get(Animated)
    if (playing.clip === strike) {
      if (playing.time > 0.5) playing.clip = walk
      return
    }
    at.x += (sprite.flip ? 1 : -1) * 60 * dt
    if (Math.abs(at.x) > 130) { sprite.flip = at.x < 0; at.x = Math.sign(at.x) * 130 }
  }

  pointerDown() { Object.assign(this.hero.get(Animated), { clip: strike, time: 0 }) }
}
