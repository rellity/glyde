// Animals, and what they notice.

import { Body, clamp, Component, facing, ray, Seen, Sprite, Transform, type Aseprite, type Entity } from 'glyde'
import type { Hunt } from './hunt'
import { bear, boar, deer, duck, fox, rabbit, raccoon, small, SMALL, stag, wolf } from './look'
import { herds, river, TILE } from './valley'

export type Animal = 'rabbit' | 'deer' | 'stag' | 'boar' | 'bear' | 'wolf' | 'fox' | 'raccoon' | 'duck'
interface Nature {
  file: Aseprite
  /** Where its feet are in its picture. */
  anchor: number
  radius: number; high: number; health: number; meat: number
  walk: number; run: number
  /** How well it hears and sees, compared to a deer. */
  ears: number; eyes: number
  shadow: number
  /** Hearts that somebody loses when it runs into them. */
  force?: number
}
export const nature: Record<Animal, Nature> = {
  rabbit: { file: rabbit, anchor: 26 / 36, radius: 6, high: 13, health: 1, meat: 2, walk: 34, run: 158, ears: 0.8, eyes: 0.7, shadow: SMALL.shadow },
  deer: { file: deer, anchor: 58 / 76, radius: 9, high: 34, health: 3, meat: 7, walk: 30, run: 186, ears: 1, eyes: 1, shadow: SMALL.shadow + 1 },
  stag: { file: stag, anchor: 76 / 96, radius: 10, high: 38, health: 4, meat: 10, walk: 28, run: 182, ears: 1.1, eyes: 1.1, shadow: SMALL.shadow + 2 },
  boar: { file: boar, anchor: 40 / 56, radius: 10, high: 24, health: 5, meat: 9, walk: 26, run: 172, ears: 0.85, eyes: 0.6, shadow: SMALL.shadow + 2, force: 1 },
  bear: { file: bear, anchor: 80 / 104, radius: 15, high: 34, health: 11, meat: 18, walk: 24, run: 150, ears: 0.7, eyes: 0.6, shadow: SMALL.shadow + 2, force: 2 },
  wolf: { file: wolf, anchor: 43 / 60, radius: 9, high: 26, health: 4, meat: 3, walk: 40, run: 168, ears: 1.3, eyes: 1, shadow: SMALL.shadow + 1, force: 1 },
  fox: { file: fox, anchor: 31 / 44, radius: 7, high: 17, health: 2, meat: 2, walk: 38, run: 176, ears: 1.2, eyes: 0.9, shadow: SMALL.shadow },
  raccoon: { file: raccoon, anchor: 29 / 42, radius: 7, high: 15, health: 2, meat: 2, walk: 32, run: 118, ears: 0.8, eyes: 0.7, shadow: SMALL.shadow },
  duck: { file: duck, anchor: 31 / 44, radius: 7, high: 14, health: 1, meat: 2, walk: 16, run: 190, ears: 0.9, eyes: 1, shadow: SMALL.shadow },
}

type Mood = 'graze' | 'walk' | 'sleep' | 'alert' | 'warn' | 'flee' | 'charge' | 'fall' | 'eat'
export interface AnimalData { x: number; y: number; kind: Animal; herd?: number; health?: number; hurt?: boolean; /** The same for as long as it lives, for its tracks. */ id?: number }

/** So that the land can find the animal of an entity again. */
export const Wild = new Component({ beast: null as Beast | null })

const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))

export class Beast {
  readonly nature: Nature
  readonly entity: Entity
  mood: Mood = 'graze'
  looks: number
  /** How sure it is that somebody is there. From 1 on it runs. */
  fear = 0
  health: number
  hurt: boolean
  readonly id: number
  /** Ducks can. */
  private flies: boolean
  private home: { x: number; y: number }
  private shade: Entity
  private left = 0
  private goal: { x: number; y: number; food?: boolean } | null = null
  private clock = 0
  private stride = 0
  private side = 1
  private last = { x: 0, y: 0 }

