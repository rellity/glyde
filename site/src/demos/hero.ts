import { clip, Label, Scene, Sheet, Sprite } from 'glyde'
import heroes from '../../art/heroes.png'

const sheet = new Sheet(heroes, { frameWidth: 32, frameHeight: 32 })
const walk = clip([2, 0], 7)
const strike = clip([3, 4, 4, 4], 9, false)

export class Hero extends Scene {
  assets = [sheet]
  private hero = this.add(new Sprite(sheet, { x: 90, y: 60, width: 128, height: 128, anchorY: 1, clip: walk }))

  enter() { this.hero.add(new Label('Bram', { y: 18, size: 15 })) }

  step(dt: number) {
    const { hero } = this, { clip, time } = hero.animation!
    if (clip === strike) {
      if (time > 0.5) hero.play(walk)
      return
    }
    hero.x += (hero.flip ? 1 : -1) * 60 * dt
    if (Math.abs(hero.x) > 130) { hero.flip = hero.x < 0; hero.x = Math.sign(hero.x) * 130 }
  }

  pointerDown() { this.hero.play(strike, { restart: true }) }
}
