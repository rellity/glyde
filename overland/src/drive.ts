import { Body, Component, computed, effect, Ground, hash, Hinge, Label, line, Particles, Physics, polygon, rect, Rope, Scene, signal, Transform, type Entity, type Script, type Voice } from 'glyde'
import { Cargo, GOODS, shatter } from './cargo'
import { Far, INK, PAPER, tree, type Hex } from './look'
import { ROADS, Way, type Road, type Thing } from './roads'
import { allSounds, playMusic, sound, sounds } from './sounds'
import { actions, chosen, money, results, settings, truck, type Truck } from './store'
import { Floor, Lorry, Tire, Trailer, seenFrom } from './truck'
import { Screen } from './ui'

const BRICKS: Hex[] = ['#c98a5e', '#bb7c52', '#d49a6d']

/** A block of a wall. Once it was knocked over, it crumbles after `left` seconds, or the truck would push a growing heap. */
const Brick = new Component({ left: Infinity })

export interface Result { cargo: number; stars: number; pay: number; time: number; record: boolean }

export class Drive extends Scene {
  readonly road: Road
  readonly way: Way
  assets = [...allSounds]
  actions = actions
  background: Hex = '#000000'
  dust: Particles
  private bits = new Particles({ life: [0.4, 0.9], speed: [40, 180], size: [2, 5], sizeTo: 1, gravity: { x: 0, y: 700 }, colors: ['#fff4e2', '#ffd98a'], round: 0, spin: [-2, 2], z: 9 })
  private rubble = new Particles({ life: [0.4, 0.8], speed: [30, 160], size: [3, 8], sizeTo: 2, gravity: { x: 0, y: 700 }, colors: ['#c98a5e', '#bb7c52'], round: 0, spin: [-6, 6], z: 9 })
  private physics = new Physics({ gravity: { x: 0, y: 900 }, substeps: 6 })
    .touch(Tire, Floor, (tire) => { tire.get(Tire).on++ })
    .part(Tire, Floor, (tire) => { tire.get(Tire).on-- })
  lorry: Lorry
  trailer: Trailer | null = null
  cargo: Entity[] = []
  private far: Far
  private bridges: { from: number; to: number; pins: Entity[]; weak: boolean; time: number }[] = []

  aboard = signal(0)
  time = 0
  state = signal<'ready' | 'driving' | 'arriving' | 'done' | 'failed'>('ready')
  why = signal('')
  result = signal<Result | null>(null)
  /** How much of the way is behind them, from 0 to 1. */
  progress = signal(0)
  touch = signal(0)
  hint = computed(() => this.state.value === 'ready')
  private still = 0
  private tipped = 0
  private done = () => {}
  private motor: Voice | null = null

  constructor(readonly number = chosen.peek(), has: Truck = truck.peek()) {
    super()
    this.road = ROADS[number]
    this.way = this.road.build(new Way())
    const { mood } = this.road, { world } = this
    this.background = mood.sky[1]
    this.dust = new Particles({ life: [0.3, 0.7], speed: [10, 60], angle: -Math.PI * 0.7, spread: 1.2, size: [4, 8], sizeTo: [10, 18], drag: 2, colors: [`${mood.top}90`, `${mood.top}00`], z: 3 })
    this.systems = [this.physics, this.dust, this.bits, this.rubble]
    this.far = new Far(this, mood)
    this.build()
    this.lorry = new Lorry(world, 0, -RIDE, has)
    if (this.road.trailer) {
      this.trailer = new Trailer(world, -152, -26)
      this.trailer.body.add(Rope.with({ to: this.lorry.body, x: 50, y: 0, toX: -60, toY: 3, length: 40 }))
      this.string = world.spawn(Transform, line([0, 0, 1, 1], '#e8d9b8', { width: 2.5, z: 4 }))
    }
    this.load()
  }
  private string: Entity | null = null

