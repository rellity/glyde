import { alpha, color, Label, mix, path, Sprite, type Script, type Task } from 'glyde'
import { Fan, guard, jersey, PAINT } from './look'
import type { Museum } from './museum'

const SPREAD = 1.05, REACH = 104
const WALK = 40, HURRY = 56, RUN = 85
/** Closer than this, they have you. */
export const GRAB = 11

interface Point { x: number; y: number }
type Mood = 'calm' | 'wary' | 'chase'
const LIGHT = { calm: color(PAINT.calm), wary: color(PAINT.wary), chase: color(PAINT.chase) }

/** Goes round, looks, hears and runs. What one does is a script, and a change of mood starts another. */
export class Guard extends Sprite {
  mood: Mood = 'calm'
  /** Where they look, as an angle. */
  looks = Math.PI / 2
  /** How sure they are that somebody is there, from 0 to 1. */
  notice = 0
  private mind!: Task
  private sign = this.add(new Label('', { y: -27, font: jersey, size: 15, shadow: '#10121fc0', z: 2 }))
  private light: Fan
  private moving = false
  private walked = 0
  /** Where the raccoon was seen last. */
  private last: Point = { x: 0, y: 0 }

  constructor(private scene: Museum, private route: readonly Point[]) {
    super(guard.sheet, { ...route[0], anchorY: 0.85, z: 6, clip: guard.clips['idle-down'] })
    this.light = new Fan(scene, 22, REACH, SPREAD, 4)
    this.begin(this.patrol())
  }
  private begin(script: Script) { this.mind?.stop(); this.mind = this.scene.play(script) }

  // ------------------------------------------------------- what they do

  private *patrol(from = 0): Script {
    for (let i = from; ; i = (i + 1) % this.route.length) {
      yield* this.walk(this.route[i], WALK)
      yield* this.look(0.6, 0.45)
    }
  }
  /** Something was there. Go and see. */
  private *check(to: Point): Script {
    yield 0.35
    yield* this.walk(to, HURRY)
    yield* this.look(1.1, 0.8)
    yield* this.look(1.1, 0.8)
    this.calm()
  }
  private *chase(): Script {
    let way: Point[] = [], next = 0
    for (let lost = 0; lost < 1;) {
      const dt = yield
      lost = this.sees() ? 0 : lost + dt
      // For a moment they know which way you went.
      if (lost < 0.35) this.last = { x: this.scene.hero.x, y: this.scene.hero.y }
      if ((next -= dt) <= 0) { way = path(this.scene.plan, this, this.last, { size: 9 }) ?? []; next = 0.15 }
      while (way.length && this.toward(way[0], RUN, dt)) way.shift()
    }
    this.mood = 'wary'
    this.scene.moods()
    yield* this.walk(this.last, HURRY)
    for (let i = 0; i < 3; i++) yield* this.look(1.5, 0.7)
    this.calm()
  }
  private calm() {
    this.mood = 'calm'
    this.scene.moods()
    // Go on where it is nearest.
    const far = this.route.map((p) => Math.hypot(p.x - this.x, p.y - this.y))
    this.begin(this.patrol(far.indexOf(Math.min(...far))))
  }

  private *walk(to: Point, speed: number): Script {
    for (const p of path(this.scene.plan, this, to, { size: 12 }) ?? []) while (!this.toward(p, speed, yield)) { /* on the way */ }
  }
  /** To one side, to the other, and back. */
  private *look(wide: number, seconds: number): Script {
    const middle = this.looks
    for (const side of [-wide, wide, 0]) {
      for (let t = 0; t < seconds; ) {
        const dt = yield
        t += dt
        this.turn(middle + side, dt * 3.2)
      }
    }
  }
  /** One step on the way. True when they are there. */
  private toward(to: Point, speed: number, dt: number): boolean {
    const x = to.x - this.x, y = to.y - this.y, far = Math.hypot(x, y), go = Math.min(far, speed * dt)
    if (far < 0.01) return true
    this.x += x / far * go
    this.y += y / far * go
    this.turn(Math.atan2(y, x), dt * (speed > WALK ? 10 : 5))
    this.moving = true
    if ((this.walked += go) > (speed === RUN ? 24 : 17)) {
      this.walked = 0
      this.scene.sound('step', { at: this, reach: 210, volume: speed === RUN ? 1 : 0.7, rate: 0.92 + this.scene.dice() * 0.16 })
    }
    return false
  }
  private turn(to: number, most: number) {
    const d = Math.atan2(Math.sin(to - this.looks), Math.cos(to - this.looks))
    this.looks += Math.max(-most, Math.min(most, d))
  }

  // --------------------------------------------------- what they notice

  sees(p: Point = this.scene.hero): boolean {
    const { scene } = this
    const x = p.x - this.x, y = p.y - this.y, far = Math.hypot(x, y)
    if (far > REACH) return false
    const off = Math.atan2(y, x) - this.looks
    if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > SPREAD / 2) return false
    return !scene.physics.ray(this, p, { hits: scene.layers.tall })
  }
  hear(p: Point) {
    if (this.mood === 'chase' || Math.hypot(p.x - this.x, p.y - this.y) > 92) return
    this.wonder(p)
  }
  private wonder(p: Point) {
    if (this.mood === 'calm') this.scene.sound('hmm', { at: this, reach: 400 })
    this.mood = 'wary'
    this.begin(this.check({ x: p.x, y: p.y }))
    this.scene.moods()
  }
  alarm(p: Point) {
    this.last = { x: p.x, y: p.y }
    if (this.mood === 'chase') return
    this.mood = 'chase'
    this.scene.seen(this)
    this.begin(this.chase())
    this.scene.moods()
  }

  step(dt: number) {
    const { scene } = this
    if (!scene.over) {
      if (this.sees()) {
        const far = Math.hypot(scene.hero.x - this.x, scene.hero.y - this.y) / REACH
        const before = this.notice
        // Near ones are clear at once. Far away it takes a moment.
        this.notice = Math.min(1, before + dt / (0.12 + far * 0.75))
        if (this.notice >= 1) this.alarm(scene.hero)
        else if (before < 0.4 && this.notice >= 0.4 && this.mood === 'calm') this.wonder(scene.hero)
        else if (this.mood === 'wary') this.turn(Math.atan2(scene.hero.y - this.y, scene.hero.x - this.x), dt * 4)
      } else this.notice = Math.max(0, this.notice - dt * 0.6)
      if (Math.hypot(scene.hero.x - this.x, scene.hero.y - this.y) < GRAB) scene.caught()
    }

    this.sign.text = this.mood === 'chase' ? '!' : this.mood === 'wary' ? '?' : ''
    this.sign.color = LIGHT[this.mood]

    const c = Math.cos(this.looks), s = Math.sin(this.looks)
    const facing = Math.abs(c) > 0.6 ? 'side' : s < 0 ? 'up' : 'down'
    this.flip = facing === 'side' && c < 0
    this.z = 6 + this.y / 1e4
    this.play(guard.clips[`${this.moving ? 'walk' : 'idle'}-${facing}`], { speed: this.mood === 'chase' ? 2 : 1 })
    this.moving = false

    const { left, right, top, bottom } = scene.camera.bounds
    if (this.x > left - REACH && this.x < right + REACH && this.y > top - REACH && this.y < bottom + REACH) {
      const tint = this.mood === 'calm' ? mix(LIGHT.calm, LIGHT.wary, this.notice) : LIGHT[this.mood]
      this.light.aim(this.x, this.y - 3, this.looks, alpha(tint, 0.4), (a) => scene.free(this.x, this.y - 3, a, REACH))
    }
  }
}
