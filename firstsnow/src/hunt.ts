// The game: four days in the valley.

import { animate, Body, clamp, Component, fade, facing, layers, Light, noise, Particles, Physics, rgb, Scene, signal, Sprite, Transform, isometric, lens, World, type Entity, type Land, type PlayOptions, type Script, rect, Shape, alpha, line } from 'glyde'
import { Beast, herdGoal, nature, type Animal, type AnimalData, Wild } from './animals'
import { Forest, WIDE } from './forest'
import { Hunter, type Gun } from './hero'
import { art, makeLand, PAINT, small, SMALL } from './look'
import { allSounds, playMusic, sound, type sounds } from './sounds'
import { actions, best, DAY, DAYS, FULL, game as store, settings, type Find, type Game, type Weapon } from './store'
import { Tracks } from './tracking'
import { Screen, Stick } from './ui'
import { BED, DOORSTEP, GATE, hourOf, huts, nameOf, SIZE, skyAt, SMOKEHOUSE, STOVE, TILE, valley } from './valley'

/** What lies around, and can be picked up. */
export const Lying = new Component({ what: 'arrow' as 'arrow' | 'bundle' | 'carcass', meat: 0, done: 0, kind: 'deer' as Animal, frame: 0 })
interface Flight { entity: Entity; x: number; y: number; high: number; vx: number; vy: number; rise: number; damage: number; left: number }
const FALL = 220
/** Arrows that fit into the quiver. */
const QUIVER = 14
/** So much ammunition fits into the pockets. */
const POCKET = 12
export const HEARTS = 3
const SHOT = '#ffe9b0'
const FOUND: Record<Find, string> = {
  string: 'A better bowstring. Arrows fly further, and hit harder.', soap: 'Soap from pine needles. They smell you only from half as far.',
  shotgun: 'An old shotgun, with 6 shells. For what flies, runs, or comes too close.',
  boots: 'Warm boots with soft soles. You are faster, and quieter.', bag: 'A larger bag. It holds half as much again.',
}

export class Hunt extends Scene {
  background = '#10151a' as const
  assets = [...art, ...allSounds]
  actions = actions
  view = isometric({ tile: TILE, width: 64, height: 32, level: 48 })
  lens = lens({ bloom: 0.35, vignette: 0.3 })
  readonly layers = layers('hero', 'animal')
  readonly leaves = new Particles({ life: [0.4, 0.9], speed: [10, 60], size: [2, 3.5], sizeTo: 1, drag: 2, up: [0, 6], rise: [20, 60], fall: 160, round: 0, colors: ['#c79a45', '#8a7a3c', '#8a7a3c00'] })
  private drift = new Particles({ life: [2, 4], speed: [26, 60], spread: 0.5, size: [2, 3], up: [8, 50], rise: [-9, 2], round: 0, spin: [-0.6, 0.6], colors: ['#c79a4500', '#c79a45', '#b98a3a', '#b98a3a00'] })
  private breath = new Particles({ life: [1.2, 2], speed: [14, 30], spread: 0.7, size: [3, 5], sizeTo: [9, 14], up: 24, rise: [2, 8], colors: ['#ffffff50', '#ffffff30', '#ffffff00'] })
  private snow = new Particles({ life: 3.4, speed: [5, 40], size: [1.5, 3], up: [120, 200], rise: [-66, -48], colors: ['#ffffff', '#ffffff', '#ffffffc0'], limit: 1500 })
  private smoke = new Particles({ life: [2, 4], speed: [6, 16], spread: 1, size: [5, 8], sizeTo: [14, 24], rise: [16, 26], colors: ['#c8c8c860', '#c8c8c840', '#c8c8c800'] })
  private flash = new Particles({ life: [0.05, 0.12], speed: [60, 260], spread: 0.5, size: [3, 6], sizeTo: 1, drag: 6, up: 18, colors: ['#fff6d8', '#ffc85a', '#ff8a2a00'], glow: true })
  private powder = new Particles({ life: [0.7, 1.6], speed: [14, 80], spread: 0.6, size: [4, 7], sizeTo: [12, 20], drag: 4, up: 18, rise: [4, 14], colors: ['#d8d4cc90', '#c8c4bc50', '#c8c4bc00'] })
  private mist = new Particles({ life: [7, 11], speed: [6, 16], spread: 0.6, size: [60, 110], sizeTo: [110, 170], up: [2, 26], colors: ['#b8c4d000', '#b8c4d016', '#b8c4d012', '#b8c4d000'], limit: 60 })
  systems = [new Physics({ gravity: { x: 0, y: 0 }, substeps: 1 }), animate, this.leaves, this.drift, this.breath, this.snow, this.smoke, this.flash, this.powder, this.mist]