  private build() {
    const { world, way, road: { mood } } = this
    for (const { points, friction } of way.lines) {
      const icy = friction < 0.4
      world.spawn(Transform, Ground.with({ points, friction }), Floor)
      // Without the walls at both ends of a piece, which are drawn by its neighbour or by nothing.
      const top: number[] = []
      for (let i = 0; i < points.length; i += 2) if (!(points[i] === points[i - 2] || points[i] === points[i + 2]) || Math.abs(points[i + 1] - (points[i + 1 + 2] ?? points[i + 1])) < 300 && Math.abs(points[i + 1] - (points[i - 1] ?? points[i + 1])) < 300 || this.surface(points, i)) top.push(points[i], points[i + 1])
      // A little lower than what covers it, or its edge would shine through.
      world.spawn(Transform.with({ y: 4 }), polygon(top, mood.ground[0], { to: mood.ground[1], deep: 420, z: 0 }))
      world.spawn(Transform.with({ y: 415 }), polygon(top, mood.ground[1], { deep: 1600, z: 0 }))
      world.spawn(Transform, polygon(top, icy ? '#bfe2f5' : mood.top, { deep: icy ? 9 : 13, z: 2 }))
      if (icy) world.spawn(Transform, polygon(top, '#ffffff', { deep: 3, z: 2.1 }))
      this.grow(top)
    }
    for (const thing of way.things) this.put(thing)
    this.depot(way.goal.x, way.goal.y)
    this.depot(-330, 0, true)
  }
  /** Is this point where the road is, and not the bottom of a gap or the top of an end? */
  private surface(points: number[], i: number): boolean {
    const near = [points[i + 3], points[i - 1]].filter((v, k) => v !== undefined && points[k ? i - 2 : i + 2] === points[i])
    return near.every((v) => (v > points[i + 1] ? v - points[i + 1] > 400 && v - points[i + 1] < 450 : points[i + 1] - v > 450))
  }

  private grow(top: number[]) {
    const { mood } = this.road
    for (let i = 0; i + 3 < top.length; i += 2) {
      const [x1, y1, x2, y2] = top.slice(i, i + 4)
      for (let x = Math.ceil(x1 / 34) * 34; x < x2; x += 34) {
        const y = y1 + (y2 - y1) * (x - x1) / (x2 - x1), seed = Math.round(x / 34)
        if (this.way.bare.some(([a, b]) => x > a && x < b)) continue
        if (hash(seed, 7) < 0.2) tree(this, x, y, seed + 50_000, mood)
        else if (hash(seed, 8) < 0.12) {
          const r = 9 + hash(seed, 9) * 16, stone = [-r, 4, -r * 0.8, -r * 0.5, -r * 0.1, -r * 0.8, r * 0.7, -r * 0.4, r, 4]
          this.world.spawn(Transform.with({ x, y: y + 2 }), polygon(stone, mood.stone, { z: -4 }))
        }
        // Stones in the ground, so that one sees how fast it goes.
        if (hash(seed, 11) < 0.55) {
          const r = 4 + hash(seed, 12) * 11, down = 30 + hash(seed, 13) * 190
          this.world.spawn(Transform.with({ x, y: y + down, rotation: hash(seed, 14) * 6 }), polygon([-r, -r * 0.3, 0, -r * 0.7, r, -r * 0.2, r * 0.6, r * 0.6, -r * 0.7, r * 0.5], `${mood.stone}58`, { z: 1 }))
        }
      }
    }
  }

