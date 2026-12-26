import { Circle, clamp, type Pen, random, Scene, type Script, signal, tween } from 'glyde'
import { GOLD, HIGH, near, ORANGE, type Point, SPEED, steer, WIDE, words } from './rules'

// One of it, with a life of its own: a class.
class Hero extends Circle {
  constructor() { super(8, ORANGE, { x: -150, z: 1 }) }
  walk({ x, y }: Point, dt: number) {
    this.x = clamp(this.x + x * SPEED * dt, -WIDE, WIDE)
    this.y = clamp(this.y + y * SPEED * dt, -HIGH, HIGH)
  }
}

export class Mixed extends Scene {
  private hero = this.add(new Hero())
  private boss = this.add(new Circle(18, '#e5484d'))
  private way = steer(this)
  private dice = random(7)
  // Hundreds of the same: plain data, drawn in one go.
  private coins = Array.from({ length: 500 }, () => ({ x: (this.dice() * 2 - 1) * WIDE, y: (this.dice() * 2 - 1) * HIGH }))
  // What the interface shows: a signal.
  private score = signal(0)

  enter() { this.play(this.hunt()) }
  // First this, then that: a script.
  private *hunt(): Script {
    const { boss, hero } = this
    for (;;) {
      yield* tween(boss, { radius: 24 }, 0.6)
      const to = { x: hero.x, y: hero.y }
      yield* tween(boss, { ...to, radius: 14 }, 0.5)
      if (near(boss, hero, 22)) { hero.x = -150; hero.y = 0 }
      yield 0.8
    }
  }
  step(dt: number) {
    this.hero.walk(this.way(this.hero), dt)
    const left = this.coins.filter((c) => !near(c, this.hero, 12))
    this.score.value += this.coins.length - left.length
    this.coins = left
  }
  draw(g: Pen) { for (const c of this.coins) g.circle(c.x, c.y, 2, GOLD) }
  ui() { return words(() => `${this.score.value} of 500`) }
}
