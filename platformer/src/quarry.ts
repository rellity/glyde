// The level. It comes from src/level.json, which the Tiled editor can open.

import { computed, Group, Mover, Particles, Physics, Rect, Scene, signal, Sprite, tiled, Tiles, type Body, type Script, type TiledObject } from 'glyde'
import { Hero } from './hero'
import map from './level.json'
import { fire, FRAME, hills, shine, slide, sounds, sprites, tiles } from './look'
import { best, keys } from './store'
import { Screen, take } from './ui'

// What the hero can meet.
class Spark extends Sprite {}
class Spikes extends Group {}
class Goal extends Sprite {}
class Flame extends Sprite { lit = false }
class Spring extends Sprite {
  /** Seconds until it is down again. */
  rest = 0
  step(dt: number) {
    this.rest = Math.max(0, this.rest - dt)
    this.frame = this.rest ? FRAME.sprung : FRAME.spring
  }
}
class Slime extends Sprite {
  way = -1
  mover!: Mover
}
class Crate extends Sprite {
  body!: Body
  constructor(readonly home: { x: number; y: number }) { super(sprites, { ...home, frame: FRAME.crate, z: 3 }) }
}
class Lift extends Rect {
  private time = 0
  constructor(private from: TiledObject, private dx: number, private dy: number, private seconds: number) {
    super(from.width, from.height, '#b5794a', { x: from.x, y: from.y, border: '#7d4f30', borderWidth: 1.5, radius: 2, z: 3 })
  }
  step(dt: number) {
    this.time += dt
    // There and back, resting for a moment at both ends.
    const t = Math.max(0, Math.min(1, 0.5 - Math.cos(this.time / this.seconds * Math.PI * 2) * 0.56))
    this.x = this.from.x + this.dx * t
    this.y = this.from.y + this.dy * t
  }
}

export class Quarry extends Scene {
  background = '#8fb0ac' as const
  assets = [sprites, tiles, ...Object.values(sounds)]
  actions = keys
  dust = this.add(new Particles({ life: [0.2, 0.45], speed: [10, 45], size: [2, 4], sizeTo: 0, drag: 3, colors: ['#e8dfc8', '#e8dfc800'], z: 6 }))
  // Over the slimes and behind the hero.
  embers = this.add(new Particles({ life: [0.3, 0.8], speed: [2, 14], size: [1.5, 2.5], sizeTo: 0.5, gravity: { x: 0, y: -60 }, colors: ['#fff4d6', '#ffa62b', '#e5483b00'], round: 0, z: 4.5 }))
  glints = this.add(new Particles({ life: [0.25, 0.55], speed: [30, 110], size: [2, 4], sizeTo: 0, drag: 4, colors: ['#fff4d6', '#ffd84a', '#ffa62b00'], round: 0, spin: [-1, 1], z: 6 }))
  readonly physics = new Physics({ gravity: { x: 0, y: 900 } })

  readonly level = tiled(map, tiles)
  hero!: Hero
  readonly slimes = new Set<Slime>()
  readonly crates: Crate[] = []
  readonly lifts: Lift[] = []
  private springs: Spring[] = []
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
  private sky = this.overlay.add(new Rect(10, 10, '#fff', { shader: hills, z: -10 }))

  enter() {
    const { level } = this
    this.add(new Tiles(level.layers.plants, { z: 1 }))
    this.physics.tiles(this.add(new Tiles(level.layers.ground, { z: 2 })))
    // On tall screens there is room below the level.
    this.add(new Rect(level.width + 2000, 800, '#2b384d', { x: level.width / 2, y: level.height + 400, z: 1 }))
    for (const o of level.objects) this.put(o)

    this.physics
      .touch(Hero, Spark, (_, spark) => this.collect(spark))
      .touch(Hero, Spikes, () => this.hurt())
      .touch(Hero, Flame, (_, flame) => this.light(flame))
      .touch(Hero, Goal, (_, goal) => this.finish(goal))
      .touch(Hero, Spring, (hero, spring) => {
        if (hero.fallen || hero.mover.vy < 0) return
        hero.bounce(560, true)
        spring.rest = 0.3
        this.sound('spring')
      })
      .touch(Hero, Slime, (hero, slime) => {
        if (hero.fallen) return
        const { x, y } = slime
        if (hero.mover.vy <= 0 || hero.y > y - 4) return this.hurt()
        hero.bounce(this.input.down('jump') ? 330 : 210)
        this.glints.burst(x, y, 12)
        this.camera.shake(2, 0.15)
        this.sound('squash')
        slime.remove()
        this.slimes.delete(slime)
      })
    this.camera.follow(this.hero, { smooth: 0.09, ahead: 0.35, restY: 14 })
  }