  private dice = new World({ capacity: 2, seed: 1 + Math.floor(Math.random() * 1e6) })
  /** From 0 to 1. Tests can set where it starts. */
  chance = (): number => this.dice.random()
  /** Where they are: here, or in the valley when it is null. */
  readonly forest: Forest | null
  readonly land: Land
  private build = () => makeLand({
    columns: this.forest ? WIDE : SIZE, rows: this.forest ? WIDE : SIZE, levels: 3, size: 16, near: 2, piece: this.forest?.fill ?? valley,
    things: {
      animal: {
        make: (_, d: AnimalData) => new Beast(this, d.kind, d.herd ?? -1, d).entity,
        keep: (e) => { const b = e.get(Wild).beast!, { x, y } = e.get(Transform); return b.mood === 'fall' ? null : { x: Math.round(x), y: Math.round(y), kind: b.kind, herd: b.herd, health: b.health, hurt: b.hurt, id: b.id } },
      },
      arrow: {
        make: (world, d: { x: number; y: number; level: number; frame: number }) => world.spawn(Transform.with({ x: d.x, y: d.y, level: d.level }), Lying.with({ what: 'arrow', frame: d.frame }), Sprite.with({ sheet: small, frame: SMALL.stuck + d.frame, anchorY: 0.75 })),
        keep: (e) => ({ x: Math.round(e.get(Transform).x), y: Math.round(e.get(Transform).y), level: e.get(Transform).level, frame: e.get(Lying).frame }),
      },
      // It lies there until somebody has worked on it.
      carcass: {
        make: (world, d: { x: number; y: number; meat: number; kind: Animal; way: number; done: number }) => {
          const n = nature[d.kind]
          return world.spawn(Transform.with({ x: d.x, y: d.y }), Lying.with({ what: 'carcass', meat: d.meat, kind: d.kind, done: d.done, frame: d.way }), Sprite.with({ sheet: n.file.sheet, frame: n.file.clips[`sleep-${d.way}`].frames[0], anchorY: n.anchor }))
        },
        keep: (e) => { const { meat, kind, frame, done } = e.get(Lying); return { x: Math.round(e.get(Transform).x), y: Math.round(e.get(Transform).y), meat, kind, way: frame, done } },
      },
      bundle: {
        make: (world, d: { x: number; y: number; meat: number; kind: Animal }) => world.spawn(Transform.with({ x: d.x, y: d.y }), Lying.with({ what: 'bundle', meat: d.meat, kind: d.kind }), Sprite.with({ sheet: small, frame: SMALL.bundle + (d.meat > 8 ? 2 : d.meat > 3 ? 1 : 0), anchorY: 0.7 })),
        keep: (e) => ({ x: Math.round(e.get(Transform).x), y: Math.round(e.get(Transform).y), meat: e.get(Lying).meat, kind: e.get(Lying).kind }),
      },
    },
  })
  readonly tracks: Tracks
  readonly hero: Hunter
  private stick = new Stick(this)
  private flights: Flight[] = []
  private lamps: Entity[] = []
  /** The other one, while they are away. */
  private valley: Game['land'] | null = null
  private trips = 0

  // What the screen shows.
  readonly day = signal(1)
  readonly part = signal('')
  readonly arrows = signal(8)
  readonly cartridges = signal(6)
  readonly shells = signal(0)
  readonly weapon = signal<Weapon>('bow')
  readonly hearts = signal(HEARTS)
  /** How far the work on an animal is, from 0 to 1, or -1. */
  readonly work = signal(-1)
  readonly meat = signal(0)
  readonly hung = signal(0)
  readonly finds = signal<readonly Find[]>([])
  readonly message = signal('')
  readonly use = signal<{ label: string; run: () => void } | null>(null)
  readonly blows = signal(0)
  readonly ended = signal<'won' | 'lost' | null>(null)
  readonly asleep = signal(false)
  time = 0
  /** Where the wind goes, in the world. */
  wind = 0
  /** Where the mouse is, on the screen. Null for those who play without one. */
  pointer: { x: number; y: number } | null = null
  private searched: string[] = []
  private until = 0
  private job: { entity: Entity | null; seconds: number; done: number; end: () => void } | null = null
  private healing = 0
  private hints = 0
  private dusk = false

  /** `from` is where to go on. Without it, the first morning begins. */
  constructor(from: Game | null = store.peek().now) {
    super()
    this.forest = from?.forest ? new Forest(from.forest.seed) : null
    this.land = this.build()
    this.tracks = new Tracks(this)
    if (from) {
      this.trips = from.trips; this.weapon.value = from.weapon
      this.cartridges.value = from.cartridges; this.shells.value = from.shells
      if (this.forest) this.valley = from.land
      this.day.value = from.day; this.time = from.time
      this.arrows.value = from.arrows; this.meat.value = from.meat; this.hung.value = from.hung
      this.finds.value = from.finds; this.searched = [...from.searched]
      this.land.load(from.forest?.land ?? from.land)
      this.hints = 9
    }
    this.hero = new Hunter(this, from?.x ?? DOORSTEP.x, from?.y ?? DOORSTEP.y, from?.level ?? 0)
    this.land.follow = this.hero.entity
    this.land.sight = { from: this.hero.entity, looks: 0, spread: 2.5, reach: 560, near: 80 }
    this.land.unseen = '#98a0b2'
    const lamp = (x: number, y: number, radius: number, color: number, level = 0) => this.world.spawn(Transform.with({ x: x * TILE, y: y * TILE, level }), Light.with({ radius, color }))
    if (this.forest) { lamp(54.5, 102.2, 170, 0xff6ab8ff); this.lens.vignette = 0.5 }
    else this.lamps = [lamp(STOVE.column + 0.5, STOVE.row + 1.3, 190, 0xff4a9cff), lamp(98.5, 87.9, 170, 0xff6ab8ff), lamp(SMOKEHOUSE.column + 1, SMOKEHOUSE.row + 2.4, 70, 0xff3a80ff), lamp(GATE.column + 2.5, GATE.row + 2.2, 150, 0xff6ab8ff), lamp(BED.column + 1.6, BED.row + 0.6, 120, 0xff5aaaff, 1)]
    this.sky()
  }
  enter() {
    this.camera.follow(this.hero.entity, { smooth: 0.18, ahead: 0.15 })
    this.dusk = this.dark > 0.5
    playMusic(this.audio, this.dusk ? 'night' : 'day', 1.5)
    if (!this.hints) this.say(`${DAYS} days until the snow. Fill the smokehouse.`, 7)
    else this.say(this.forest ? 'The deep forest. Nobody was ever here.' : `Day ${this.day.peek()} of ${DAYS}.`, 5)
  }