  private depot(x: number, y: number, home = false) {
    const { world } = this, wood = this.road.mood.stone
    const e = world.spawn(Transform.with({ x: x + (home ? 0 : 230), y }), rect(0, 0, wood))
    const add = (dx: number, dy: number, w: number, h: number, fill: Hex, z = -3) => e.spawn(Transform.with({ x: dx, y: dy }), rect(w, h, fill, { z }))
    add(0, -62, 210, 124, wood)
    for (let i = -3; i <= 3; i++) add(i * 30, -62, 2, 124, '#2b233830')
    e.spawn(Transform, polygon([-126, -122, 0, -178, 126, -122, 126, -112, -126, -112], INK, { z: -2.9 }))
    add(-32, -42, 92, 84, '#2b2338c0', -2.8)
    add(62, -66, 40, 34, '#ffd98a', -2.8); add(62, -66, 2, 34, INK, -2.7); add(62, -66, 40, 2, INK, -2.7)
    e.spawn(Transform.with({ y: -134 }), Label.with({ text: home ? 'OVERLAND' : 'DEPOT', size: 17, weight: 800, color: 0xffe0f3fd, z: -2.6 }))
    if (home) return
    for (const dx of [0, 300]) {
      world.spawn(Transform.with({ x: x - 20 + dx, y: y - 34 }), rect(3, 68, INK, { z: -1 }))
      for (let i = 0; i < 6; i++) world.spawn(Transform.with({ x: x - 13 + dx + (i % 3) * 10, y: y - 63 + Math.floor(i / 3) * 10 }), rect(10, 10, i % 2 ? PAPER : INK, { z: -1 }))
    }
  }

  private put(thing: Thing) {
    const { world } = this, { x, y } = thing
    const wood = { turns: true, friction: 0.8, bounce: 0 }
    if (thing.type === 'bridge') {
      const { planks, width } = thing, long = width / planks, pins: Entity[] = []
      let last: Entity | null = null
      for (let i = 0; i < planks; i++) {
        const plank: Entity = world.spawn(Transform.with({ x: x + (i + 0.5) * long, y: y + 5 }), Body.with({ width: long, height: 8, mass: 1.6, ...wood }), rect(long - 1, 8, i % 2 ? '#a8754a' : '#b98555', { radius: 2, z: 2.5 }), Hinge.with({ to: last, x: -long / 2 }), Floor)
        pins.push(plank)
        last = plank
      }
      pins.push(world.spawn(Hinge.with({ from: last, x: long / 2 })))
      this.bridges.push({ from: x, to: x + width, pins, weak: thing.weak, time: 0 })
      for (const px of [x - 8, x + width + 8]) world.spawn(Transform.with({ x: px, y: y - 16 }), rect(8, 46, '#7d5236', { radius: 2, z: -1 }))
    } else if (thing.type === 'water') {
      world.spawn(Transform.with({ x: x + thing.width / 2, y: y + 140 }), rect(thing.width, 280, '#2f7f9ed0', { z: -0.5 }))
      world.spawn(Transform.with({ x: x + thing.width / 2, y: y + 2 }), rect(thing.width, 4, '#bfeaf0', { z: -0.4 }))
    } else if (thing.type === 'seesaw') {
      const { long, high } = thing, lean = -Math.asin(high / (long / 2)), l = long / 2
      // Flat at its ends, or a slow wheel would stop there.
      const plank = [-l, 3, -l + 30, -3, l - 30, -3, l, 3]
      world.spawn(Transform.with({ x, y }), polygon([-26, 2, 0, -high, 26, 2], INK, { z: 2.2 }))
      // Heavier on the left, so that it waits for them.
      world.spawn(Transform.with({ x, y: y - high - 3, rotation: lean }), Body.with({ points: plank, mass: 3, centerX: -40, ...wood }), polygon(plank, '#b98555', { z: 2.5 }), Hinge.with({ torque: 9000 }), Floor)
    } else if (thing.type === 'wall') {
      for (let r = 0; r < thing.rows; r++) for (let c = 0; c < thing.columns; c++) {
        const e = world.spawn(Transform.with({ x: x + 40 + c * 25, y: y - 12 - r * 24 }), Body.with({ width: 24, height: 24, mass: 0.22, ...wood, friction: 0.5 }), rect(24, 24, BRICKS[(r + c * 2) % 3], { radius: 2, border: '#7d4a36', borderWidth: 1.5, z: 3 }), Floor, Brick)
        e.spawn(Transform, rect(10, 2, '#7d4a3680', { z: 3 }))
      }
    }
  }

