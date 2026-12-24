// The level. It comes from src/level.json, which the Tiled editor can open.

import { animate, Animated, Body, Component, computed, Mover, Particles, Physics, rect, Scene, Shape, signal, Sprite, System, tiled, Tiles, Transform, type Entity, type Script, type TiledObject } from 'glyde'
import { Hero } from './hero'
import map from './level.json'
import { fire, FRAME, hills, shine, slide, sounds, sprites, tiles } from './look'
import { best, keys } from './store'
import { Screen, take } from './ui'

// What things are, for the rules below.
const Player = new Component({}), Spark = new Component({}), Spikes = new Component({}), Goal = new Component({})
const Spring = new Component({ rest: 0 })
const Flame = new Component({ lit: false })
const Slime = new Component({ way: -1, mover: null as Mover | null })
const Lift = new Component({ x: 0, y: 0, dx: 0, dy: 0, seconds: 4, time: 0 })
const Crate = new Component({ x: 0, y: 0 })

const lifts = new System([Transform, Lift], (at, lift, { dt }) => {
  lift.time += dt
  // There and back, resting for a moment at both ends.
  const t = Math.max(0, Math.min(1, 0.5 - Math.cos(lift.time / lift.seconds * Math.PI * 2) * 0.56))
  at.x = lift.x + lift.dx * t
  at.y = lift.y + lift.dy * t
})
const springs = new System([Spring, Sprite], (spring, sprite, { dt }) => {
  spring.rest = Math.max(0, spring.rest - dt)
  sprite.frame = spring.rest ? FRAME.sprung : FRAME.spring
})

export class Quarry extends Scene {
  background = '#8fb0ac' as const
  assets = [sprites, tiles, ...Object.values(sounds)]
  actions = keys
  dust = new Particles({ life: [0.2, 0.45], speed: [10, 45], size: [2, 4], sizeTo: 0, drag: 3, colors: ['#e8dfc8', '#e8dfc800'], z: 6 })
  embers = new Particles({ life: [0.3, 0.8], speed: [2, 14], size: [1.5, 2.5], sizeTo: 0.5, gravity: { x: 0, y: -60 }, colors: ['#fff4d6', '#ffa62b', '#e5483b00'], round: 0, z: 4 })
  glints = new Particles({ life: [0.25, 0.55], speed: [30, 110], size: [2, 4], sizeTo: 0, drag: 4, colors: ['#fff4d6', '#ffd84a', '#ffa62b00'], round: 0, spin: [-1, 1], z: 6 })
  private physics = new Physics({ gravity: { x: 0, y: 900 } })
  systems = [lifts, this.physics, springs, animate, this.dust, this.embers, this.glints]

  readonly level = tiled(map, tiles)
  hero!: Hero
  sparks = signal(0)
  total = 0
  falls = signal(0)
  won = signal(false)
  moved = signal(false)
  time = 0
  record = false
  /** The hint goes away once it is no longer needed. */
  hint = computed(() => !this.moved.value && !this.won.value)
  private start = { x: 0, y: 0 }
  private sky = this.overlay.spawn(Transform, rect(10, 10, '#fff', { shader: hills, z: -10 }))

