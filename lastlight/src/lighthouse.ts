// The lighthouse, its beam and the shades. The menu and the game are both
// scenes of this kind, so what moves behind the menu is the game itself.

import { circle, Component, rect, Scene, Shape, System, Transform, tween, type Entity, type Script } from 'glyde'
import { beamValue, crt, ring, rock, SEA, sea, shade } from './fills'
import { FAR, kinds, lampWith, SHORE, weathers, type Lamp } from './rules'
import { allSounds, sound, startMusic } from './sounds'
import { settings } from './store'

const TAU = Math.PI * 2
/** The shorter way around, from -π to π. */
export const turnTo = (from: number, to: number) => { const d = to - from; return d - TAU * Math.round(d / TAU) }

export const Shade = new Component({ kind: 0, hp: 1, speed: 40, sway: 0, age: 0, burn: 0, own: 0, flared: 0 })
const Ember = new Component({ vx: 0, vy: 0, left: 1, size: 1 })
const FLARE_REACH = 430

export class Lighthouse extends Scene {
  assets = allSounds
  background = '#04100f' as const
  lamp: Lamp = lampWith([])
  /** Where the beam points, and where it should. */
  angle = -0.6
  aim = -0.6
  /** 0 is off. */
  bright = 0
  protected shaking = 0
  /** Counts flares, so that each hurts a shade once. */
  private flares = 0
  private flareSize = FLARE_REACH
  private ended: { shade: Entity; arrived: boolean }[] = []

  private water = this.world.spawn(Transform, rect(SEA, SEA, '#ffe2a0', { shader: sea, z: -10 }))
  private lantern = this.build()

  private swim = new System([Transform, Shade, Shape], (at, s, look, { dt, entity }) => {
    const far = Math.hypot(at.x, at.y)
    const angle = Math.atan2(at.y, at.x)
    const lit = this.bright > 0.5 && Math.abs(turnTo(this.angle, angle)) < this.lamp.width + kinds[s.kind].size * 0.2 / far
    if (lit) s.hp -= this.lamp.heat * dt
    if (s.flared !== this.flares && far < this.flareSize && this.flareSize < FLARE_REACH) { s.flared = this.flares; s.hp -= 2 }
    s.burn += ((lit ? 0.95 : 0) - s.burn) * Math.min(1, dt * (lit ? 9 : 4))
    s.age += dt
    // The light holds them back a little.
    const speed = s.speed * (lit ? 0.5 : 1) * dt
    const side = Math.sin(s.age * 1.7 + s.own) * s.sway
    at.x -= (Math.cos(angle) - Math.sin(angle) * side) * speed
    at.y -= (Math.sin(angle) + Math.cos(angle) * side) * speed
    at.scale = Math.min(1, s.age * 0.8)
    look.value = s.own + s.burn
    if (s.hp <= 0 || far < SHORE) this.ended.push({ shade: entity, arrived: s.hp > 0 })
  })
  private glow = new System([Transform, Ember], (at, e, { dt, entity }) => {
    at.x += e.vx * dt
    at.y += e.vy * dt
    e.vx *= 1 - dt * 2
    e.vy = e.vy * (1 - dt * 2) - 30 * dt
    e.left -= dt
    at.scale = Math.max(0, e.left) * e.size
    if (e.left <= 0) entity.destroy()
  })
  systems = [this.swim, this.glow]

  /** Seen from above. Returns the part that turns. */
  private build(): Entity {
    const { world } = this
    world.spawn(Transform, rect(150, 150, '#35534d', { shader: rock }))
    world.spawn(Transform, circle(27, '#f3e6c8', { z: 1, border: '#04100f', borderWidth: 3 }))
    world.spawn(Transform, circle(19, '#d9432f', { z: 1 }))
    world.spawn(Transform, circle(13, '#04100f', { z: 1 }))
    const lantern = world.spawn(Transform)
    lantern.spawn(Transform.with({ x: 5 }), rect(15, 12, '#ffcf5c', { radius: 4, z: 2 }))
    return lantern
  }

  enter() {
    startMusic(this.audio)
    this.play(tween(this as { bright: number }, { bright: 1 }, 0.9))
    this.point()
  }

