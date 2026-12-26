import { Circle, clamp, Rect, Scene, type Script, signal } from 'glyde'
import { blinks, COINS, GOLD, GREEN, HIGH, near, ORANGE, SAFE, SLIMES, SPEED, steer, tell, WIDE, words } from './rules'

// The game is always in exactly one state. Each says what happens in it, and which one comes next, if any.
type Name = 'walking' | 'hurt' | 'over'
interface State { enter?(): void; step(dt: number): Name | void }

export class Machine extends Scene {
  private hero = new Circle(8, ORANGE, { z: 1 })
  private coins: Circle[] = []
  private slimes: Rect[] = []
  private hearts = 3
  private safe = 0
  private way = steer(this)
  private said = signal('')

  private states: Record<Name, State> = {
    walking: {
      step: (dt) => {
        this.walk(dt)
        return this.coins.length ? this.meet() : 'over'
      },
    },
    hurt: {
      enter: () => { this.safe = SAFE },
      step: (dt) => {
        this.safe = Math.max(0, this.safe - dt)
        this.hero.visible = !blinks(this.safe)
        this.walk(dt)
        if (!this.coins.length) return 'over'
        if (this.safe === 0) return this.meet() ?? 'walking'
      },
    },
    over: {
      enter: () => { this.stopScripts() },
      step: () => {
        if (!this.input.pressed('again')) return
        this.begin()
        return 'walking'
      },
    },
  }
  private state: State = this.states.walking
  private to(next: Name) { this.state = this.states[next]; this.state.enter?.() }

  enter() { this.begin() }
  private begin() {
    this.things.clear()
    this.coins = COINS.map((at) => this.add(new Circle(5, GOLD, at)))
    this.slimes = SLIMES.map(({ x, y }) => this.add(new Rect(20, 14, GREEN, { x, y, radius: 6 })))
    this.slimes.forEach((s, i) => this.play(this.patrol(s, SLIMES[i].speed)))
    this.add(Object.assign(this.hero, { x: 0, y: 0, visible: true }))
    this.hearts = 3
  }
  step(dt: number) {
    const next = this.state.step(dt)
    if (next) this.to(next)
    this.said.value = tell(this.coins.length, this.hearts)
  }
  /** Is a slime here, and what comes of it? */
  private meet(): Name | void {
    if (this.slimes.some((s) => near(s, this.hero, 15))) return --this.hearts ? 'hurt' : 'over'
  }

  /** A script is a state machine too, written from top to bottom: each `yield` waits for the next step. */
  private *patrol(slime: Rect, speed: number): Script {
    for (;;) {
      slime.x += speed / this.stepRate
      if (Math.abs(slime.x) > WIDE) speed = -Math.sign(slime.x) * Math.abs(speed)
      yield
    }
  }
  private walk(dt: number) {
    const { hero } = this, { x, y } = this.way(hero)
    hero.x = clamp(hero.x + x * SPEED * dt, -WIDE, WIDE)
    hero.y = clamp(hero.y + y * SPEED * dt, -HIGH, HIGH)
    for (const c of this.coins) if (near(c, hero, 14)) c.remove()
    this.coins = this.coins.filter((c) => c.alive)
  }
  ui() { return words(() => this.said.value) }
}