  private load() {
    const { cargo, count } = this.road, { make } = GOODS[cargo]
    for (let i = 0; i < count; i++) {
      let x: number, y: number
      if (this.trailer) { x = -152; y = -52 }
      else {
        const wide = { crate: 24.5, melon: 22, barrel: 18.6, egg: 17, piano: 60 }[cargo], tall = { crate: 22, melon: 21, barrel: 27, egg: 20, piano: 40 }[cargo]
        // Melons lie in a heap, each row one less than the one below. The rest stands on top of each other.
        const heap = cargo === 'melon'
        let r = 0, inRow = Math.floor(76 / wide), at = i
        while (at >= inRow) { at -= inRow; r++; if (heap) inRow-- }
        // Against the cab.
        x = 18.5 - (at + 0.5 + (heap ? r / 2 : 0)) * wide
        y = -RIDE - 7 - tall / 2 - r * tall * (heap ? 0.87 : 1)
      }
      this.cargo.push(make(this.world, x, y, i))
    }
    this.aboard.value = count
  }

  enter() {
    this.camera.shiftY = -0.08
    this.camera.follow(this.lorry.body, { smooth: 0.12, ahead: 0.55 })
    this.done = effect(() => { settings.value.music; playMusic(this.audio, 'road') })
    if (settings.peek().sound > 0) this.motor = this.audio.play(sounds.motor, { loop: true, volume: 0 })
  }
  exit() { this.done() }

  step(dt: number) {
    const { lorry, input, state } = this
    const s = state.peek()
    const free = s === 'ready' || s === 'driving'
    lorry.pedal = free ? Math.max(-1, Math.min(1, input.axis('brake', 'gas') + this.touch.peek())) : s === 'arriving' || s === 'done' ? (lorry.speed > 12 ? -0.7 : 0) : 0
    if (s === 'ready' && lorry.pedal > 0) state.value = 'driving'
    if (s === 'driving') this.time += dt
    lorry.step(dt)
    this.far.step()
    this.looks()
    this.count(dt)
    this.crumble(dt)

    const { goal } = this.way
    this.progress.value = Math.max(0, Math.min(1, Math.round(lorry.x / goal.x * 200) / 200))
    if (s === 'driving' && lorry.x > goal.x + 40) state.value = 'arriving'
    if (s === 'arriving') {
      this.still = Math.abs(lorry.speed) < 8 ? this.still + dt : 0
      if (this.still > 0.5) this.arrive()
    }
    if (free) {
      const lean = Math.abs(Math.atan2(Math.sin(lorry.body.get(Transform).rotation), Math.cos(lorry.body.get(Transform).rotation)))
      this.tipped = lean > 1.35 && Math.abs(lorry.speed) < 60 ? this.tipped + dt : 0
      const water = this.way.things.find((w) => w.type === 'water' && lorry.x > w.x && lorry.x < w.x + w.width && lorry.y > w.y)
      if (water) { this.fail('The truck went for a swim.'); this.noise('splash'); this.bits.burst(lorry.x, water.y, 40, { angle: -Math.PI / 2, spread: 1.6, speed: [100, 420] }) }
      else if (this.tipped > 1.2) this.fail('The truck tipped over.')
      else if (this.aboard.peek() === 0) this.fail('Nothing is left to deliver.')
      if (input.pressed('again')) this.again()
    }
    for (const b of this.bridges) if (b.weak && lorry.x > b.from) {
      b.time += dt
      // Behind them, or under them if they take their time.
      if (Math.min(lorry.x, this.trailer?.body.get(Transform).x ?? Infinity) < b.to + 70 && b.time < (b.to - b.from + 170) / 100) continue
      b.weak = false
      this.play(this.fall(b.pins))
    }
  }

