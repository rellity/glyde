// The hunter.

import { Body, clamp, Component, facing, Light, line, Line, Sprite, Transform, type Entity } from 'glyde'
import type { Hunt } from './hunt'
import { hunter, small, SMALL } from './look'
import type { Weapon } from './store'

export const WALK = 82, SNEAK = 42, RUN = 134
/** Seconds until the bow is fully drawn, or a gun is steady. */
const DRAWN: Record<Weapon, number> = { bow: 0.85, rifle: 0.9, shotgun: 0.45 }
export interface Gun { damage: number; reach: number; pellets: number; /** How far they spread, in radians to each side. */ wide: number; /** Seconds until the next shot, and after the last barrel. */ next: number; load: number; barrels: number }
export const guns: Record<Exclude<Weapon, 'bow'>, Gun> = {
  rifle: { damage: 5, reach: 640, pellets: 1, wide: 0.006, next: 1.3, load: 1.3, barrels: 1 },
  shotgun: { damage: 1, reach: 260, pellets: 8, wide: 0.13, next: 0.35, load: 1.7, barrels: 2 },
}
export const Hero = new Component({})
const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))

export class Hunter {
  readonly entity: Entity
  private ring: Entity
  looks = Math.PI / 2
  low = false
  lantern = false
  /** How far the bow is drawn, or -1. */
  draw = -1
  /** Where the arrow would land. */
  aim = { x: 0, y: 0 }
  /** Lying on the ground, for so many seconds. */
  stun = 0
  moving = false
  /** Seconds until the gun can shoot again. */
  loading = 0
  private kick = 0
  private wants = false
  private fired = 0
  /** On their knees, at work, or reading tracks. */
  kneels = false
  /** From how far a deer hears them. */
  noise = 0
  private stride = 0
  private clock = 0
  private stepped = 0

  constructor(private hunt: Hunt, x: number, y: number, level: number) {
    const { world, layers } = hunt
    this.entity = world.spawn(
      Transform.with({ x, y, level }), Hero, Body.with({ radius: 8, mass: 4, bounce: 0, layer: layers.hero, hits: 1 }),
      Sprite.with({ sheet: hunter.sheet, anchorY: 58 / 72 }), Light.with({ radius: 60, color: 0xffd8b0a0, strength: 0 }),
    )
    this.entity.spawn(Transform, Sprite.with({ sheet: small, frame: SMALL.shadow + 1, z: -1 }))
    this.ring = world.spawn(Transform, line([], '#ffffff', { width: 1, closed: true, z: -1 }))
  }
  get at() { return this.entity.get(Transform) }
  get level(): number { return Math.round(this.at.level) }
  private has(find: string) { return this.hunt.finds.peek().includes(find as never) }
  /** In tall grass, or under a roof. */
  get hidden(): boolean {
    const { land } = this.hunt, { column, row } = land.at(this.at.x, this.at.y)
    return land.get(column, row, 'object') === 'tall' || land.get(column, row, 'ground', 1) !== null
  }
  get scent(): number { return this.has('soap') ? 0.5 : 1 }
  /** Holding their breath, with the rifle at the shoulder. From 0 to 1. */
  get steady(): number { return this.hunt.weapon.peek() === 'rifle' ? Math.max(0, this.draw) : 0 }
  get heavy(): boolean { return this.hunt.meat.peek() >= 7 }
  /** How fast an arrow would be. */
  private get power(): number { return (260 + 330 * clamp(this.draw, 0, 1)) * (this.has('string') ? 1.25 : 1) }

