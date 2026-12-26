import { Circle, clamp, Rect, Scene, signal } from 'glyde'
import { blinks, COINS, GOLD, GREEN, HIGH, near, ORANGE, type Point, SAFE, SLIMES, SPEED, steer, tell, WIDE, words } from './rules'

// Each kind of thing is a class that extends what it looks like, so it has its place and its rules in one.
class Coin extends Circle {
  constructor(at: Point) { super(5, GOLD, at) }
}

class Slime extends Rect {
  constructor(at: Point, private speed: number) { super(20, 14, GREEN, { x: at.x, y: at.y, radius: 6 }) }
  walk(dt: number) {
    this.x += this.speed * dt
    if (Math.abs(this.x) > WIDE) this.speed = -Math.sign(this.x) * Math.abs(this.speed)
  }
}

class Hero extends Circle {
  hearts = 3
  private safe = 0
  constructor() { super(8, ORANGE, { z: 1 }) }
  walk(way: Point, dt: number) {
    this.x = clamp(this.x + way.x * SPEED * dt, -WIDE, WIDE)
    this.y = clamp(this.y + way.y * SPEED * dt, -HIGH, HIGH)
    this.safe = Math.max(0, this.safe - dt)
    this.visible = !blinks(this.safe)
  }
  hit() {
    if (this.safe > 0) return
    this.hearts--
    this.safe = SAFE
    this.visible = !blinks(this.safe)
  }
}

export class Classes extends Scene {
  private hero!: Hero
  private coins: Coin[] = []
  private slimes: Slime[] = []
  private way = steer(this)
  private said = signal('')

  enter() { this.begin() }
  private begin() {
    this.things.clear()
    this.coins = COINS.map((at) => this.add(new Coin(at)))
    this.slimes = SLIMES.map((s) => this.add(new Slime(s, s.speed)))
    this.hero = this.add(new Hero())
  }
  step(dt: number) {
    const { hero, slimes } = this
    if (this.coins.length && hero.hearts) {
      hero.walk(this.way(hero), dt)
      for (const s of slimes) s.walk(dt)
      for (const c of this.coins) if (near(c, hero, 14)) c.remove()
      this.coins = this.coins.filter((c) => c.alive)
      if (slimes.some((s) => near(s, hero, 15))) hero.hit()
    } else if (this.input.pressed('again')) this.begin()
    this.said.value = tell(this.coins.length, this.hero.hearts)
  }
  ui() { return words(() => this.said.value) }
}
