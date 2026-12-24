// One floor of the museum: the rules, and everything in it.

import { alpha, animate, Backdrop, circle, color, computed, layers, line, Line, Particles, ray, rect, Scene, Shape, signal, Sprite, TileMap, Tiles, trails, Transform, iris, wipe, type Entity, type PlayOptions, type Script } from 'glyde'
import { floors, type Floor } from './floors'
import { Guard } from './guard'
import { art, cityFar, cityNear, Fan, FRAME, glow, moon, PAINT, pieces, tiles } from './look'
import { Raccoon } from './raccoon'
import { allSounds, playMusic, sound, type sounds } from './sounds'
import { actions, progress, run, settings } from './store'
import { Screen, Stick } from './ui'

export const TILE = 16
const middle = (column: number, row: number) => ({ x: (column + 0.5) * TILE, y: (row + 0.5) * TILE })
/** What stands around, and if it is too high to look over. */
const THINGS: Record<string, { frame: number; tall?: boolean }> = {
  C: { frame: FRAME.column, tall: true }, V: { frame: FRAME.vase }, B: { frame: FRAME.bust }, b: { frame: FRAME.bench }, p: { frame: FRAME.plant },
  1: { frame: FRAME.plinth }, 2: { frame: FRAME.plinth }, 3: { frame: FRAME.plinth },
}
const WALL = '#WPQLX'

interface Laser { from: { x: number; y: number }; to: { x: number; y: number }; on: number; off: number; shift: number; beams: Entity[]; lit: boolean }

export class Museum extends Scene {
  background = PAINT.night
  assets = [...art, ...allSounds]
  actions = actions
  readonly layers = layers('hero', 'tall', 'low')
  readonly floor: Floor = floors[run.floor.peek()]
  private dust = new Particles({ life: [0.2, 0.45], speed: [10, 50], size: [2, 4], sizeTo: 0, drag: 3, colors: ['#b9bdd0a0', '#b9bdd000'], z: 5 })
  private glints = new Particles({ life: [0.3, 0.7], speed: [30, 120], size: [2, 4], sizeTo: 0, drag: 4, colors: ['#ffffff', '#ffd45c', '#ffd45c00'], round: 0, spin: [-1, 1], glow: true, z: 9 })
  systems = [animate, trails, this.dust, this.glints]

  /** Walls and columns, which stop the eye as well. */
  readonly walls: TileMap
  /** Everything that stands in the way, for finding paths. */
  readonly plan: TileMap
  readonly hero: Raccoon
  readonly guards: Guard[]
  private treasure: { entity: Entity; light: Entity; picture: number; taken: boolean }[] = []
  private lasers: Laser[]
  private door = { x: 0, y: 0, column: 0, row: 0 }
  private stick = new Stick(this)

  taken = signal<readonly number[]>([])
  ready = computed(() => this.taken.value.length === this.floor.pieces.length)
  won = signal(false)
  moved = signal(false)
  time = 0
  /** How often a guard was sure to have seen them. */
  sightings = 0
  record = false
  private grabbed = false

  constructor() {
    super()
    const { world, layers } = this
    const { map, ground, guards, pieces: pictures, lasers = [] } = this.floor
    const rows = map.length, columns = map[0].length
    const at = (c: number, r: number) => map[r]?.[c] ?? '#'
    const isWall = (c: number, r: number) => WALL.includes(at(c, r))
    const make = () => new TileMap({ columns, rows, tileWidth: TILE, sheet: tiles })
    const grounds = make(), low = make()
    this.walls = make()
    this.plan = make()
    this.plan.setKind(0, 'solid')
    const start = middle(0, 0)
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
      const sign = at(c, r), here = middle(c, r)
      if (isWall(c, r)) {
        const open = (isWall(c, r - 1) ? 0 : 1) + (isWall(c - 1, r) ? 0 : 2) + (isWall(c + 1, r) ? 0 : 4) + (isWall(c, r + 1) ? 0 : 8)
        this.walls.set(c, r, sign === 'W' ? FRAME.window : sign === 'X' ? FRAME.door : open)
        this.plan.set(c, r, 0)
        if (sign === 'W') world.spawn(Transform.with({ x: here.x + 9, y: here.y + 34 }), Shape.with({ width: 34, height: 52, fill: color('#7fb4ff40'), shader: moon, glow: true, z: 3 }))
        if (sign === 'P' || sign === 'Q') world.spawn(Transform.with(here), Sprite.with({ sheet: tiles, frame: sign === 'P' ? FRAME.painting : FRAME.painting2, z: 2 }))
        if (sign === 'L') this.lamp(here.x, here.y)
        if (sign === 'X') this.door = { x: here.x, y: here.y + TILE, column: c, row: r }
        continue
      }
      grounds.set(c, r, FRAME.ground + ground * 4 + ((c + r) % 2) + (isWall(c, r - 1) ? 2 : 0))
      const thing = THINGS[sign]
      if (thing) { (thing.tall ? this.walls : low).set(c, r, thing.frame); this.plan.set(c, r, 0) }
      if (sign === '@') Object.assign(start, here)
    }
    for (const solid of [...Array(16).keys(), FRAME.window, FRAME.door, FRAME.open, FRAME.column]) this.walls.setKind(solid, 'solid')
    for (const { frame, tall } of Object.values(THINGS)) if (!tall) low.setKind(frame, 'solid')
    world.spawn(Transform, Tiles.with({ map: grounds, z: 0 }))
    world.spawn(Transform, Tiles.with({ map: this.walls, layer: layers.tall, z: 1 }))
    world.spawn(Transform, Tiles.with({ map: low, layer: layers.low, z: 1 }))