  step(dt: number): void {
    const { hunt } = this, { input } = hunt, body = this.entity.get(Body), { at } = this
    this.clock += dt
    if (this.stun > 0) {
      this.stun -= dt
      this.draw = -1
      this.kneels = false
      body.vx *= 0.93; body.vy *= 0.93
      this.noise = 0
      this.entity.get(Sprite).frame = hunter.clips[`crouch-${facing(this.looks)}`].frames[0]
      this.mark()
      return
    }
    // Up on the stick is up on the screen, and that is a way between two sides of a tile.
    const sx = input.axis('left', 'right'), sy = input.axis('up', 'down'), far = Math.min(1, Math.hypot(sx, sy))
    if (this.kneels) {
      // Whoever wants to go stops.
      if (far > 0.4 || input.pressed('draw')) hunt.rest()
      body.vx = body.vy = 0
      this.moving = false
      this.draw = -1
      this.noise = 45
      this.lights()
      const { frames } = hunter.clips[`work-${facing(this.looks)}`]
      this.entity.get(Sprite).frame = frames[Math.floor(this.clock * 7) % frames.length]
      this.mark()
      return
    }
    if (input.pressed('swap')) hunt.swap()
    for (const w of ['bow', 'rifle', 'shotgun'] as const) if (input.pressed(w)) hunt.swap(w)
    if (this.loading > 0 && (this.loading -= dt) <= 0) hunt.sound('loaded', { volume: 0.6 })
    this.kick -= dt
    if (input.pressed('sneak')) this.low = !this.low
    if (input.pressed('lantern')) { this.lantern = !this.lantern; hunt.sound('click') }
    const running = input.down('run') && far > 0.5 && this.draw < 0
    if (running) this.low = false
    const boots = this.has('boots')
    const fast = far > 0.05 ? far * (running ? RUN : this.low ? SNEAK : WALK) * (this.draw >= 0 ? 0.4 : 1) * (this.heavy ? 0.82 : 1) * (boots ? 1.1 : 1) : 0
    const way = Math.atan2(sy - sx, sx + sy)
    body.vx = Math.cos(way) * fast
    body.vy = Math.sin(way) * fast
    this.moving = fast > 5
    this.noise = !this.moving ? 0 : (running ? 290 : this.low ? 38 : 40 + 110 * (fast / WALK)) * (boots ? 0.6 : 1)

    this.point(way, dt)
    this.bow(dt)
    this.steps(dt, fast)
    this.lights()
    const dir = facing(this.looks), clips = hunter.clips
    const moves = running ? 'run' : this.low ? 'sneak' : 'walk'
    const gun = hunt.weapon.peek() !== 'bow'
    if (gun && (this.draw >= 0 || this.kick > 0 || (this.loading > 0 && !this.moving))) {
      const loads = this.draw < 0 && this.kick <= 0, { frames } = clips[`${loads ? 'load' : 'aim'}-${dir}`]
      this.entity.get(Sprite).frame = loads ? frames[Math.floor(this.clock * 6) % frames.length] : frames[this.kick > 0 ? 1 : 0]
      this.mark()
      return
    }
    const { frames } = clips[`${this.draw >= 0 ? 'draw' : this.moving && this.heavy ? 'carry' : (gun ? 'gun' : '') + (this.moving ? moves : this.low ? 'crouch' : 'idle')}-${dir}`]
    this.stride += fast * dt
    this.entity.get(Sprite).frame = this.draw >= 0 ? frames[Math.min(2, Math.floor(this.draw * 2.99))]
      : frames[Math.floor(this.moving ? this.stride / (running ? 10 : 8) : this.clock * 1.8) % frames.length]
    this.mark()
  }

  private lights(): void {
    const light = this.entity.get(Light)
    light.strength = this.lantern ? 1 : this.hunt.dark * 0.35
    light.radius = this.lantern ? 200 : 80
    light.color = this.lantern ? 0xff7ac0ff : 0xffd8b0a0
  }
  /** Where they look: at the pointer, along the second stick, or where they go. */
  private point(way: number, dt: number): void {
    const { hunt, at } = this, { input } = hunt
    const lx = input.axis('lookLeft', 'lookRight'), ly = input.axis('lookUp', 'lookDown')
    let to = this.looks, quick = 10
    if (Math.hypot(lx, ly) > 0.3) { to = Math.atan2(ly - lx, lx + ly); hunt.pointer = null } else if (hunt.pointer) {
      const p = hunt.camera.toWorld(hunt.pointer.x, hunt.pointer.y)
      if (Math.hypot(p.x - at.x, p.y - at.y) > 12) to = Math.atan2(p.y - at.y, p.x - at.x)
      quick = 16
    } else if (this.moving && this.draw < 0) to = way
    else if (this.draw >= 0) { const t = hunt.target(this.looks); to = t ? Math.atan2(t.y - at.y, t.x - at.x) : this.moving ? way : to }
    this.looks += turn(this.looks, to) * Math.min(1, dt * quick)
  }