  private crumble(dt: number) {
    const { entities, count } = this.world.query([Brick])
    // From the end, because a query closes up when something leaves it.
    for (let i = count - 1; i >= 0; i--) {
      const e = this.world.entity(entities[i]), brick = e.get(Brick), { vx, vy } = e.get(Body)
      if (brick.left === Infinity) { if (this.time > 0.5 && Math.hypot(vx, vy) > 60) brick.left = 0.5 + this.world.random() * 0.8; continue }
      if ((brick.left -= dt) > 0) continue
      const { x, y } = e.get(Transform)
      this.rubble.burst(x, y, 7)
      if (Math.random() < 0.4) this.noise('knock', { volume: 0.4, rate: 0.7 })
      e.destroy()
    }
  }

  /** An old bridge comes down, from its middle. */
  private *fall(pins: Entity[]): Script {
    this.noise('creak')
    yield 0.3
    const middle = pins.length / 2
    for (const pin of [...pins].sort((a, b) => Math.abs(pins.indexOf(a) - middle) - Math.abs(pins.indexOf(b) - middle)).filter((_, i) => i % 2 === 0)) {
      pin.remove(Hinge)
      this.noise('snap', { volume: 0.4, rate: 0.8 + Math.random() * 0.5 })
      yield 0.07
    }
  }

  private count(dt: number) {
    const { lorry, trailer } = this
    let aboard = 0, loudest = 0
    for (const e of this.cargo) {
      const item = e.get(Cargo), at = e.get(Transform), body = e.get(Body)
      const on = trailer ? seenFrom(trailer.body, at.x, at.y) : lorry.inside(at.x, at.y)
      const held = trailer ? Math.abs(on.x) < 58 && on.y < 0 && on.y > -70 : on.x > -70 && on.x < 30 && on.y < 0 && on.y > -110
      // What jumps up for a moment is not lost yet.
      item.lost = !held && (item.lost || Math.abs(on.x) > 160 || on.y > 14)
      if (!item.lost && !item.broken) aboard++
      item.quiet -= dt
      if (body.shock > item.hard && !item.broken && this.time > 0.2) {
        shatter(e)
        this.bits.burst(at.x, at.y, 14)
        this.noise('crack')
      } else if (body.shock > 70 && item.quiet <= 0) { loudest = Math.max(loudest, body.shock); item.quiet = 0.16 }
    }
    if (loudest && this.steps > 60) this.noise(GOODS[this.road.cargo].sound, { volume: Math.min(1, loudest / 400), rate: 0.85 + Math.random() * 0.3 })
    if (aboard !== this.aboard.peek()) {
      if (aboard < this.aboard.peek()) this.feel(0.5, 0.15)
      this.aboard.value = aboard
    }
  }