  constructor(private hunt: Hunt, readonly kind: Animal, readonly herd: number, { x, y, health, hurt = false, id }: AnimalData) {
    const n = (this.nature = nature[kind])
    this.health = health ?? n.health
    this.hurt = hurt
    this.flies = kind === 'duck'
    this.home = { x, y }
    this.id = id ?? 1 + Math.floor(hunt.chance() * 1e9)
    this.looks = hunt.chance() * Math.PI * 2
    this.clock = hunt.chance() * 10
    this.left = hunt.chance() * 4
    this.entity = hunt.world.spawn(Transform.with({ x, y }), Body.with({ radius: n.radius, mass: 1, bounce: 0, layer: hunt.layers.animal, hits: this.flies ? 0 : 1 | hunt.layers.animal }), Seen, Wild.with({ beast: this }), Sprite.with({ sheet: n.file.sheet, anchorY: n.anchor }))
    this.shade = this.entity.spawn(Transform.with({ scale: kind === 'bear' ? 1.35 : 1 }), Sprite.with({ sheet: small, frame: n.shadow, z: -1 }))
    this.last = { x, y }
    // Not of each one in a herd, or nobody could read them.
    if (id === undefined && (herd < 0 || hunt.chance() < 0.5)) hunt.tracks.past(this)
  }
  get at() { return this.entity.get(Transform) }
  /** Does it know that somebody is there? */
  get wary(): boolean { return this.mood === 'alert' || this.mood === 'flee' || this.mood === 'charge' || this.mood === 'warn' }

  step(dt: number): void {
    const { hunt, nature: n } = this, body = this.entity.get(Body), { x, y } = this.at
    this.clock += dt
    this.left -= dt
    const speed = Math.hypot(body.vx, body.vy)
    if (this.mood === 'fall') { body.vx = body.vy = 0; this.at.up = Math.max(0, this.at.up - dt * 160); this.shade.get(Transform).up = -this.at.up; if (this.left <= 0 && this.at.up === 0) hunt.fallen(this); else this.show('sleep'); return }

    if (this.mood !== 'flee' && this.mood !== 'charge' && this.mood !== 'warn') this.sense(dt)
    let fast = 0, way = this.looks
    switch (this.mood) {
      case 'sleep':
        if (this.left <= 0) this.rest()
        break
      case 'graze':
        if (this.left <= 0) this.rest()
        break
      case 'alert': {
        const h = hunt.hero.at
        way = Math.atan2(h.y - y, h.x - x)
        if (this.left <= 0 && this.fear < 0.3) { this.mood = 'graze'; this.left = 2 + hunt.chance() * 3 }
        break
      }
      case 'eat':
        if (this.left <= 0) { this.left = 3.5; if (!hunt.eaten(this)) { this.mood = 'graze'; this.left = 1 } }
        break
      // Bears say first that somebody is too close.
      case 'warn': {
        const h = hunt.hero.at, far = Math.hypot(h.x - x, h.y - y)
        way = Math.atan2(h.y - y, h.x - x)
        if (this.left > 0) break
        if (far < 185 && hunt.hero.level === 0) this.charge(4.5)
        else { this.mood = 'alert'; this.left = 2; this.fear = 0.6 }
        break
      }
      case 'walk': {
        const g = this.goal
        const far = g ? Math.hypot(g.x - x, g.y - y) : 0
        if (g?.food && far < 34) { this.mood = 'eat'; this.left = 3; this.goal = null; break }
        if (!g || far < 14 || this.left <= 0) { this.mood = 'graze'; this.goal = null; this.left = 3 + hunt.chance() * 7; break }
        way = Math.atan2(g.y - y, g.x - x)
        fast = n.walk
        break
      }
      case 'flee': {
        const h = hunt.hero.at
        const away = Math.atan2(y - h.y, x - h.x)
        way = this.goal ? Math.atan2(this.goal.y - y, this.goal.x - x) : away
        // Not in a straight line, as rabbits do.
        way += Math.sin(this.clock * (this.kind === 'rabbit' ? 5 : 1.7)) * (this.kind === 'rabbit' ? 0.7 : 0.3)
        // Ducks come back to their water.
        if (this.flies && this.left < 2.5) { way = Math.atan2(this.home.y - y, this.home.x - x); if (Math.hypot(this.home.x - x, this.home.y - y) > 40) this.left = Math.max(this.left, 0.4) }
        fast = n.run * (this.hurt ? 0.82 : 1)
        // Those that hunt come back.
        if (this.left <= 0 && this.kind === 'wolf' && !this.hurt && hunt.wild) { this.mood = 'graze'; this.fear = 0.5; this.left = 2; this.goal = null; break }
        if (this.left <= 0) { this.mood = 'alert'; this.left = 2.5; this.goal = null; this.fear = Math.min(this.fear, 0.5) }
        break
      }
      case 'charge': {
        const h = hunt.hero.at
        way = Math.atan2(h.y - y, h.x - x)
        fast = n.run * 0.95
        if (hunt.hero.level === 0 && Math.hypot(h.x - x, h.y - y) < 13 + n.radius) { hunt.knocked(this); this.run(3) }
        else if (this.left <= 0 || hunt.hero.level > 0 || (this.kind === 'wolf' && hunt.hero.lantern)) this.run(5)
        break
      }
    }
    if (this.flies) {
      const high = this.mood === 'flee' ? Math.min(56, (Math.hypot(this.home.x - x, this.home.y - y)) * 0.5 + 6) : 0
      this.at.up += clamp(high - this.at.up, -dt * 50, dt * 70)
      this.shade.get(Transform).up = -this.at.up
    } else if (fast) way = this.around(way, fast > 60 ? 46 : 26)
    this.looks += turn(this.looks, way) * Math.min(1, dt * (fast > 60 ? 9 : 4))
    const push = Math.min(1, dt * (fast > 60 ? 8 : 5))
    body.vx += (Math.cos(this.looks) * fast - body.vx) * push
    body.vy += (Math.sin(this.looks) * fast - body.vy) * push
    this.stride += speed * dt
    // Those of a hurt one are close together, and easy to follow.
    if (Math.hypot(x - this.last.x, y - this.last.y) > (this.hurt ? 20 : 34)) { this.last = { x, y }; if (!this.flies) hunt.tracks.add(this, x, y, this.looks) }
    this.show(this.at.up > 3 || speed > 70 ? 'run' : speed > 8 ? 'walk' : this.mood === 'sleep' ? 'sleep' : this.mood === 'alert' || this.mood === 'warn' ? 'alert' : this.mood === 'eat' ? 'graze' : this.mood === 'graze' && this.left % 9 > 2.5 ? 'graze' : 'idle')
  }