  enter() {
    const { world, level } = this
    world.spawn(Transform, Tiles.with({ map: level.layers.plants, z: 1 }))
    world.spawn(Transform, Tiles.with({ map: level.layers.ground, z: 2 }))
    // On tall screens there is room below the level.
    world.spawn(Transform.with({ x: level.width / 2, y: level.height + 400 }), rect(level.width + 2000, 800, '#2b384d', { z: 1 }))
    for (const o of level.objects) this.put(o)
    this.total = world.query([Spark]).count

    this.physics
      .touch(Player, Spark, (_, spark) => this.collect(spark))
      .touch(Player, Spikes, () => this.hurt())
      .touch(Player, Flame, (_, flame) => this.light(flame))
      .touch(Player, Goal, (_, goal) => this.finish(goal))
      .touch(Player, Spring, (_, spring) => {
        if (!this.hero.alive || this.hero.mover.vy < 0) return
        this.hero.bounce(560, true)
        spring.get(Spring).rest = 0.3
        this.sound('spring')
      })
      .touch(Player, Slime, (_, slime) => {
        if (!this.hero.alive) return
        const { mover, at } = this.hero
        const { x, y } = slime.get(Transform)
        if (mover.vy <= 0 || at.y > y - 4) return this.hurt()
        this.hero.bounce(this.input.down('jump') ? 330 : 210)
        this.glints.burst(x, y, 12)
        this.camera.shake(2, 0.15)
        this.sound('squash')
        slime.destroy()
      })
    this.camera.follow(this.hero.entity, { smooth: 0.09, ahead: 0.35, restY: 14 })
  }

  private put(o: TiledObject) {
    const { world } = this
    const at = Transform.with({ x: o.x, y: o.y })
    const number = (name: string, otherwise = 0) => Number(o.properties[name] ?? otherwise)
    const sensor = (width: number, height: number) => Body.with({ width, height, mass: 0, sensor: true })
    const picture = (frame: number, z = 3) => Sprite.with({ sheet: sprites, frame, z })
    switch (o.type) {
      case 'hero':
        this.start = { x: o.x, y: o.y }
        this.hero = new Hero(this, o.x, o.y)
        this.hero.entity.add(Player)
        break
      case 'spark': world.spawn(at, sensor(12, 14), picture(10), Animated.with({ clip: shine, time: o.x / 90 }), Spark); break
      case 'spikes': world.spawn(at, sensor(o.width - 6, o.height - 2), Spikes); break
      case 'flame': world.spawn(at, sensor(16, 32), picture(FRAME.cold), Flame); break
      case 'goal': world.spawn(Transform.with({ x: o.x, y: o.y - 8, scale: 2 }), sensor(24, 32), picture(FRAME.cold), Goal); break
      case 'spring': world.spawn(at, Body.with({ width: 14, height: 8, mass: 0, sensor: true }), picture(FRAME.spring), Spring); break
      case 'crate': world.spawn(at, Body.with({ width: 15.9, height: 16, friction: 0.6, bounce: 0, mass: 3 }), picture(FRAME.crate), Crate.with({ x: o.x, y: o.y })); break
      case 'slime': {
        const slime = world.spawn(at, Body.with({ width: 12, height: 9, mass: 0, sensor: true }), picture(8, 4), Animated.with({ clip: slide }), Slime)
        slime.get(Sprite).anchorY = 0.72
        slime.get(Slime).mover = new Mover(slime)
        break
      }
      case 'lift':
        world.spawn(at, Body.with({ width: o.width, height: o.height, mass: 0, oneWay: true }), rect(o.width, o.height, '#b5794a', { border: '#7d4f30', borderWidth: 1.5, radius: 2, z: 3 }),
          Lift.with({ x: o.x, y: o.y, dx: number('dx'), dy: number('dy'), seconds: number('seconds', 4) }))
        break
      default: throw new Error(`The level has a thing of the unknown type "${o.type}"`)
    }
  }

  step(dt: number) {
    const { hero, input } = this
    hero.step(dt)
    if (!this.won.peek()) {
      this.time += dt
      if (input.axis('left', 'right')) this.moved.value = true
    }
    // Not out of the sides of the world.
    hero.at.x = Math.max(6, Math.min(this.level.width - 6, hero.at.x))
    if (hero.alive && hero.at.y > this.level.height + 20) this.hurt()
    this.slimes(dt)
    const { entities, count } = this.world.query([Crate])
    for (let i = 0; i < count; i++) {
      const crate = this.world.entity(entities[i]), at = crate.get(Transform)
      if (at.y > this.level.height + 40) { Object.assign(at, { x: crate.get(Crate).x, y: crate.get(Crate).y - 40 }); Object.assign(crate.get(Body), { vx: 0, vy: 0 }) }
    }
  }