    // The city, which only the windows show.
    const { width, height } = this.walls
    const sky = { x: width / 2, y: 8 }
    world.spawn(Transform.with(sky), rect(width, 32, '#1d2a66', { z: -30 }))
    world.spawn(Transform.with({ x: 0, y: 0 }), Backdrop.with({ sheet: cityFar, follow: 0.75, followY: 1, repeat: 'x', z: -20 }))
    world.spawn(Transform.with({ x: 0, y: 6 }), Backdrop.with({ sheet: cityNear, follow: 0.88, followY: 1, repeat: 'x', z: -19 }))
    for (const [x, y, w, h] of [[-1000, height / 2, 2000, 4000], [width + 1000, height / 2, 2000, 4000], [width / 2, -500, width, 1000], [width / 2, height / 2 + 16, width, height - 1]]) {
      world.spawn(Transform.with({ x, y }), rect(w, h, PAINT.night, { z: -10 }))
    }

    map.forEach((line, r) => [...line].forEach((sign, c) => {
      const number = Number(sign)
      if (!(number >= 1)) return
      const { x, y } = middle(c, r), picture = pictures[number - 1]
      this.treasure.push({
        picture, taken: false,
        entity: world.spawn(Transform.with({ x, y: y - 6 }), Sprite.with({ sheet: pieces, frame: picture, z: 7 })),
        light: world.spawn(Transform.with({ x, y: y - 4 }), glow(26, '#ffd45c90')),
      })
    }))
    this.lasers = lasers.map(({ from, to, on, off, shift = 0 }) => {
      const a = { x: from[0] * TILE, y: from[1] * TILE }, b = { x: to[0] * TILE, y: to[1] * TILE }
      const beam = (width: number, light: `#${string}`) => world.spawn(Transform, line([a.x, a.y, b.x, b.y], light, { width, glow: true, z: 7 }))
      for (const p of [a, b]) world.spawn(Transform.with(p), circle(2.5, '#827d9b', { border: PAINT.ink, borderWidth: 1, z: 7 }))
      return { from: a, to: b, on, off, shift, lit: true, beams: [beam(7, '#ff3b4e50'), beam(1.5, '#ff8a94')] }
    })
    this.hero = new Raccoon(this, start.x, start.y)
    this.guards = guards.map((route) => new Guard(this, route.map(([c, r]) => middle(c, r))))
  }

  private lamp(x: number, y: number) {
    const { world } = this
    world.spawn(Transform.with({ x, y }), Sprite.with({ sheet: tiles, frame: FRAME.lamp, z: 2 }))
    world.spawn(Transform.with({ x, y }), glow(22, '#ffb85c60'))
    // It hangs on a wall, so it shines away from that.
    new Fan(world, 30, 74, Math.PI, 3).aim(x, y + 9, Math.PI / 2, color('#ffb85c30'), (a) => this.free(x, y + 9, a, 74))
  }

  enter() {
    this.camera.follow(this.hero.entity, { smooth: 0.1, ahead: 0.25 })
    playMusic(this.audio, 'calm', 1.5)
  }

  /** How far light gets. A little into the wall, so that this is lit too. */
  free(x: number, y: number, angle: number, reach: number): number {
    const c = Math.cos(angle), s = Math.sin(angle)
    const hit = ray(this.world, { x, y }, { x: x + c * reach, y: y + s * reach }, { hits: this.layers.tall })
    return hit ? Math.min(reach, hit.distance + 5) : reach
  }

  /** Nothing can happen to them any more. */
  get over(): boolean { return this.grabbed || this.won.peek() }

  step(dt: number) {
    const { hero } = this
    if (!this.over) {
      this.time += dt
      if (Math.hypot(this.input.axis('left', 'right'), this.input.axis('up', 'down')) > 0.3) this.moved.value = true
    }
    if (!this.won.peek()) hero.step(dt)
    for (const g of this.guards) g.step(dt)
    this.shine()
    for (const t of this.treasure) {
      if (t.taken) continue
      const at = t.entity.get(Transform)
      at.y += Math.sin(this.time * 3 + at.x) * 0.012
      if (!this.over && Math.hypot(at.x - hero.at.x, at.y + 6 - hero.at.y) < 19) this.take(t)
    }
    if (this.ready.peek() && !this.over && Math.hypot(this.door.x - hero.at.x, this.door.y - hero.at.y) < 13) this.leave()
  }

  private shine() {
    const { hero } = this
    for (const l of this.lasers) {
      const lit = !l.off || (this.steps / this.stepRate + l.shift) % (l.on + l.off) < l.on
      if (lit !== l.lit) { l.lit = lit; for (const b of l.beams) b.get(Line).width = lit ? (b === l.beams[0] ? 7 : 1.5) : 0 }
      if (!lit || this.over || !ray(this.world, l.from, l.to, { hits: this.layers.hero })) continue
      if (this.guards.every((g) => g.mood === 'chase')) continue
      this.sound('zap')
      this.camera.shake(2, 0.2)
      for (const g of this.guards) g.alarm(hero.at)
    }
  }

  private take(t: Museum['treasure'][number]) {
    t.taken = true
    const { x, y } = t.entity.get(Transform)
    this.glints.burst(x, y, 22)
    this.sound('take', { rate: 1 + this.taken.peek().length * 0.12 })
    this.rumble(0.25, 0.1)
    t.entity.destroy()
    t.light.destroy()
    this.taken.value = [...this.taken.peek(), t.picture]
    if (!this.ready.peek()) return
    this.walls.set(this.door.column, this.door.row, FRAME.open)
    this.world.spawn(Transform.with({ x: this.door.x, y: this.door.y }), glow(48, '#9fd8ffb0'))
    this.sound('door')
  }
  private leave() {
    this.won.value = true
    const n = run.floor.peek(), { open, best } = progress.peek()
    this.record = !best[n] || this.time < best[n]
    progress.value = { open: Math.max(open, Math.min(floors.length, n + 2)), best: best.map((b, i) => (i === n && this.record ? this.time : b)) }
    this.hero.entity.get(Sprite).sheet = null
    this.dust.burst(this.door.x, this.door.y - 6, 14)
    this.audio.music(null, { fade: 0.4 })
    this.sound('won')
  }

  /** A dash can be heard. */
  noise(x: number, y: number) {
    this.sound('dash', { volume: 0.7 })
    this.dust.burst(x, y + 3, 10)
    this.play(this.ring(x, y))
    for (const g of this.guards) g.hear({ x, y })
  }
  private *ring(x: number, y: number): Script {
    const ring = this.world.spawn(Transform.with({ x, y }), circle(4, '#0000', { border: '#7fb4ff80', borderWidth: 1.5, z: 4 }))
    const shape = ring.get(Shape)
    for (let t = 0; t < 1; t += (yield) / 0.35) {
      shape.width = shape.height = 184 * (1 - (1 - t) ** 2)
      shape.radius = shape.width / 2
      shape.border = alpha(PAINT.cold, 0.5 * (1 - t))
    }
    ring.destroy()
  }

  /** A guard is sure. */
  seen(guard: Guard) {
    if (!this.guards.some((g) => g !== guard && g.mood === 'chase')) { this.sightings++; this.sound('seen') }
    this.rumble(0.5, 0.18)
  }
  private hunted = false
  /** The music follows what the guards do. */
  moods() {
    const hunted = !this.over && this.guards.some((g) => g.mood === 'chase')
    if (hunted === this.hunted) return
    this.hunted = hunted
    playMusic(this.audio, hunted ? 'chase' : 'calm', hunted ? 0.2 : 2)
  }
  caught() {
    if (this.over) return
    this.grabbed = true
    this.hero.caught = true
    run.caught++
    this.audio.music(null, { fade: 0.2 })
    this.sound('caught')
    this.camera.shake(4, 0.3)
    this.rumble(1, 0.4)
    this.play(this.again())
  }
  private *again(): Script {
    yield 0.6
    void this.game?.go(Museum, iris({ at: this.hero.entity, seconds: 0.9, color: PAINT.ink }))
  }

  sound(name: keyof typeof sounds, options?: PlayOptions) { sound(this.audio, name, options) }
  private rumble(strength: number, seconds: number) { if (settings.peek().rumble) this.input.rumble(strength, seconds) }

  /** A screen for a phone, where fingers do the walking. */
  get small() { return Math.min(this.camera.width, this.camera.height) < 500 }

  override paint(...args: Parameters<Scene['paint']>) {
    const { camera, walls } = this
    // Whole numbers, so that all pixels have the same size.
    camera.zoom = Math.max(2, Math.floor(Math.min(camera.width / 300, camera.height / 190)))
    const tall = this.small && camera.height > camera.width
    camera.limits = { left: 0, top: -64 / camera.zoom, right: walls.width, bottom: walls.height + (tall ? 170 / camera.zoom : 0) }
    return super.paint(...args)
  }

  pointerDown(p: { id: number; screenX: number; screenY: number }) { this.stick.down(p) }
  pointerMove(p: { id: number; screenX: number; screenY: number }) { this.stick.move(p) }
  pointerUp(p: { id: number }) { this.stick.up(p) }
  keyDown(code: string) { if (this.input.is(code, 'pause')) this.pause(!this.paused.peek()) }
  away() { this.pause(true) }
  pause(on: boolean) { if (!this.over) this.paused.value = on }
  restart() { void this.game?.go(Museum, wipe(0, { seconds: 0.5, color: PAINT.ink })) }
  next() {
    run.floor.value++
    run.caught = 0
    this.restart()
  }
  ui() { return Screen(this) }
}