  /** What to do next, when nothing disturbs it. It depends on the hour. */
  private rest(): void {
    const { hunt } = this, { x, y } = this.at, hour = hunt.hour
    const dice = hunt.chance()
    // These two are up at night, and look for what others have.
    const thief = this.kind === 'fox' || this.kind === 'raccoon'
    const food = thief && hunt.food(this.at, this.kind === 'raccoon' && hunt.dark > 0.4)
    if (food) { this.mood = 'walk'; this.left = 30; this.goal = { ...food, food: true }; return }
    const night = (hour > 21 || hour < 6.5) !== (thief || this.kind === 'wolf')
    if (night ? dice < 0.85 : hour > 12 && hour < 15 && dice < 0.3) { this.mood = 'sleep'; this.left = 10 + hunt.chance() * 15; return }
    this.mood = 'walk'
    this.left = 14
    const near = this.herd >= 0 ? hunt.herdAt(this.herd) : null
    const spread = this.flies ? 40 : near ? 90 : 130
    const from = near ?? (this.flies || this.kind === 'bear' ? this.home : { x, y })
    // Try a few places, and take one that is free.
    for (let i = 0; i < 6; i++) {
      const a = hunt.chance() * Math.PI * 2, far = 20 + hunt.chance() * spread
      const to = { x: from.x + Math.cos(a) * far, y: from.y + Math.sin(a) * far }
      if (this.flies ? hunt.water(to.x, to.y) : !hunt.land.blocks(to.x, to.y)) { this.goal = to; return }
    }
    this.goal = null
  }

  /** Turn aside before something that is in the way. */
  private around(way: number, ahead: number): number {
    const { land } = this.hunt, { x, y } = this.at
    const free = (a: number) => !land.blocks(x + Math.cos(a) * ahead, y + Math.sin(a) * ahead) && !land.blocks(x + Math.cos(a) * ahead * 0.5, y + Math.sin(a) * ahead * 0.5)
    if (free(way)) return way
    for (const off of [0.5, 1, 1.5, 2.1, 2.7]) for (const side of [this.side, -this.side]) if (free(way + off * side)) { this.side = side; return way + off * side }
    return way + Math.PI
  }