  private put(o: TiledObject) {
    const { physics } = this, { x, y } = o
    const number = (name: string, otherwise = 0) => Number(o.properties[name] ?? otherwise)
    const sensor = (thing: Group, width: number, height: number) => physics.add(this.add(thing), { width, height, mass: 0, sensor: true })
    switch (o.type) {
      case 'hero':
        this.start = { x, y }
        this.hero = this.add(new Hero(this, x, y))
        break
      case 'spark': sensor(new Spark(sprites, { x, y, z: 3 }).play(shine, { time: x / 90 }), 12, 14); this.total++; break
      case 'spikes': sensor(new Spikes({ x, y }), o.width - 6, o.height - 2); break
      case 'flame': sensor(new Flame(sprites, { x, y, frame: FRAME.cold, z: 3 }), 16, 32); break
      case 'goal': sensor(new Goal(sprites, { x, y: y - 8, scale: 2, frame: FRAME.cold, z: 3 }), 24, 32); break
      case 'spring': {
        const spring = new Spring(sprites, { x, y, frame: FRAME.spring, z: 3 })
        sensor(spring, 14, 8)
        this.springs.push(spring)
        break
      }
      case 'crate': {
        const crate = this.add(new Crate({ x, y }))
        crate.body = physics.add(crate, { width: 15.9, height: 16, friction: 0.6, bounce: 0, mass: 3 })
        this.crates.push(crate)
        break
      }
      case 'slime': {
        const slime = new Slime(sprites, { x, y, anchorY: 0.72, z: 4, clip: slide })
        slime.mover = new Mover(sensor(slime, 12, 9))
        this.slimes.add(slime)
        break
      }
      case 'lift': {
        const lift = this.add(new Lift(o, number('dx'), number('dy'), number('seconds', 4)))
        physics.add(lift, { width: o.width, height: o.height, mass: 0, oneWay: true })
        this.lifts.push(lift)
        break
      }
      default: throw new Error(`The level has a thing of the unknown type "${o.type}"`)
    }
  }

  step(dt: number) {
    const { hero, input } = this
    // Before physics, so that what stands on a lift goes with it.
    for (const lift of this.lifts) lift.step(dt)
    this.physics.step(dt)
    for (const spring of this.springs) spring.step(dt)
    hero.step(dt)
    if (!this.won.peek()) {
      this.time += dt
      if (input.axis('left', 'right')) this.moved.value = true
    }
    // Not out of the sides of the world.
    hero.x = Math.max(6, Math.min(this.level.width - 6, hero.x))
    if (!hero.fallen && hero.y > this.level.height + 20) this.hurt()
    for (const slime of this.slimes) this.creep(slime, dt)
    for (const crate of this.crates) {
      if (crate.y > this.level.height + 40) { crate.x = crate.home.x; crate.y = crate.home.y - 40; crate.body.vx = crate.body.vy = 0 }
    }
  }

  private creep(slime: Slime, dt: number) {
    const { ground } = this.level.layers, { mover } = slime
    const next = ground.at(slime.x + slime.way * 8, slime.y + 10)
    if (mover.floor && (mover.wall === slime.way || ground.kind(next.column, next.row) === 'open')) slime.way *= -1
    mover.vx = slime.way * 26
    mover.vy += 900 * dt
    mover.move(dt)
    slime.flip = slime.way < 0
  }

  sound(name: keyof typeof sounds, rate = 1) { this.audio.play(sounds[name], { rate }) }

  private collect(spark: Spark) {
    if (this.hero.fallen) return
    this.glints.burst(spark.x, spark.y, 10)
    this.sparks.value++
    this.sound('spark', 1 + (this.sparks.peek() % 6) * 0.06)
    spark.remove()
  }
  private light(flame: Flame) {
    if (flame.lit || this.hero.fallen) return
    flame.lit = true
    flame.play(fire)
    const { x, y } = flame
    this.start = { x, y }
    this.glints.burst(x, y - 4, 16, { angle: -Math.PI / 2, spread: 2 })
    this.sound('light')
  }

  hurt() {
    if (this.hero.fallen || this.won.peek()) return
    this.falls.value++
    this.hero.fall()
    this.sound('hurt')
    this.camera.shake(5, 0.35)
    this.glints.burst(this.hero.x, this.hero.y, 14)
    this.play(this.again())
  }
  private *again(): Script {
    yield 0.75
    this.hero.put(this.start.x, this.start.y - 2)
    this.dust.burst(this.start.x, this.start.y, 14)
  }

  private finish(goal: Goal) {
    if (this.won.peek() || this.hero.fallen) return
    goal.play(fire)
    this.won.value = true
    const old = best.peek(), sparks = this.sparks.peek()
    this.record = !old.time || sparks > old.sparks || (sparks === old.sparks && this.time < old.time)
    if (this.record) best.value = { time: this.time, sparks }
    this.sound('won')
    this.play(this.party(goal.x, goal.y))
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
    Object.assign(this.sky, { width: right - left + 2, height: bottom - top + 2, value: camera.viewX })
    return super.paint(...args)
  }

  keyDown(code: string) { if (!take(code) && this.input.is(code, 'pause')) this.pause(!this.paused.peek()) }
  away() { this.pause(true) }
  pause(on: boolean) { if (!this.won.peek()) this.paused.value = on }
  restart() { void this.game?.go(Quarry) }
  ui() { return Screen(this) }
}