  step(dt: number) {
    const turn = turnTo(this.angle, this.aim)
    this.angle += Math.sign(turn) * Math.min(Math.abs(turn), this.lamp.turn * dt)
    this.shaking = Math.max(0, this.shaking - dt * 2.2)
    for (const { shade, arrived } of this.ended.splice(0)) {
      if (!shade.alive) continue
      const { kind } = shade.get(Shade)
      const { x, y } = shade.get(Transform)
      shade.destroy()
      this.burst(x, y, 6 + kinds[kind].size / 8)
      if (arrived) this.arrived(kind)
      else this.burnt(kind, x, y)
    }
    this.point()
  }

  private point() {
    this.lantern.get(Transform).rotation = this.angle
    const look = this.water.get(Shape)
    look.value = beamValue(this.angle, this.lamp.width)
    // How brightly it burns is the alpha of the color.
    look.fill = ((look.fill & 0xffffff) | (Math.round(Math.max(0, Math.min(1, this.bright)) * 255) << 24)) >>> 0
  }

  protected burnt(kind: number, x: number, y: number) { void kind; void x; void y }
  protected arrived(kind: number) { void kind }

  /** A shade far out, in some direction. */
  spawnShade(kind: number, angle = this.world.random() * TAU): Entity {
    const { hp, speed, size, sway } = kinds[kind]
    const weather = weathers[settings.peek().weather]
    const own = Math.floor(this.world.random() * 200)
    const x = Math.cos(angle) * FAR, y = Math.sin(angle) * FAR
    const entity = this.world.spawn(
      Transform.with({ x, y, scale: 0 }),
      Shade.with({ kind, hp: hp * weather.hp, speed: speed * weather.speed, sway, own }),
      rect(size * 1.5, size * 1.5, '#010605', { shader: shade, z: 3 }),
    )
    // Its eyes are all that shows in the dark. They look at the light.
    const gap = size * 0.13, eye = 1.6 + size * 0.022
    for (const side of [-1, 1]) {
      entity.spawn(Transform.with({ x: -Math.cos(angle) * size * 0.1 + side * gap, y: -Math.sin(angle) * size * 0.1 }), rect(eye * 2, eye * 2.8, '#ff6b45', { radius: eye, z: 4 }))
    }
    return entity
  }

  /** The shade that will arrive first. */
  nearest(): { x: number; y: number } | null {
    let found: { x: number; y: number } | null = null
    let least = Infinity
    const { entities, count } = this.world.query([Transform, Shade])
    const t = this.world.store(Transform), s = this.world.store(Shade)
    for (let i = 0; i < count; i++) {
      const e = entities[i]
      const seconds = Math.hypot(t.x[e], t.y[e]) / s.speed[e]
      if (seconds < least) { least = seconds; found = { x: t.x[e], y: t.y[e] } }
    }
    return found
  }
  get shades(): number { return this.world.query([Shade]).count }

  protected burst(x: number, y: number, count: number) {
    const { world } = this
    for (let i = 0; i < count; i++) {
      const a = world.random() * TAU, v = 30 + world.random() * 130
      world.spawn(Transform.with({ x, y }), Ember.with({ vx: Math.cos(a) * v, vy: Math.sin(a) * v, left: 0.4 + world.random() * 0.7, size: 1 }),
        circle(1.5 + world.random() * 3, i % 3 ? '#ffb52e' : '#fff0c9', { z: 5 }))
    }
  }

  /** Light in every direction, which hurts everything it passes. */
  protected flare() {
    sound(this.audio, 'flare')
    this.flares++
    this.play(this.flash())
  }
  private *flash(): Script {
    const size = FLARE_REACH * 2
    const wave = this.world.spawn(Transform, rect(size, size, '#ffd98a', { shader: ring, z: 6 }))
    this.flareSize = 0
    yield [
      tween(wave.get(Shape), { value: 1 }, 0.7),
      tween(this as unknown as { flareSize: number }, { flareSize: FLARE_REACH }, 0.7),
    ]
    wave.destroy()
  }

  /** Which part of the world to show. */
  protected look() { this.camera.fit(660, 660) }
  override paint(...args: Parameters<Scene['paint']>) {
    // Here and not in `frame`, which rests while the game is paused.
    const { camera } = this
    this.filter = settings.peek().tv ? crt : null
    camera.x = camera.y = 0
    this.look()
    if (this.shaking > 0 && settings.peek().shake && !this.paused.peek()) {
      camera.x += Math.sin(this.steps * 0.9) * this.shaking ** 2 * 14
      camera.y += Math.cos(this.steps * 1.13) * this.shaking ** 2 * 14
    }
    return super.paint(...args)
  }
}