  /** Ears, nose and eyes. */
  private sense(dt: number): void {
    const { hunt, nature: n } = this, { hero, wind } = hunt, { x, y } = this.at
    const dx = hero.at.x - x, dy = hero.at.y - y, far = Math.hypot(dx, dy)
    if (far > 560 || hunt.over) { this.fear = Math.max(0, this.fear - dt * 0.12); return }
    const asleep = this.mood === 'sleep'
    let much = 0
    // Up in a hide, nothing smells or hears anybody.
    if (hero.level === 0) {
      const loud = hero.noise * n.ears * (asleep ? 0.7 : 1)
      if (far < loud) much += (1 - far / loud) * 2.2 + 0.25
      // The wind blows from the hunter to here.
      const down = (-dx * Math.cos(wind) - dy * Math.sin(wind)) / Math.max(far, 1)
      const reach = 330 * hero.scent
      if (down > 0.55 && far < reach) much += (1 - far / reach) * (down - 0.4) * 1.5
      const off = Math.abs(turn(this.looks, Math.atan2(dy, dx)))
      const shows = (hero.moving ? 270 : 150) * (hero.low ? 0.5 : 1) * (hero.hidden ? 0.5 : 1) * n.eyes * (hero.lantern ? 1.5 : hunt.dark > 0.6 ? 0.6 : 1)
      if (!asleep && off < 1.35 && far < shows && !ray(hunt.world, this.at, hero.at, { hits: 1 })) much += (1 - far / shows) * 2 + 0.2
    }
    this.fear = clamp(this.fear + (much > 0 ? much * dt : -dt * 0.14), 0, 1.2)
    if (this.fear >= 1) this.startle()
    else if (this.fear > 0.4 && this.mood !== 'alert') { this.mood = 'alert'; this.left = 2.5; if (hunt.land.sees(this.at) > 0.3) hunt.sound('hush', { at: this.at, reach: 500 }) } else if (this.mood === 'alert' && much > 0) this.left = 1.5
  }

  /** It has had enough. */
  startle(): void {
    if (this.mood === 'flee' || this.mood === 'charge' || this.mood === 'fall') return
    const { hunt } = this, h = hunt.hero
    const far = h.level === 0 ? Math.hypot(h.at.x - this.at.x, h.at.y - this.at.y) : Infinity
    // Not all of them are afraid.
    if ((this.kind === 'boar' || this.kind === 'bear') && this.hurt && far < 320) return this.charge(this.kind === 'bear' ? 6 : 4)
    if (this.kind === 'bear' && far < 210) {
      if (this.mood !== 'warn') { this.mood = 'warn'; this.left = 1.5; hunt.sound('roar', { at: this.at, reach: 900 }); hunt.warned() }
      return
    }
    // Fire keeps wolves away, and by day they keep away themselves.
    if (this.kind === 'wolf' && !this.hurt && hunt.wild && !h.lantern && far < 420) { hunt.alarm(this); return this.charge(6) }
    this.run(3.5 + hunt.chance() * 2)
    hunt.alarm(this)
  }
  private charge(seconds: number): void {
    this.mood = 'charge'; this.left = seconds
    this.hunt.sound(this.kind === 'wolf' ? 'growl' : this.kind === 'bear' ? 'roar' : 'grunt', { at: this.at, reach: 800 })
  }
  /** A shot, or something else that nobody stays for. */
  flee(): void { if (this.mood !== 'fall' && this.mood !== 'flee' && !(this.hurt && this.mood === 'charge')) this.run(4.5 + this.hunt.chance() * 2) }
  private run(seconds: number): void {
    this.mood = 'flee'; this.left = seconds; this.fear = 1; this.goal = null
    this.hunt.rustle(this)
  }

  /** An arrow. True if that was all. */
  hit(damage: number): boolean {
    this.health -= damage
    if (this.health <= 0) { this.mood = 'fall'; this.left = 0.7; return true }
    this.hurt = true
    this.mood = 'graze'; this.fear = 1.2
    this.startle()
    return false
  }

  private show(name: string): void {
    const { frames } = this.nature.file.clips[`${name}-${facing(this.looks)}`]
    const i = name === 'walk' || name === 'run' ? this.stride / (this.flies && name === 'run' ? 12 : name === 'run' ? (this.kind === 'rabbit' ? 11 : 13) : this.kind === 'rabbit' ? 5 : 7) : this.clock * (name === 'graze' ? 2.4 : 1.1)
    this.entity.get(Sprite).frame = frames[Math.floor(i) % frames.length]
  }
}

/** Where a herd wants to be: at its meadow, and twice a day at the river. */
export function herdGoal(herd: number, hour: number, day: number): { x: number; y: number } {
  const [c, r] = herds[herd]
  const wet = river(c)
  const thirsty = Math.abs(wet - r) < 34 && ((hour > 9.5 && hour < 11) || (hour > 17.5 && hour < 19))
  if (thirsty) return { x: (c + 0.5) * TILE, y: (wet + (r < wet ? -4 : 4)) * TILE }
  const a = herd * 2.1 + day * 1.7 + Math.floor(hour / 3)
  return { x: (c + Math.cos(a) * 4) * TILE, y: (r + Math.sin(a) * 4) * TILE }
}
