import { alpha, Animated, color, Label, mix, path, ray, Sprite, Transform, type Entity, type Script, type Task } from 'glyde'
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
export class Guard {
  readonly entity: Entity
  mood: Mood = 'calm'
  /** Where they look, as an angle. */
  looks = Math.PI / 2
  /** How sure they are that somebody is there, from 0 to 1. */
  notice = 0
  private mind!: Task
  private sign: Entity
  private light: Fan
  private moving = false
  private walked = 0
  /** Where the raccoon was seen last. */
  private last: Point = { x: 0, y: 0 }

  constructor(private scene: Museum, private route: readonly Point[]) {
    const { world } = scene
    this.entity = world.spawn(Transform.with(route[0]), Sprite.with({ sheet: guard.sheet, anchorY: 0.85, z: 6 }), Animated.with({ clip: guard.clips['idle-down'] }))
    this.sign = this.entity.spawn(Transform.with({ y: -27 }), Label.with({ font: jersey, size: 15, shadow: color('#10121fc0'), z: 8 }))
    this.light = new Fan(world, 22, REACH, SPREAD, 4)
    this.begin(this.patrol())
  }
  get at() { return this.entity.get(Transform) }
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
      if (lost < 0.35) this.last = { x: this.scene.hero.at.x, y: this.scene.hero.at.y }
      if ((next -= dt) <= 0) { way = path(this.scene.plan, this.at, this.last, { size: 9 }) ?? []; next = 0.15 }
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
    const far = this.route.map((p) => Math.hypot(p.x - this.at.x, p.y - this.at.y))
    this.begin(this.patrol(far.indexOf(Math.min(...far))))
  }

  private *walk(to: Point, speed: number): Script {
    for (const p of path(this.scene.plan, this.at, to, { size: 12 }) ?? []) while (!this.toward(p, speed, yield)) { /* on the way */ }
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
    const { at } = this
    const x = to.x - at.x, y = to.y - at.y, far = Math.hypot(x, y), go = Math.min(far, speed * dt)
    if (far < 0.01) return true
    at.x += x / far * go
    at.y += y / far * go
    this.turn(Math.atan2(y, x), dt * (speed > WALK ? 10 : 5))
    this.moving = true
    if ((this.walked += go) > (speed === RUN ? 24 : 17)) {
      this.walked = 0
      this.scene.sound('step', { at: this.entity, reach: 210, volume: speed === RUN ? 1 : 0.7, rate: 0.92 + this.scene.world.random() * 0.16 })
    }
    return false
  }
  private turn(to: number, most: number) {
    const d = Math.atan2(Math.sin(to - this.looks), Math.cos(to - this.looks))
    this.looks += Math.max(-most, Math.min(most, d))
  }

  // --------------------------------------------------- what they notice

  sees(p: Point = this.scene.hero.at): boolean {
    const { at, scene } = this
    const x = p.x - at.x, y = p.y - at.y, far = Math.hypot(x, y)
    if (far > REACH) return false
    const off = Math.atan2(y, x) - this.looks
    if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > SPREAD / 2) return false
    return !ray(scene.world, at, p, { hits: scene.layers.tall })
  }
  hear(p: Point) {
    if (this.mood === 'chase' || Math.hypot(p.x - this.at.x, p.y - this.at.y) > 92) return
    this.wonder(p)
  }
  private wonder(p: Point) {
    if (this.mood === 'calm') this.scene.sound('hmm', { at: this.entity, reach: 400 })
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
    const { scene, at } = this
    if (!scene.over) {
      if (this.sees()) {
        const far = Math.hypot(scene.hero.at.x - at.x, scene.hero.at.y - at.y) / REACH
        const before = this.notice
        // Near ones are clear at once. Far away it takes a moment.
        this.notice = Math.min(1, before + dt / (0.12 + far * 0.75))
        if (this.notice >= 1) this.alarm(scene.hero.at)
        else if (before < 0.4 && this.notice >= 0.4 && this.mood === 'calm') this.wonder(scene.hero.at)
        else if (this.mood === 'wary') this.turn(Math.atan2(scene.hero.at.y - at.y, scene.hero.at.x - at.x), dt * 4)
      } else this.notice = Math.max(0, this.notice - dt * 0.6)
      if (Math.hypot(scene.hero.at.x - at.x, scene.hero.at.y - at.y) < GRAB) scene.caught()
    }

    const label = this.sign.get(Label)
    label.text = this.mood === 'chase' ? '!' : this.mood === 'wary' ? '?' : ''
    label.color = LIGHT[this.mood]

    const sprite = this.entity.get(Sprite), now = this.entity.get(Animated)
    const c = Math.cos(this.looks), s = Math.sin(this.looks)
    const facing = Math.abs(c) > 0.6 ? 'side' : s < 0 ? 'up' : 'down'
    sprite.flip = facing === 'side' && c < 0
    sprite.z = 6 + at.y / 1e4
    const clip = guard.clips[`${this.moving ? 'walk' : 'idle'}-${facing}`]
    if (now.clip !== clip) { now.clip = clip; now.time = 0 }
    now.speed = this.mood === 'chase' ? 2 : 1
    this.moving = false

    const { left, right, top, bottom } = scene.camera.bounds
    if (at.x > left - REACH && at.x < right + REACH && at.y > top - REACH && at.y < bottom + REACH) {
      const tint = this.mood === 'calm' ? mix(LIGHT.calm, LIGHT.wary, this.notice) : LIGHT[this.mood]
      this.light.aim(at.x, at.y - 3, this.looks, alpha(tint, 0.4), (a) => scene.free(at.x, at.y - 3, a, REACH))
    }
  }
}