  private bow(dt: number): void {
    const { hunt, at } = this, { input } = hunt, weapon = hunt.weapon.peek()
    if (this.draw < 0) {
      if (input.pressed('draw')) this.wants = true
      else if (!input.down('draw')) this.wants = false
      // Pressed while it is loading, it counts from when that is done.
      if (this.wants && this.loading <= 0 && at.level % 1 === 0) {
        this.wants = false
        if (hunt.ammo(weapon) > 0) { this.draw = 0; hunt.sound(weapon === 'bow' ? 'bend' : 'click') } else {
          hunt.sound('click')
          hunt.say(weapon === 'bow' ? 'No arrows left. Look where the others fell, or in the huts.' : `No ${weapon === 'rifle' ? 'cartridges' : 'shells'} left. There are some in huts and camps.`)
        }
      }
      return
    }
    this.draw = Math.min(1, this.draw + dt / DRAWN[weapon])
    const gun = weapon === 'bow' ? null : guns[weapon]
    const v = gun ? 3000 : this.power, reach = gun ? gun.reach : v * 0.85
    // At the pointer, or a little ahead of what runs there.
    const t = hunt.pointer ? hunt.camera.toWorld(hunt.pointer.x, hunt.pointer.y, 0) : hunt.target(this.looks, v)
    const far = clamp(t ? Math.hypot(t.x - at.x, t.y - at.y) : reach * 0.8, 40, reach)
    const way = t ? Math.atan2(t.y - at.y, t.x - at.x) : this.looks
    this.aim = { x: at.x + Math.cos(way) * far, y: at.y + Math.sin(way) * far }
    if (input.down('draw')) return
    // Too short to be meant.
    if (this.draw > 0.15) {
      const shake = this.wide
      const a = way + (hunt.chance() - 0.5) * 2 * shake
      if (gun) {
        this.kick = 0.12
        this.loading = ++this.fired >= gun.barrels || hunt.ammo(weapon) <= 1 ? (this.fired = 0, gun.load) : gun.next
        hunt.fire(a, far, gun)
      } else hunt.shoot({ x: at.x, y: at.y, high: this.level * 48 + 15 }, { x: at.x + Math.cos(a) * far, y: at.y + Math.sin(a) * far }, v, this.draw)
      this.looks = way
      if (!gun) this.noise = 60
    }
    this.draw = -1
  }
  /** How far off an arrow can be, in radians to each side. */
  private get wide(): number { return (this.hunt.weapon.peek() === 'rifle' ? 0.004 : 0.015) + (1 - clamp(this.draw, 0, 1)) * 0.13 + (this.moving ? 0.05 : 0) }

  private mark(): void {
    const shape = this.ring.get(Line)
    if (this.draw < 0.1) { if (shape.points.length) shape.points = []; return }
    const far = Math.hypot(this.aim.x - this.at.x, this.aim.y - this.at.y), r = 5 + far * this.wide
    shape.points = Array.from({ length: 20 }, (_, i) => [Math.cos(i / 10 * Math.PI) * r, Math.sin(i / 10 * Math.PI) * r]).flat()
    shape.color = this.draw >= 1 ? 0xff6bcfff : 0xa0ffffff
    Object.assign(this.ring.get(Transform), this.aim)
  }
  private steps(dt: number, fast: number): void {
    this.stepped += fast * dt
    if (this.stepped < 34) return
    this.stepped = 0
    const { hunt } = this, inside = hunt.land.get(hunt.land.at(this.at.x, this.at.y).column, hunt.land.at(this.at.x, this.at.y).row, 'ground', this.level) === 'plank'
    hunt.sound(inside ? 'plank' : 'step', { volume: this.low ? 0.25 : fast > 100 ? 0.8 : 0.5, rate: 0.9 + Math.random() * 0.2 })
    if (fast > 100) hunt.leaves.burst(this.at.x, this.at.y, 2)
  }
}