  get hour(): number { return hourOf(this.time) }
  /** From 0 at day to 1 at night. */
  get dark(): number { const h = this.hour; return h < 7.5 ? clamp((7.5 - h) / 2, 0, 1) : clamp((h - 18.5) / 2, 0, 1) }
  /** Seconds since the first morning. */
  get clock(): number { return (this.day.peek() + this.time) * DAY }
  /** Where and when wolves are not afraid. */
  get wild(): boolean { return this.forest !== null || this.dark > 0.4 }
  get over(): boolean { return this.ended.peek() !== null || this.asleep.peek() }
  get room(): number { return this.finds.peek().includes('bag') ? 18 : 12 }
  get beasts(): Beast[] {
    const { entities, count } = this.world.query([Wild]), { beast } = this.world.store(Wild)
    return Array.from(entities.subarray(0, count), (e) => beast[e]!)
  }
  herdAt(herd: number) {
    if (!this.forest) return herdGoal(herd, this.hour, this.day.peek())
    const { column, row } = this.forest.clearings[herd], a = herd + Math.floor(this.hour / 3)
    return { x: (column + Math.cos(a) * 3) * TILE, y: (row + Math.sin(a) * 3) * TILE }
  }
  say(text: string, seconds = 4) { this.message.value = text; this.until = this.steps + seconds * this.stepRate }

  step(dt: number) {
    const { hero } = this
    if (!this.over) {
      this.time += dt / DAY
      hero.step(dt)
      this.labor(dt)
      if (this.hearts.peek() < HEARTS && (this.healing += dt) > 28) { this.healing = 0; this.hearts.value++ }
      if (this.time >= 1) this.tired()
    } else hero.entity.get(Body).vx = hero.entity.get(Body).vy = 0
    this.land.sight!.looks = hero.looks
    for (const b of this.beasts) b.step(dt)
    this.fly(dt)
    this.air()
    if (this.steps % 12 === 0) { this.sky(); this.look(); this.teach(); this.tracks.update() }
    if (this.message.peek() && this.steps > this.until) this.message.value = ''
    if (this.use.peek() && !this.over && this.input.pressed('use')) this.use.peek()!.run()
  }

  // ---------------------------------------------------------- the valley

  private sky() {
    const grey = this.day.peek() === DAYS ? clamp((this.hour - 10) / 5, 0, 0.8) : 0
    const [r, g, b] = skyAt(this.time, grey)
    // Under the trees it is darker, and a little green.
    this.land.sky = this.forest ? rgb(r * 0.72, g * 0.82, b * 0.8) : rgb(r, g, b)
    const { dark } = this
    // Stove, door, smokehouse, gate, and a candle next to the bed. The deep forest has none of them.
    if (!this.forest) {
      const bright = [0.45 + dark * 0.55, dark, this.hung.peek() ? 0.3 + dark * 0.6 : 0, 0.3 + dark * 0.7, dark]
      this.lamps.forEach((lamp, i) => { lamp.get(Light).strength = bright[i] })
    }
    // It turns slowly, and is another one each day.
    const t = this.day.peek() * 7.3 + this.time * 3
    this.wind = noise(t, 4.5) * Math.PI * 4
    this.blows.value = facing(this.wind + Math.PI / 4, 16)
    this.part.value = nameOf(this.time)
    const dusk = dark > 0.5
    if (dusk !== this.dusk && !this.ended.peek()) { this.dusk = dusk; playMusic(this.audio, dusk ? 'night' : 'day', 4) }
  }
  private air() {
    const { hero, camera, wind, dark } = this, { x, y } = hero.at
    const somewhere = () => ({ x: camera.x + (Math.random() - 0.5) * 900, y: camera.y + (Math.random() - 0.5) * 900 })
    if (this.steps % 14 === 0) { const p = somewhere(); this.drift.burst(p.x, p.y, 1, { angle: wind }) }
    const cold = 0.4 + this.dark * 0.6
    if (this.steps % 330 < 14 && this.steps % 5 === 0 && hero.level === 0) { this.breath.level = 0; this.breath.burst(x, y, 1 + Math.round(cold), { angle: wind }) }
    if (this.forest) {
      if (this.steps % 34 === 0) { const p = somewhere(); this.mist.burst(p.x, p.y, 1, { angle: wind }) }
      if (dark && this.steps % 2600 === 1300) this.sound('howl', { volume: 0.7 })
      return
    }
    if (this.hung.peek() && this.steps % 40 === 0) this.smoke.burst((SMOKEHOUSE.column + 1) * TILE, (SMOKEHOUSE.row + 1) * TILE, 1, { angle: wind, up: 68 })
    if (this.steps % 50 === 0) this.smoke.burst((STOVE.column + 0.5) * TILE, (STOVE.row + 0.5) * TILE, 1, { angle: wind, up: 150 })
    if (this.day.peek() === DAYS && this.hour > 14) for (let i = 0; i < 3; i++) { const p = somewhere(); this.snow.burst(p.x, p.y, 1, { angle: wind }) }
  }
  /** Others nearby run too. */
  alarm(from: Beast) {
    this.play(this.panic(from))
  }
  private *panic(from: Beast): Script {
    const { x, y } = from.at
    yield 0.18
    for (const b of this.beasts) if (b !== from && (b.herd >= 0 && b.herd === from.herd ? 420 : 110) > Math.hypot(b.at.x - x, b.at.y - y)) b.startle()
  }
  rustle(b: Beast) {
    this.sound(b.kind === 'duck' ? 'quack' : 'rustle', { at: b.at, reach: 620 })
    this.leaves.burst(b.at.x, b.at.y, 6)
  }