  private slimes(dt: number) {
    const ground = this.level.layers.ground
    const { entities, count } = this.world.query([Slime])
    for (let i = 0; i < count; i++) {
      const slime = this.world.entity(entities[i]), state = slime.get(Slime), at = slime.get(Transform), mover = state.mover!
      const next = ground.at(at.x + state.way * 8, at.y + 10)
      if (mover.floor && (mover.wall === state.way || ground.kind(next.column, next.row) === 'open')) state.way *= -1
      mover.vx = state.way * 26
      mover.vy += 900 * dt
      mover.move(dt)
      slime.get(Sprite).flip = state.way < 0
    }
  }

  sound(name: keyof typeof sounds, rate = 1) { this.audio.play(sounds[name], { rate }) }

  private collect(spark: Entity) {
    if (!this.hero.alive) return
    const { x, y } = spark.get(Transform)
    this.glints.burst(x, y, 10)
    this.sparks.value++
    this.sound('spark', 1 + (this.sparks.peek() % 6) * 0.06)
    spark.destroy()
  }
  private light(flame: Entity) {
    if (flame.get(Flame).lit || !this.hero.alive) return
    flame.get(Flame).lit = true
    flame.add(Animated.with({ clip: fire }))
    const { x, y } = flame.get(Transform)
    this.start = { x, y }
    this.glints.burst(x, y - 4, 16, { angle: -Math.PI / 2, spread: 2 })
    this.sound('light')
  }

  hurt() {
    if (!this.hero.alive || this.won.peek()) return
    this.falls.value++
    this.hero.fall()
    this.sound('hurt')
    this.camera.shake(5, 0.35)
    this.glints.burst(this.hero.at.x, this.hero.at.y, 14)
    this.play(this.again())
  }
  private *again(): Script {
    yield 0.75
    this.hero.put(this.start.x, this.start.y - 2)
    this.dust.burst(this.start.x, this.start.y, 14)
  }

  private finish(goal: Entity) {
    if (this.won.peek() || !this.hero.alive) return
    goal.add(Animated.with({ clip: fire }))
    this.won.value = true
    const old = best.peek(), sparks = this.sparks.peek()
    this.record = !old.time || sparks > old.sparks || (sparks === old.sparks && this.time < old.time)
    if (this.record) best.value = { time: this.time, sparks }
    this.sound('won')
    this.play(this.party(goal.get(Transform).x, goal.get(Transform).y))
  }
  private *party(x: number, y: number): Script {
    for (let i = 0; i < 12; i++) {
      this.glints.burst(x, y - 10, 14, { angle: -Math.PI / 2, spread: 1.6, speed: [60, 220] })
      yield 0.16
    }
  }

  /** A screen for a phone gets buttons to touch. */
  get small() { return Math.min(this.camera.width, this.camera.height) < 500 }

  override paint(...args: Parameters<Scene['paint']>) {
    const { camera, level } = this
    // As large as fits, but always enough to see what comes.
    camera.zoom = Math.max(camera.width / 420, Math.min(camera.height / 230, camera.width / 210))
    const below = this.small && camera.height > camera.width ? 170 / camera.zoom : 0
    camera.limits = { left: 0, top: -260, right: level.width, bottom: level.height + below }
    const { left, right, top, bottom } = camera.bounds
    Object.assign(this.sky.get(Shape), { width: right - left + 2, height: bottom - top + 2, value: camera.viewX })
    return super.paint(...args)
  }

  keyDown(code: string) { if (!take(code) && this.input.is(code, 'pause')) this.pause(!this.paused.peek()) }
  away() { this.pause(true) }
  pause(on: boolean) { if (!this.won.peek()) this.paused.value = on }
  restart() { void this.game?.go(Quarry) }
  ui() { return Screen(this) }
}