  private looks() {
    const { lorry } = this
    let fastest = 0, hit = 0
    for (const w of lorry.wheels) {
      const { spin, vx, shock } = w.get(Body), at = w.get(Transform)
      fastest = Math.max(fastest, Math.abs(spin)); hit = Math.max(hit, shock)
      if (w.get(Tire).on > 0 && (Math.abs(spin * 15 - vx) > 60 ? this.steps % 4 === 0 : Math.abs(vx) > 120 && this.steps % 14 === 0)) this.dust.burst(at.x - Math.sign(spin) * 6, at.y + 13, 1)
    }
    if (hit > 220 && this.steps > 90) {
      this.camera.shake(Math.min(7, hit / 90), 0.25)
      this.noise('thud', { volume: Math.min(0.8, hit / 700) })
      this.feel(Math.min(1, hit / 600), 0.12)
    }
    if (this.motor && this.steps % 6 === 0) {
      this.motor.setRate(0.7 + fastest / 22 + Math.max(0, lorry.pedal) * 0.35)
      this.motor.setVolume(settings.peek().sound * (0.1 + Math.max(0, lorry.pedal) * 0.14) * (this.state.peek() === 'failed' ? 0 : 1), 0.1)
    }
    if (this.string && this.trailer) {
      const place = (e: Entity, x: number, y: number) => { const at = e.get(Transform), c = Math.cos(at.rotation), s = Math.sin(at.rotation); return { x: at.x + x * c - y * s, y: at.y + x * s + y * c } }
      const a = place(this.trailer.body, 50, 0), b = place(lorry.body, -60, 3), far = Math.hypot(b.x - a.x, b.y - a.y), slack = Math.sqrt(Math.max(0, 40 * 40 - far * far)) * 0.45
      Object.assign(this.string.get(Transform), a)
      const points: number[] = []
      for (let i = 0; i <= 8; i++) { const t = i / 8; points.push((b.x - a.x) * t, (b.y - a.y) * t + slack * 4 * t * (1 - t)) }
      this.string.add(line(points, '#e8d9b8', { width: 2.5, z: 4 }))
    }
  }

  protected noise(...args: Parameters<typeof sound> extends [unknown, ...infer Rest] ? Rest : never) { sound(this.audio, ...args) }
  protected feel(strength: number, seconds: number) { if (settings.peek().rumble) this.input.rumble(strength, seconds) }

  protected fail(why: string) {
    this.why.value = why
    this.state.value = 'failed'
    this.noise('lost')
  }
  private arrive() {
    const { count, cargo, par } = this.road, got = this.aboard.peek(), time = this.time
    const stars = got === 0 ? 0 : got < count / 2 ? 0 : got < count - 1 ? 1 : got < count || time > par ? 2 : 3
    const old = results.peek()[this.number]
    const record = stars > (old?.stars ?? 0) || (stars === old?.stars && (got > old.cargo || (got === old.cargo && time < old.time)))
    const pay = got * GOODS[cargo].worth + (time <= par ? 25 : 0)
    if (record) { const all = [...results.peek()]; while (all.length < this.number) all.push({ stars: 0, time: 0, cargo: 0 }); all[this.number] = { stars, time, cargo: got }; results.value = all }
    money.value += pay
    this.result.value = { cargo: got, stars, pay, time, record }
    this.state.value = 'done'
    this.play(this.party(stars))
  }
  private *party(stars: number): Script {
    this.noise(stars ? 'won' : 'lost')
    for (let i = 0; i < stars; i++) { yield 0.35; this.noise('star', { rate: 1 + i * 0.12 }); this.bits.burst(this.lorry.x, this.lorry.y - 60, 24, { angle: -Math.PI / 2, spread: 2, speed: [120, 380] }) }
    yield 0.3
    this.noise('pay')
  }

  /** A screen for a phone gets pedals to touch. */
  get small() { return Math.min(this.camera.width, this.camera.height) < 500 }

  override paint(...args: Parameters<Scene['paint']>) {
    const { camera } = this, tall = camera.height > camera.width
    camera.zoom = tall ? camera.width / 520 : Math.min(camera.width / 860, camera.height / 430)
    camera.limits = { left: -640, top: -4000, right: this.way.goal.x + 900, bottom: 4000 }
    return super.paint(...args)
  }

  keyDown(code: string) {
    if (this.input.is(code, 'pause')) this.pause(!this.paused.peek())
    else if (this.input.is(code, 'again') && (this.state.peek() === 'failed' || this.state.peek() === 'done')) this.again()
  }
  away() { this.pause(true) }
  pause(on: boolean) { const s = this.state.peek(); if (s === 'ready' || s === 'driving') this.paused.value = on }
  again() { chosen.value = this.number; void this.game?.go(Drive) }
  ui() { return Screen(this) }
}
/** How high the frame is when it stands on its wheels. */
const RIDE = 32