  /** For foxes and raccoons: something that lies around, or the smokehouse. */
  food(at: { x: number; y: number }, bold: boolean): { x: number; y: number } | null {
    let found: { x: number; y: number } | null = null, least = 420
    for (const e of this.lying()) {
      if (e.get(Lying).what === 'arrow') continue
      const { x, y } = e.get(Transform), far = Math.hypot(x - at.x, y - at.y)
      if (far < least) { least = far; found = { x, y } }
    }
    const house = { x: (SMOKEHOUSE.column + 1) * TILE, y: (SMOKEHOUSE.row + 2.7) * TILE }
    if (!found && bold && !this.forest && this.hung.peek() > 0 && Math.hypot(house.x - at.x, house.y - at.y) < 800) return house
    return found
  }
  /** One bite. False if there is nothing left. */
  eaten(b: Beast): boolean {
    const e = this.lying().find((e) => e.get(Lying).what !== 'arrow' && Math.hypot(e.get(Transform).x - b.at.x, e.get(Transform).y - b.at.y) < 50)
    if (e) {
      if (this.job?.entity === e) return false
      if (--e.get(Lying).meat <= 0) e.destroy()
      this.say(`A ${b.kind} is at your meat.`)
      return true
    }
    if (this.forest || !this.hung.peek() || Math.hypot((SMOKEHOUSE.column + 1) * TILE - b.at.x, (SMOKEHOUSE.row + 2.7) * TILE - b.at.y) > 60) return false
    this.hung.value--
    this.sound('door', { rate: 1.3, at: b.at, reach: 700 })
    this.say('A raccoon is at the smokehouse!')
    return true
  }
  private lying(): Entity[] {
    const { entities, count } = this.world.query([Lying, Transform])
    return Array.from(entities.subarray(0, count), (i) => this.world.entity(i))
  }
  warned() { this.say('A bear. Go back, slowly.', 3) }

  // -------------------------------------------------------------- the guns

  ammo(w: Weapon): number { return (w === 'bow' ? this.arrows : w === 'rifle' ? this.cartridges : this.shells).peek() }
  get weapons(): Weapon[] { return this.finds.peek().includes('shotgun') ? ['bow', 'rifle', 'shotgun'] : ['bow', 'rifle'] }
  /** The next one, or this one if they have it. */
  swap(to?: Weapon) {
    const all = this.weapons, now = this.weapon.peek(), next = to ?? all[(all.indexOf(now) + 1) % all.length]
    if (next === now || !all.includes(next) || this.hero.draw >= 0) return
    this.weapon.value = next
    this.hero.loading = 0.35
    this.sound('pick', { rate: 0.7 })
  }
  /** Much faster than an arrow, so it is there at once. */
  fire(way: number, far: number, gun: Gun) {
    const { hero } = this, { x, y } = hero.at, rifle = gun.pellets === 1
    if (rifle) this.cartridges.value--; else this.shells.value--
    const hits = new Map<Beast, number>(), beasts = this.beasts
    const mx = x + Math.cos(way) * 18, my = y + Math.sin(way) * 18
    for (let i = 0; i < gun.pellets; i++) {
      const a = rifle ? way : way + (this.chance() - 0.5) * 2 * gun.wide, dx = Math.cos(a), dy = Math.sin(a), reach = rifle ? gun.reach : gun.reach * (0.8 + this.chance() * 0.2)
      let t = 10, hit: Beast | undefined
      for (; t < reach; t += 6) {
        const px = x + dx * t, py = y + dy * t
        hit = beasts.find((b) => b.mood !== 'fall' && Math.hypot(b.at.x - px, b.at.y - py) < b.nature.radius + (rifle ? 4 : 6))
        // From a hide it goes over what is near.
        if (hit || this.land.blocks(px, py, hero.level && t < far * 0.5 ? 1 : 0) === 1) break
      }
      if (hit) hits.set(hit, (hits.get(hit) ?? 0) + gun.damage)
      else this.leaves.burst(x + dx * t, y + dy * t, rifle ? 5 : 1)
      if (rifle || i % 2 === 0) this.play(this.trace(mx, my, x + dx * t, y + dy * t))
    }
    this.flash.burst(mx, my, rifle ? 9 : 16, { angle: way })
    this.powder.burst(mx, my, rifle ? 5 : 9, { angle: way })
    this.play(this.blaze(mx, my))
    this.sound(rifle ? 'rifle' : 'shotgun')
    this.camera.shake(rifle ? 5 : 8, 0.25)
    this.shake(1, 0.18)
    for (const [b, damage] of hits) {
      const down = b.hit(damage * (b.wary ? 1 : 1.5))
      this.sound(down ? 'down' : 'hit', { at: b.at, reach: 800 })
      this.leaves.burst(b.at.x, b.at.y, 8)
      if (!down) this.wounded(b)
    }
    // Everybody hears that.
    for (const b of beasts) if (!hits.has(b) && Math.hypot(b.at.x - x, b.at.y - y) < (rifle ? 900 : 760)) b.flee()
  }
  private *trace(x: number, y: number, tx: number, ty: number): Script {
    const e = this.world.spawn(Transform.with({ x, y, up: 16, level: this.hero.level }), line([[0, 0], [tx - x, ty - y]].flat(), SHOT, { width: 1, glow: true }))
    yield 0.05
    e.destroy()
  }
  private *blaze(x: number, y: number): Script {
    const e = this.world.spawn(Transform.with({ x, y }), Light.with({ radius: 300, color: 0xff8ad8ff }))
    yield 0.07
    e.get(Light).strength = 0.4
    yield 0.06
    e.destroy()
  }
  private wounded(b: Beast) {
    this.tracks.follow(b.id, b.kind)
    this.say(b.nature.force ? 'Now it is angry!' : 'It is hurt. Follow the tracks.')
  }

