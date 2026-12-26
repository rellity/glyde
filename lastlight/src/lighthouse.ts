// The lighthouse, its beam and the shades. The menu and the game are both
// scenes of this kind, so what moves behind the menu is the game itself.

import { alpha, Circle, Group, random, Rect, Scene, tween, type Script } from 'glyde'
import { beamValue, crt, ring, rock, SEA, sea, shade } from './fills'
import { FAR, kinds, lampWith, SHORE, weathers, type Lamp } from './rules'
import { allSounds, sound, startMusic } from './sounds'
import { settings } from './store'

const TAU = Math.PI * 2
/** The shorter way around, from -π to π. */
export const turnTo = (from: number, to: number) => { const d = to - from; return d - TAU * Math.round(d / TAU) }

/** It swims to the light, and burns in it. */
export class Shade extends Rect {
  hp: number
  readonly speed: number
  readonly sway: number
  age = 0
  burn = 0
  flared = 0
  /** `own` is a number that makes it look and swim unlike the others. */
  constructor(readonly kind: number, x: number, y: number, readonly own: number) {
    const { hp, speed, size, sway } = kinds[kind]
    super(size * 1.5, size * 1.5, '#010605', { x, y, scale: 0, shader: shade, z: 3 })
    const weather = weathers[settings.peek().weather]
    this.hp = hp * weather.hp; this.speed = speed * weather.speed; this.sway = sway
    // Its eyes are all that shows in the dark. They look at the light.
    const gap = size * 0.13, eye = 1.6 + size * 0.022, far = Math.hypot(x, y)
    for (const side of [-1, 1]) this.add(new Rect(eye * 2, eye * 2.8, '#ff6b45', { x: -x / far * size * 0.1 + side * gap, y: -y / far * size * 0.1, radius: eye, z: 1 }))
  }
}
class Ember extends Circle {
  vx = 0
  vy = 0
  left = 1
}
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
  /** All chance in here comes from it, so that a night can be repeated. */
  readonly dice = random()
  readonly shades = new Set<Shade>()
  private embers = new Set<Ember>()

  private water = this.add(new Rect(SEA, SEA, '#ffe2a0', { shader: sea, z: -10 }))
  private lantern = this.build()

  /** Seen from above. Returns the part that turns. */
  private build(): Group {
    this.add(new Rect(150, 150, '#35534d', { shader: rock }))
    this.add(new Circle(27, '#f3e6c8', { z: 1, border: '#04100f', borderWidth: 3 }))
    this.add(new Circle(19, '#d9432f', { z: 1 }))
    this.add(new Circle(13, '#04100f', { z: 1 }))
    const lantern = this.add(new Group())
    lantern.add(new Rect(15, 12, '#ffcf5c', { x: 5, radius: 4, z: 2 }))
    return lantern
  }

  enter() {
    startMusic(this.audio)
    this.play(tween(this as { bright: number }, { bright: 1 }, 0.9))
    this.point()
  }

  step(dt: number) {
    const ended = this.swim(dt)
    this.cool(dt)
    this.steer(dt)
    const turn = turnTo(this.angle, this.aim)
    this.angle += Math.sign(turn) * Math.min(Math.abs(turn), this.lamp.turn * dt)
    this.shaking = Math.max(0, this.shaking - dt * 2.2)
    for (const shade of ended) {
      const { kind, hp, x, y } = shade
      shade.remove()
      this.shades.delete(shade)
      this.burst(x, y, 6 + kinds[kind].size / 8)
      if (hp > 0) this.arrived(kind)
      else this.burnt(kind, x, y)
    }
    this.point()
  }

  private point() {
    this.lantern.rotation = this.angle
    this.water.value = beamValue(this.angle, this.lamp.width)
    // How brightly it burns is the alpha of the color.
    this.water.fill = alpha('#ffe2a0', this.bright)
  }

  /** Where the beam should point. */
  protected steer(dt: number) { void dt }

  protected burnt(kind: number, x: number, y: number) { void kind; void x; void y }
  protected arrived(kind: number) { void kind }

  /** Moves the shades. Returns those that burned away or arrived. */
  private swim(dt: number): Shade[] {
    const ended: Shade[] = []
    for (const s of this.shades) {
      const far = Math.hypot(s.x, s.y)
      const angle = Math.atan2(s.y, s.x)
      const lit = this.bright > 0.5 && Math.abs(turnTo(this.angle, angle)) < this.lamp.width + kinds[s.kind].size * 0.2 / far
      if (lit) s.hp -= this.lamp.heat * dt
      if (s.flared !== this.flares && far < this.flareSize && this.flareSize < FLARE_REACH) { s.flared = this.flares; s.hp -= 2 }
      s.burn += ((lit ? 0.95 : 0) - s.burn) * Math.min(1, dt * (lit ? 9 : 4))
      s.age += dt
      // The light holds them back a little.
      const speed = s.speed * (lit ? 0.5 : 1) * dt
      const side = Math.sin(s.age * 1.7 + s.own) * s.sway
      s.x -= (Math.cos(angle) - Math.sin(angle) * side) * speed
      s.y -= (Math.sin(angle) + Math.cos(angle) * side) * speed
      s.scale = Math.min(1, s.age * 0.8)
      s.value = s.own + s.burn
      if (s.hp <= 0 || far < SHORE) ended.push(s)
    }
    return ended
  }

  /** What is left of them flies off and goes out. */
  private cool(dt: number) {
    for (const e of this.embers) {
      e.x += e.vx * dt
      e.y += e.vy * dt
      e.vx *= 1 - dt * 2
      e.vy = e.vy * (1 - dt * 2) - 30 * dt
      e.left -= dt
      e.scale = Math.max(0, e.left)
      if (e.left > 0) continue
      e.remove()
      this.embers.delete(e)
    }
  }

  /** A shade far out, in some direction. */
  spawnShade(kind: number, angle = this.dice() * TAU): Shade {
    const shade = this.add(new Shade(kind, Math.cos(angle) * FAR, Math.sin(angle) * FAR, Math.floor(this.dice() * 200)))
    this.shades.add(shade)
    return shade
  }

  /** The shade that will arrive first. */
  nearest(): Shade | null {
    let found: Shade | null = null
    let least = Infinity
    for (const s of this.shades) {
      const seconds = Math.hypot(s.x, s.y) / s.speed
      if (seconds < least) { least = seconds; found = s }
    }
    return found
  }

  protected burst(x: number, y: number, count: number) {
    const { dice } = this
    for (let i = 0; i < count; i++) {
      const a = dice() * TAU, v = 30 + dice() * 130, left = 0.4 + dice() * 0.7
      const ember = this.add(new Ember(1.5 + dice() * 3, i % 3 ? '#ffb52e' : '#fff0c9', { x, y, z: 5 }))
      Object.assign(ember, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, left })
      this.embers.add(ember)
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
    const wave = this.add(new Rect(size, size, '#ffd98a', { shader: ring, z: 6 }))
    this.flareSize = 0
    yield [
      tween(wave, { value: 1 }, 0.7),
      tween(this as unknown as { flareSize: number }, { flareSize: FLARE_REACH }, 0.7),
    ]
    wave.remove()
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