  // ---------------------------------------------------------------- the bow

  /** The animal that somebody without a mouse means: seen, near, and about in front. With the speed of an arrow, where it will be. */
  target(looks: number, speed = 0): { x: number; y: number } | null {
    const { at } = this.hero
    let found: Beast | null = null, least = Infinity
    for (const b of this.beasts) {
      if (b.mood === 'fall') continue
      const dx = b.at.x - at.x, dy = b.at.y - at.y, far = Math.hypot(dx, dy)
      const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - looks), Math.cos(Math.atan2(dy, dx) - looks)))
      if (far > 480 || off > 0.6 || this.land.sees(b.at) < 0.4) continue
      if (far + off * 300 < least) { least = far + off * 300; found = b }
    }
    if (!found) return null
    const body = found.entity.get(Body), t = speed ? Math.hypot(found.at.x - at.x, found.at.y - at.y) / speed : 0
    return { x: found.at.x + body.vx * t, y: found.at.y + body.vy * t }
  }
  shoot(from: { x: number; y: number; high: number }, to: { x: number; y: number }, speed: number, draw: number) {
    this.arrows.value--
    const far = Math.max(1, Math.hypot(to.x - from.x, to.y - from.y)), t = far / speed
    const way = Math.atan2(to.y - from.y, to.x - from.x)
    // It aims at the middle of an animal, not at its feet.
    const rise = (6 - from.high + FALL * t * t / 2) / t
    const entity = this.world.spawn(Transform.with({ x: from.x, y: from.y, level: Math.floor(from.high / 48), up: from.high % 48 }), Sprite.with({ sheet: small, frame: SMALL.arrow + facing(way, 16) }))
    this.flights.push({ entity, ...from, vx: Math.cos(way) * speed, vy: Math.sin(way) * speed, rise, left: 3, damage: 1 + (draw > 0.6 ? 1 : 0) + (draw > 0.95 ? 1 : 0) + (this.finds.peek().includes('string') ? 1 : 0) })
    this.sound('shot')
    this.shake(0.3, 0.08)
  }
  private fly(dt: number) {
    if (!this.flights.length) return
    const beasts = this.beasts
    this.flights = this.flights.filter((f) => {
      // In small steps, or a fast one would jump over a rabbit.
      for (let i = 0; i < 2; i++) {
        const t = dt / 2
        f.x += f.vx * t; f.y += f.vy * t
        f.rise -= FALL * t
        f.high += f.rise * t
        const level = Math.max(0, Math.floor(f.high / 48))
        const b = beasts.find((b) => b.mood !== 'fall' && f.high < b.nature.high + b.at.up && f.high > b.at.up - 4 && Math.hypot(b.at.x - f.x, b.at.y - f.y) < b.nature.radius + 4)
        if (b) { this.struck(b, f); return false }
        if (f.high <= 1 || this.land.blocks(f.x, f.y, Math.min(level, 2)) === 1) { this.stuck(f); return false }
      }
      Object.assign(f.entity.get(Transform), { x: f.x, y: f.y, level: Math.floor(Math.max(0, f.high) / 48), up: Math.max(0, f.high) % 48 })
      return (f.left -= dt) > 0 || (f.entity.destroy(), false)
    })
  }
  private stuck(f: Flight) {
    f.entity.destroy()
    this.sound('thud', { at: f, reach: 700 })
    const { x, y } = f, back = Math.hypot(f.vx, f.vy)
    // In front of what it hit, so that it can be reached.
    if (!this.water(x, y)) this.land.add('arrow', { x: x - f.vx / back * 5, y: y - f.vy / back * 5, level: 0, frame: facing(Math.atan2(f.vy, f.vx)) })
    for (const b of this.beasts) if (Math.hypot(b.at.x - x, b.at.y - y) < 70) b.fear = Math.max(b.fear, 0.8)
  }
  water(x: number, y: number): boolean { const { column, row } = this.land.at(x, y); return this.land.get(column, row) === 'water' }
  private struck(b: Beast, f: Flight) {
    f.entity.destroy()
    // Calm ones stand still, so it hits better.
    const down = b.hit(f.damage * (b.wary ? 1 : 2))
    this.sound(down ? 'down' : 'hit', { at: b.at, reach: 800 })
    this.leaves.burst(b.at.x, b.at.y, 8)
    this.shake(down ? 0.6 : 0.4, 0.12)
    if (b.herd >= 0) this.alarm(b)
    // The arrow falls next to it.
    this.land.add('arrow', { x: b.at.x + 10, y: b.at.y - 6, level: 0, frame: facing(Math.atan2(f.vy, f.vx)) })
    if (!down) this.wounded(b)
  }
  /** It lies on the ground, and waits for the hunter. */
  fallen(b: Beast) {
    let { x, y } = b.at
    // What falls into the water drifts to the bank.
    for (let i = 0; i < 160 && (this.water(x, y) || this.land.blocks(x, y)); i++) { x = b.at.x + Math.cos(i * 2.4) * i * 1.6; y = b.at.y + Math.sin(i * 2.4) * i * 1.6 }
    b.entity.destroy()
    this.tracks.forget(b.id)
    this.leaves.burst(x, y, 12)
    this.land.add('carcass', { x, y, meat: b.nature.meat, kind: b.kind, way: facing(b.looks), done: 0 })
  }
  // -------------------------------------------------------------- the work

  /** Kneel down, and take some time for something. */
  private kneel(at: { x: number; y: number }, seconds: number, end: () => void, entity: Entity | null = null) {
    const { hero } = this
    if (this.job || hero.stun > 0) return
    hero.kneels = true
    hero.looks = Math.atan2(at.y - hero.at.y, at.x - hero.at.x)
    this.job = { entity, seconds, done: entity?.get(Lying).done ?? 0, end }
    this.use.value = null
  }
  private labor(dt: number) {
    const { job } = this
    if (!job) return
    if (job.entity && !job.entity.alive) return this.rest()
    job.done += dt / job.seconds
    if (job.entity) {
      const { x, y } = job.entity.get(Transform)
      job.entity.get(Lying).done = job.done
      if (this.steps % 48 === 0) { this.sound('work', { rate: 0.9 + Math.random() * 0.2 }); this.leaves.burst(x, y, 2) }
      this.work.value = Math.min(1, Math.round(job.done * 40) / 40)
    }
    if (job.done < 1) return
    this.rest()
    job.end()
  }
  /** Get up again. What was done on an animal stays done. */
  rest() {
    this.job = null
    this.hero.kneels = false
    if (this.work.peek() !== -1) this.work.value = -1
  }
  private butcher(e: Entity) {
    const { x, y } = e.get(Transform), { meat, kind } = e.get(Lying)
    this.kneel({ x, y }, 1 + meat * 0.2, () => {
      e.destroy()
      this.leaves.burst(x, y, 6)
      const bundle = this.land.add('bundle', { x, y, meat, kind })
      if (bundle) this.take(bundle)
    }, e)
  }

  // ------------------------------------------------------------- the dangers

  /** An animal ran into them. */
  knocked(b: Beast) {
    const { hero } = this
    if (hero.stun > 0 || this.over) return
    hero.stun = 1.5
    this.rest()
    this.healing = 0
    this.hearts.value = Math.max(0, this.hearts.peek() - (b.nature.force ?? 1))
    const way = b.looks, body = hero.entity.get(Body)
    body.vx = Math.cos(way) * 230; body.vy = Math.sin(way) * 230
    const lost = Math.min(3, this.arrows.peek())
    this.arrows.value -= lost
    for (let i = 0; i < lost; i++) {
      const a = way + 1.5 + i * 1.6, x = hero.at.x + Math.cos(a) * 44, y = hero.at.y + Math.sin(a) * 44
      if (!this.land.blocks(x, y)) this.land.add('arrow', { x, y, level: 0, frame: i * 2 })
      else this.arrows.value++
    }
    this.camera.shake(7, 0.4)
    this.sound('knock')
    this.shake(1, 0.4)
    if (this.hearts.peek() === 0) { this.play(this.faint()); return }
    this.say(lost ? 'It knocked you over. Your arrows are all around.' : 'It knocked you over.')
  }

  // ----------------------------------------------------- things in reach

  private look() {
    const { hero, land } = this, { x, y } = hero.at, { level } = hero
    if (this.over || hero.stun > 0 || hero.kneels) { if (this.use.peek()) this.use.value = null; return }
    let found: { label: string; run: () => void } | null = null, least = Infinity
    const offer = (far: number, reach: number, label: string, run: () => void) => { if (far < reach && far < least) { least = far; found = { label, run } } }
    for (const e of this.lying()) {
      const at = e.get(Transform), what = e.get(Lying), far = Math.hypot(at.x - x, at.y - y)
      if (at.level !== level || far > 40) continue
      if (what.what === 'arrow') {
        if (far < 26 && this.arrows.peek() < QUIVER) { e.destroy(); this.arrows.value++; this.sound('pick') }
      } else if (what.what === 'carcass') offer(far, 40, `Butcher the ${what.kind}`, () => this.butcher(e))
      else offer(far, 40, 'Take the meat', () => this.take(e))
    }
    const { column, row } = land.at(x, y)
    for (let r = row - 1; r <= row + 1; r++) for (let c = column - 1; c <= column + 1; c++) {
      for (const side of ['north', 'west'] as const) if (land.get(c, r, side, level) === 'door') {
        const m = { x: (c + (side === 'north' ? 0.5 : 0)) * TILE, y: (r + (side === 'north' ? 0 : 0.5)) * TILE }, open = land.isOpen(c, r, side, level)
        offer(Math.hypot(m.x - x, m.y - y) + 8, 48, open ? 'Close the door' : 'Open the door', () => { land.setOpen(c, r, side, !open, level); this.sound('door'); this.look() })
      }
      const thing = land.get(c, r, 'object', level), m = land.middle(c, r), name = `${this.forest ? 'f' : ''}${c},${r},${level}`
      if ((thing === 'chest' || thing === 'cupboard') && !this.searched.includes(name)) offer(Math.hypot(m.x - x, m.y - y), 52, `Search the ${thing}`, () => this.search(c, r, level, thing, name))
    }
    if (level === 0) {
      const mark = this.tracks.near(x, y, 34)
      // Anything else that can be done here is more important.
      if (mark) offer(30 + Math.hypot(mark.x - x, mark.y - y), 66, 'Read the tracks', () => this.kneel(mark, 0.6, () => { this.sound('read'); this.tracks.read(mark) }))
      const [gx, gy] = this.forest ? [56, 102.5] : [GATE.column + 0.5, GATE.row]
      offer(Math.hypot(gx * TILE - x, gy * TILE - y), 70, this.forest ? 'Go home to the valley' : 'Go into the deep forest', () => this.travel())
    }
    if (this.forest) { /* The rest is at home. */ } else {
    if (level === 0 && this.meat.peek()) offer(Math.hypot((SMOKEHOUSE.column + 1) * TILE - x, (SMOKEHOUSE.row + 1) * TILE - y) - 34, 50, 'Hang up the meat', () => this.hang())
    if (level === 1) offer(Math.hypot((BED.column + 0.5) * TILE - x, (BED.row + 1) * TILE - y), 56, 'Sleep until morning', () => { if (this.hour > 15) this.play(this.sleep()); else this.say('It is too early to sleep.') })
    }
    const now = this.use.peek() as { label: string } | null, next = found as { label: string; run: () => void } | null
    if (now?.label !== next?.label) this.use.value = next
    else if (next) this.use.peek()!.run = next.run
  }
  private take(e: Entity) {
    const { meat, kind } = e.get(Lying), room = this.room - this.meat.peek()
    if (room <= 0) { this.say('Your bag is full. Bring it to the smokehouse.'); return }
    const some = Math.min(room, meat)
    this.meat.value += some
    this.sound('pick')
    this.shake(0.3, 0.1)
    if (some < meat) { e.get(Lying).meat -= some; this.say('That is all your bag can hold. Come back for the rest.') } else { e.destroy(); this.say(`${some} from ${kind === 'bear' ? 'the bear' : `a ${kind}`}. Bring it to the smokehouse.`) }
    this.look()
  }
  private hang() {
    this.hung.value = Math.min(FULL, this.hung.peek() + this.meat.peek())
    this.meat.value = 0
    this.sound('hang')
    if (this.hung.peek() >= FULL) this.end('won')
    else { this.say(`${FULL - this.hung.peek()} more, and it is full.`); this.save() }
    this.look()
  }
  private search(c: number, r: number, level: number, thing: string, name: string) {
    this.searched.push(name)
    const { land } = this, hut = huts.find((h) => c >= h.column && c < h.column + 4 && r >= h.row && r < h.row + 4)
    const way = (['south', 'west', 'north', 'east'] as const)[0]
    land.put(c, r, `${thing}Open`, { way, level })
    this.sound('door', { rate: 1.4 })
    const some = Math.min(QUIVER - this.arrows.peek(), hut ? 4 : 3), shot = Math.min(POCKET - this.cartridges.peek(), 4)
    const find = this.forest && !this.finds.peek().includes('shotgun') ? 'shotgun' : null
    if (find) {
      this.finds.value = [...this.finds.peek(), find]
      this.shells.value = 6
      this.weapon.value = find
      this.sound('find')
      this.say(FOUND[find], 6)
    } else if (this.forest) {
      this.cartridges.value += shot
      this.shells.value = Math.min(POCKET, this.shells.peek() + 6)
      this.sound('pick')
      this.say('Cartridges and shells.')
    } else if (hut && thing === 'chest') {
      this.finds.value = [...this.finds.peek(), hut.holds as Find]
      this.sound('find')
      this.say(FOUND[hut.holds as Find], 6)
    } else if (some > 0 || shot > 0) { this.arrows.value += some; this.cartridges.value += shot; this.sound('pick'); this.say(`${some} arrow${some === 1 ? '' : 's'} and ${shot} cartridge${shot === 1 ? '' : 's'}.`) } else { this.searched.pop(); land.put(c, r, thing, { way, level }); this.say('Arrows and cartridges, but you have enough.') }
    this.look()
  }

  // -------------------------------------------------------- the deep forest

  /** Into another part of the forest, or home. The game that is saved says where to go on. */
  travel() {
    if (this.over || this.ended.peek()) return
    const away = !this.forest
    if (away) { this.trips++; this.valley = this.land.save() }
    const { x, y } = away ? { x: 56.5 * TILE, y: 100.5 * TILE } : { x: (GATE.column + 0.5) * TILE, y: (GATE.row + 2.4) * TILE }
    this.record({ x, y, level: 0, forest: away ? { seed: this.seeds(), land: { pieces: {} } } : null, land: this.valley! })
    // Nothing more happens here.
    this.asleep.value = true
    this.use.value = null
    void this.game?.go(Hunt, fade({ color: PAINT.night, seconds: 0.9 }))
  }
  private seeds(): number { return 1 + Math.floor(this.chance() * 9000) + this.trips * 9001 }
  /** Too many knocks. Somebody finds them, and brings them home. */
  private *faint(): Script {
    this.asleep.value = true
    this.use.value = null
    yield* this.shade(1, 1.2)
    this.meat.value = 0
    this.hearts.value = HEARTS
    this.morning(0.08)
    if (this.ended.peek()) return
    const words = 'You wake up at home. A neighbour found you, but not your bag.'
    if (this.forest) {
      this.record({ ...DOORSTEP, level: 0, forest: null, land: this.valley! })
      void this.game?.go(Hunt, fade({ color: PAINT.night, seconds: 0.3 }))
      return
    }
    Object.assign(this.hero.at, { ...DOORSTEP, level: 0 })
    yield 0.4
    this.say(words, 6)
    this.asleep.value = false
    yield* this.shade(0, 0.9)
  }

  // ----------------------------------------------------------- the days

  private *sleep(): Script {
    this.asleep.value = true
    this.use.value = null
    this.sound('sleep')
    yield* this.shade(1, 0.9)
    this.morning(0)
    yield 0.4
    if (this.ended.peek()) return
    this.asleep.value = false
    yield* this.shade(0, 0.9)
  }
  /** Midnight, and not in bed. */
  private tired() {
    this.time = 1
    this.play(this.nap())
  }
  private *nap(): Script {
    this.asleep.value = true
    this.use.value = null
    yield* this.shade(1, 1.4)
    this.morning(0.16)
    yield 0.4
    if (this.ended.peek()) return
    this.say('You fell asleep under a tree. It is late already.', 6)
    this.asleep.value = false
    yield* this.shade(0, 1)
  }
  private dim: Entity | null = null
  /** Darkness over everything. */
  private *shade(to: number, seconds: number): Script {
    this.dim ??= this.overlay.spawn(Transform, rect(9000, 9000, '#0a0d14', { z: 90 }))
    const shape = this.dim.get(Shape), from = 1 - to
    for (let t = 0; t < 1; t += (yield) / seconds) shape.fill = alpha('#0a0d14', from + (to - from) * t)
    shape.fill = alpha('#0a0d14', to)
  }
  /** Another day, or the snow. */
  private morning(late: number) {
    if (this.day.peek() >= DAYS) { this.end('lost'); return }
    this.day.value++
    this.time = late
    this.hero.lantern = false
    // Made at the stove, so that nobody is ever left with nothing.
    this.arrows.value = Math.max(this.arrows.peek(), Math.min(8, this.arrows.peek() + 5))
    this.cartridges.value = Math.max(this.cartridges.peek(), Math.min(6, this.cartridges.peek() + 2))
    for (const b of this.beasts) { b.fear = 0; if (b.wary) b.mood = 'graze' }
    this.sky()
    this.say(this.day.peek() === DAYS ? 'The last day. The sky is grey.' : `Day ${this.day.peek()} of ${DAYS}.`, 5)
    const asleep = this.asleep.peek()
    this.asleep.value = false
    this.save()
    this.asleep.value = asleep
  }
  private end(how: 'won' | 'lost') {
    this.ended.value = how
    this.use.value = null
    if (how === 'won') { const { day } = best.peek(); best.value = { day: day ? Math.min(day, this.day.peek()) : this.day.peek() } }
    store.value = { now: null }
    this.audio.music(null, { fade: 1 })
    this.sound(how === 'won' ? 'won' : 'sleep')
  }
  save() {
    // On the way to somewhere else, that is saved already.
    if (this.ended.peek() || this.asleep.peek()) return
    const { x, y } = this.hero.at, { forest } = this
    this.record({ x: Math.round(x), y: Math.round(y), level: this.hero.level, land: forest ? this.valley! : this.land.save(), forest: forest && { seed: forest.seed, land: this.land.save() } })
  }
  private record(where: Pick<Game, 'x' | 'y' | 'level' | 'land' | 'forest'>) {
    store.value = { now: {
      ...where, trips: this.trips, day: this.day.peek(), time: this.time, arrows: this.arrows.peek() + this.flights.length, cartridges: this.cartridges.peek(), shells: this.shells.peek(), weapon: this.weapon.peek(), meat: this.meat.peek(), hung: this.hung.peek(),
      finds: [...this.finds.peek()], searched: this.forest && !where.forest ? this.searched.filter((s) => !s.startsWith('f')) : [...this.searched],
    } }
  }

  /** One thing after another, on the first morning. */
  private teach() {
    if (this.hints > 5 || this.message.peek() || this.over) return
    const { hero } = this, touch = this.small, seen = this.beasts.some((b) => this.land.sees(b.at) > 0.5 && Math.hypot(b.at.x - hero.at.x, b.at.y - hero.at.y) < 480)
    const after = this.time * DAY
    if (this.hints === 0 && after > 7) { this.hints = 1; this.say(touch ? 'Slide a finger on the left to walk.' : 'W A S D to walk, Shift to run, C to sneak.', 6) } else if (this.hints === 1 && after > 14) { this.hints = 2; this.say('Look for tracks on the ground, and read them. The arrow above shows where the wind carries your smell.', 8) } else if (this.hints === 2 && seen) { this.hints = 3; this.say(touch ? 'Hold Bow, and let go to shoot. Swap takes the rifle, but everybody hears it.' : 'Hold the mouse button to aim, and let go to shoot. Q takes the rifle, but everybody hears it.', 7) } else if (this.hints === 3 && this.hung.peek()) { this.hints = 4; this.say('Huts hold useful things. In the north, a path leads into the deep forest.', 6) } else if (this.hints === 4 && this.dark > 0.3) { this.hints = 9; this.say(`Your bed is upstairs. ${touch ? 'There is a lantern, too.' : 'F lights the lantern.'}`, 7) }
  }

  sound(name: keyof typeof sounds, options?: PlayOptions) { sound(this.audio, name, options) }
  private shake(strength: number, seconds: number) { if (settings.peek().rumble) this.input.rumble(strength, seconds) }

  // --------------------------------------------------------- the player

  get small() { return Math.min(this.camera.width, this.camera.height) < 500 }
  override paint(...args: Parameters<Scene['paint']>) {
    const { camera } = this
    camera.zoom = Math.max(1, Math.round(Math.min(camera.width / 600, camera.height / 380) * 2) / 2)
    const still = this.paused.peek() || this.ended.peek() !== null, { steady } = this.hero
    // Behind a menu all is out of focus, and along a rifle everything but the middle.
    this.lens.blur = still ? 5 : steady * 3.5
    this.lens.focus = still ? 0 : 0.4
    return super.paint(...args)
  }
  pointerDown(p: { id: number; screenX: number; screenY: number; button: number }) {
    if (this.small) { this.stick.down(p); return }
    this.pointer = { x: p.screenX, y: p.screenY }
    if (p.button === 0) this.input.press('draw')
  }
  pointerMove(p: { id: number; screenX: number; screenY: number }) {
    if (this.small) this.stick.move(p)
    else this.pointer = { x: p.screenX, y: p.screenY }
  }
  pointerUp(p: { id: number }) { if (this.small) this.stick.up(p); else this.input.release('draw') }
  keyDown(code: string) { if (this.input.is(code, 'pause')) this.pause(!this.paused.peek()) }
  away() { this.pause(true) }
  pause(on: boolean) { if (!this.ended.peek()) { this.paused.value = on; if (on) this.save() } }
  again() { store.value = { now: null }; void this.game?.go(Hunt, fade({ color: PAINT.night })) }
  ui() { return Screen(this) }
}
