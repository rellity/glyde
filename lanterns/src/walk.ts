import { animate, Animated, Body, button, clamp, column, heading, Held, layers, lens, lerp, Light, live, mix, Model, Mover, perspective, ray, row, Scene, signal, smoothstep, stack, style, text, Transform, when, type Entity, type Pointer } from 'glyde'
import deer from './deer.glb'
import robot from './robot.glb'
import walker from './walker.glb'
import * as models from './models'
import { sounds } from './sounds'
import { ground, height, POSTS, REACH, scattered } from './valley'

const { wall } = layers('wall')
const FLAKES = 380, STARS = 130, PRINTS = 90
const turnTo = (from: number, to: number) => { const d = (to - from) % (Math.PI * 2); return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d }

interface Deer { at: Entity; looks: number; speed: number; left: number; eats: boolean }
interface Post { x: number; y: number; flame: Entity; light: Entity; beam: Entity; lit: boolean; since: number }

export class Walk extends Scene {
  assets = [...Object.values(sounds), walker.tall(54), deer.tall(76), robot.tall(50)]
  systems = [animate]
  background = '#1a2542' as `#${string}`
  // The game is a flat map, as always. Only this line makes it a world with depth.
  view = perspective({ ground: height, away: 175, high: 40, looks: -Math.PI / 2 - 0.35, down: 0.24, sight: 1500, shadows: 420, sky: '#0a1230', sun: { from: 2.5, high: 0.75, color: '#9db8ff', strength: 0.5 } })
  lens = lens({ bloom: 0.55, vignette: 0.35 })
  actions = {
    left: ['KeyA', 'StickLeft', 'PadLeft'], right: ['KeyD', 'StickRight', 'PadRight'], up: ['KeyW', 'StickUp', 'PadUp'], down: ['KeyS', 'StickDown', 'PadDown'],
    lookLeft: ['ArrowLeft', 'Stick2Left'], lookRight: ['ArrowRight', 'Stick2Right'], lookUp: ['ArrowUp', 'Stick2Up'], lookDown: ['ArrowDown', 'Stick2Down'],
    run: ['ShiftLeft', 'PadL2'], jump: ['Space', 'PadA'], use: ['KeyE', 'PadX'], eyes: ['KeyV', 'PadY'],
  }
  lit = signal(0)
  near = signal(false)
  hint = signal('W A S D to walk. Drag to look around. V to see through their eyes.')
  first = signal(false)
  done = signal(false)

  private hero = this.world.spawn(Transform.with({ x: 0, y: 175, rotation: 1.2 }), Body.with({ width: 16, height: 16, mass: 0 }), Model.with({ mesh: walker.mesh }), Animated.with({ clip: walker.clips.Stand }))
  private lamp = this.hero.spawn(Transform.with({ up: -2 }), Held.with({ joint: 'Hand.R' }), Model.with({ mesh: models.handLamp, shadow: false }))
  private glow = this.lamp.spawn(Transform, Model.with({ mesh: models.handFlame, glow: 1, shadow: false }))
  private robot = this.world.spawn(Transform.with({ x: 78, y: 128, rotation: 1.6 }), Body.with({ radius: 13, mass: 0 }), Model.with({ mesh: robot.mesh }), Animated.with({ clip: robot.clips.Idle }))
  private shine = this.hero.spawn(Transform.with({ x: 12, y: 9, up: 20 }), Light.with({ radius: 150, color: 0xff6ab4ff, strength: 0.6 }))
  private mover = new Mover(this.hero)
  private posts: Post[] = []
  private herd: Deer[] = []
  private flakes: Entity[] = []
  private stars: Entity[] = []
  private prints: Entity[] = []
  private walked = 0
  private strode = 0
  private rise = 0
  /** Seconds that the hand is still up at a lantern. */
  private reach = 0
  private time = 0
  private distance = 175
  private touched = 9
  private dawn = 0
  private stick: { id: number; x: number; y: number } | null = null
  private finger: { id: number; x: number; y: number } | null = null
  private fire = this.world.spawn(Transform.with({ x: 78, y: -16, up: 34 }), Light.with({ radius: 175, color: 0xff4a9cff }))
  get at() { return this.hero.get(Transform) }
  get phone() { return this.camera.width < 700 }

  enter() {
    const { world } = this
    world.spawn(Transform, Model.with({ mesh: ground, floats: true, shadow: false }))
    for (const { x, y, pick } of scattered(900, 11)) world.spawn(Transform.with({ x, y, rotation: pick * 40, scale: 0.8 + pick * 0.5 }), Model.with({ mesh: models.pines[Math.floor(pick * 97) % 4], clears: 44 }), Body.with({ radius: 9, mass: 0 }))
    for (const { x, y, pick } of scattered(110, 71)) world.spawn(Transform.with({ x, y, rotation: pick * 40, scale: 0.6 + pick * 1.1 }), Model.with({ mesh: models.rock }), Body.with({ radius: 18, mass: 0 }))

    // The cabin. Its walls are the same flat boxes that a game seen from above would have.
    for (const w of models.walls) world.spawn(Transform.with({ x: w.x, y: w.y }), Model.with({ mesh: w.mesh }), Body.with({ width: w.width, height: w.depth, mass: 0, layer: wall }))
    world.spawn(Transform, Model.with({ mesh: models.roof }))
    world.spawn(Transform, Model.with({ mesh: models.inside }))
    world.spawn(Transform, Model.with({ mesh: models.panes, glow: 0.45 }))
    world.spawn(Transform, Model.with({ mesh: models.bars }))
    for (const [x, y, radius] of [[80, -46, 20], [-74, -56, 26]]) world.spawn(Transform.with({ x, y }), Body.with({ radius, mass: 0 }))

    for (const at of POSTS) {
      const post = world.spawn(Transform.with(at), Model.with({ mesh: models.post }), Body.with({ radius: 14, mass: 0 }))
      this.posts.push({
        ...at, lit: false, since: 0,
        flame: post.spawn(Transform.with({ up: 51 }), Model.with({ mesh: null, glow: 1.6, shadow: false })),
        light: post.spawn(Transform.with({ up: 62 }), Light.with({ radius: 420, color: 0xff5ab0ff, strength: 0 })),
        beam: post.spawn(Transform.with({ up: 80 }), Model.with({ mesh: models.beam, glow: 1, shadow: false })),
      })
    }
    for (let i = 0; i < 7; i++) {
      const a = i * 1.9 + 0.6, far = 420 + i * 110
      const at = world.spawn(Transform.with({ x: Math.cos(a) * far, y: Math.sin(a) * far, rotation: a, scale: 0.85 + i % 3 * 0.12 }), Model.with({ mesh: deer.mesh }), Animated.with({ clip: deer.clips.Stand, time: i, fade: 0.35 }))
      this.herd.push({ at, looks: a, speed: 0, left: i, eats: i % 2 > 0 })
    }
    for (let i = 0; i < FLAKES; i++) this.flakes.push(world.spawn(Transform.with({ x: Math.random() * 900, y: Math.random() * 900, up: Math.random() * 400, scale: 0.7 + Math.random() * 0.8 }), Model.with({ mesh: models.flake, glow: 0.35, floats: true, shadow: false })))
    for (let i = 0; i < STARS; i++) this.stars.push(world.spawn(Transform.with({ rotation: i * 2.4, level: 0, scale: 1.4 + (i * 7 % 5) * 0.5 }), Model.with({ mesh: models.star, glow: 2, floats: true, shadow: false })))
    this.camera.follow(this.hero, { smooth: 0.06 })
    this.audio.music(sounds.wind, { volume: 0.5 })
  }

  step(dt: number) {
    const { input, at, mover, view } = this
    this.time += dt
    this.look(dt)
    const right = input.axis('left', 'right'), ahead = input.axis('down', 'up'), much = Math.min(1, Math.hypot(right, ahead))
    const run = input.down('run') || (this.stick !== null && much > 0.98)
    if (much > 0.05) {
      const way = view.looks + Math.atan2(right, ahead), speed = much * (run ? 190 : 105)
      mover.vx += (Math.cos(way) * speed - mover.vx) * Math.min(1, dt * 12)
      mover.vy += (Math.sin(way) * speed - mover.vy) * Math.min(1, dt * 12)
      at.rotation += turnTo(at.rotation, way) * Math.min(1, dt * 11)
      // The camera comes along slowly, unless the player just turned it.
      if (this.touched > 1.5 && !this.first.peek()) view.looks += turnTo(view.looks, way) * Math.min(1, dt * 0.7) * Math.max(0, Math.cos(way - view.looks) + 0.4)
      if (this.time > 9) this.hint.value = ''
    } else { mover.vx *= 1 - Math.min(1, dt * 12); mover.vy *= 1 - Math.min(1, dt * 12) }
    const from = { x: at.x, y: at.y }
    mover.move(dt)
    const out = Math.hypot(at.x, at.y) / REACH
    if (out > 1) { at.x /= out; at.y /= out }
    if (at.up === 0 && input.pressed('jump', 0.1)) this.rise = 250
    if (this.rise || at.up > 0) {
      at.up += this.rise * dt
      this.rise -= 760 * dt
      if (at.up <= 0) { at.up = 0; this.rise = 0; this.audio.play(sounds.land, { volume: 0.5 }) }
    }
    this.stride(Math.hypot(at.x - from.x, at.y - from.y), dt)
    this.greet(dt)

    const post = this.posts.find((p) => !p.lit && Math.hypot(p.x - at.x, p.y - at.y) < 58)
    this.near.value = Boolean(post)
    if (post && input.pressed('use')) this.kindle(post)
    if (input.pressed('eyes')) this.first.value = !this.first.peek()
    for (const p of this.posts) {
      if (p.lit) p.since += dt
      const on = smoothstep(0, 0.8, p.since)
      p.light.get(Light).strength = on * (0.6 + 0.1 * Math.sin(this.time * 9 + p.x) + 0.05 * Math.sin(this.time * 23))
      p.flame.get(Transform).scale = on * (1 + 0.08 * Math.sin(this.time * 13 + p.y))
      p.beam.get(Model).mesh = p.lit ? null : models.beam
      p.beam.get(Model).glow = 0.7 + 0.3 * Math.sin(this.time * 2 + p.x)
    }
    this.shine.get(Light).strength = (0.6 + 0.05 * Math.sin(this.time * 12)) * (1 - this.dawn)
    this.fire.get(Light).strength = 0.85 + 0.12 * Math.sin(this.time * 11) + 0.06 * Math.sin(this.time * 27)
    for (const d of this.herd) this.graze(d, dt)
    this.weather(dt)
    this.sky()
  }

  /** Walls between the hero and the eye push it closer. The ray runs on the flat map, like one of a guard. */
  private look(dt: number) {
    const { view, input, at } = this
    const x = input.axis('lookLeft', 'lookRight'), y = input.axis('lookUp', 'lookDown')
    this.touched = x || y || this.finger ? 0 : this.touched + dt
    this.turn(x * dt * 2.4, y * dt * 1.6)
    const back = { x: at.x - Math.cos(view.looks) * 200, y: at.y - Math.sin(view.looks) * 200 }
    const hit = this.first.peek() ? null : ray(this.world, at, back, { hits: wall })
    const want = this.first.peek() ? 0 : Math.max(24, Math.min(175, hit ? (hit.distance - 14) / Math.cos(view.down) : 175))
    this.distance += (want - this.distance) * Math.min(1, dt * (want < this.distance ? 14 : 4))
    view.away = this.distance < 2 ? 0 : this.distance
    view.wide = lerp(1.05, 0.9, clamp(this.distance / 100))
    this.hero.get(Model).mesh = this.distance < 14 ? null : walker.mesh
    this.lamp.get(Model).mesh = this.distance < 14 ? null : models.handLamp
    this.glow.get(Model).mesh = this.distance < 14 ? null : models.handFlame
    if (this.first.peek()) at.rotation = view.looks
  }
  private turn(x: number, y: number) { this.view.looks += x; this.view.down = clamp(this.view.down + y, this.first.peek() ? -0.9 : -0.12, 1.15) }

  private stride(far: number, dt: number) {
    const { at } = this
    this.strode += (far / dt - this.strode) * Math.min(1, dt * 10)
    if (at.up === 0) this.walked += far
    this.reach = Math.max(0, this.reach - dt)
    const acts = this.hero.get(Animated), { Stand, Walk, Run, Jump, Light: lights, Cheer } = walker.clips, { strode } = this
    const next = at.up > 2 ? Jump : this.reach && strode < 60 ? lights.once : strode > 150 ? Run : strode > 12 ? Walk : this.dawn > 0.5 ? Cheer : Stand
    acts.clip = next
    // As fast as the feet need, or they would slide.
    acts.speed = next === Walk ? strode * Walk.seconds / 54 : next === Run ? strode * Run.seconds / 92 : 1
    if (Math.floor(this.walked / 28) === Math.floor((this.walked - far) / 28) || at.up > 0) return
    const side = Math.floor(this.walked / 28) % 2 ? 4 : -4
    this.audio.play(sounds.step, { volume: 0.35, rate: 0.9 + Math.random() * 0.2 })
    if (Math.abs(at.x) < 118 && Math.abs(at.y) < 88) return
    const print = this.prints.length < PRINTS ? this.world.spawn(Transform, Model.with({ mesh: models.print, shadow: false })) : this.prints.shift()!
    Object.assign(print.get(Transform), { x: at.x - Math.sin(at.rotation) * side, y: at.y + Math.cos(at.rotation) * side, rotation: at.rotation })
    this.prints.push(print)
  }

  kindle(p: Post) {
    p.lit = true
    this.reach = walker.clips.Light.seconds
    this.at.rotation = Math.atan2(p.y - this.at.y, p.x - this.at.x)
    p.flame.get(Model).mesh = models.flame
    this.lit.value++
    this.hint.value = ''
    this.audio.play(sounds.light)
    this.input.rumble(0.4, 0.2)
    if (this.lit.peek() === POSTS.length) this.play(this.morning())
  }
  private *morning() {
    yield 1.5
    this.audio.play(sounds.dawn)
    while (this.dawn < 1) { this.dawn = Math.min(1, this.dawn + 1 / this.stepRate / 9); yield }
    this.done.value = true
  }

  /** The robot came with its own animations. It waves to who comes near, and dances in the morning. */
  private greet(dt: number) {
    const at = this.robot.get(Transform), acts = this.robot.get(Animated), { Idle, Wave, Dance } = robot.clips
    const dx = this.at.x - at.x, dy = this.at.y - at.y, near = Math.hypot(dx, dy) < 120
    if (near) at.rotation += turnTo(at.rotation, Math.atan2(dy, dx)) * Math.min(1, dt * 3)
    acts.clip = this.dawn > 0.4 ? Dance : near ? Wave : Idle
  }

  private graze(d: Deer, dt: number) {
    const at = d.at.get(Transform), { x, y } = this.at
    const dx = at.x - x, dy = at.y - y, far = Math.hypot(dx, dy)
    d.left -= dt
    if (far < 150 && d.speed < 200) { d.speed = 250; d.left = 2.2; d.looks = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.8 }
    else if (d.left < 0) { d.speed = Math.random() < 0.6 ? 0 : 38; d.eats = Math.random() < 0.7; d.left = 2 + Math.random() * 5; d.looks += (Math.random() - 0.5) * 2 }
    if (Math.hypot(at.x, at.y) > REACH * 0.8 || Math.hypot(at.x, at.y) < 240) d.looks = Math.atan2(at.y, at.x) + (Math.hypot(at.x, at.y) < 240 ? 0 : Math.PI)
    // Around trees and posts.
    if (d.speed && ray(this.world, at, { x: at.x + Math.cos(d.looks) * 60, y: at.y + Math.sin(d.looks) * 60 }, { ignore: this.hero })) d.looks += dt * 6
    at.rotation += turnTo(at.rotation, d.looks) * Math.min(1, dt * 6)
    at.x += Math.cos(at.rotation) * d.speed * dt
    at.y += Math.sin(at.rotation) * d.speed * dt
    const acts = d.at.get(Animated), { Stand, Graze, Walk, Run } = deer.clips
    acts.clip = d.speed > 100 ? Run : d.speed ? Walk : d.eats ? Graze : Stand
    acts.speed = d.speed > 100 ? 1 : d.speed ? 1.1 : 1
  }

  private weather(dt: number) {
    const { x, y } = this.camera, h = height(x, y), wrap = (v: number, size: number) => ((v % size) + size) % size, { eye } = this.view
    this.flakes.forEach((f, i) => {
      const at = f.get(Transform)
      at.x = x - 350 + wrap(at.x + (16 + Math.sin(this.time + i) * 12) * dt - x + 350, 700)
      at.y = y - 350 + wrap(at.y + Math.cos(this.time * 0.8 + i) * 12 * dt - y + 350, 700)
      at.up = h - 60 + wrap(at.up - (38 + i % 7 * 5) * dt - h + 60, 360)
      // Right in front of the eye they would be as large as snowballs.
      at.scale = (0.7 + i % 9 * 0.09) * smoothstep(60, 130, Math.hypot(at.x - eye.x, at.y - eye.y, at.up - eye.up))
    })
    this.stars.forEach((s, i) => {
      const at = s.get(Transform), a = i * 2.39996, high = 0.12 + (i * 0.618 % 1) * 1.1
      at.x = x + Math.cos(a) * Math.cos(high) * 1380; at.y = y + Math.sin(a) * Math.cos(high) * 1380; at.up = h + Math.sin(high) * 1380
      s.get(Model).glow = 2 * (1 - smoothstep(0, 0.45, this.dawn))
      s.get(Transform).scale = (1.4 + (i * 7 % 5) * 0.5) * (1 - smoothstep(0.2, 0.5, this.dawn))
    })
  }

  /** The moon goes, and the sun comes up on the other side. */
  private sky() {
    const { view, dawn } = this, up = smoothstep(0.35, 1, dawn), { sun } = view
    const hope = this.lit.peek() / POSTS.length * 0.25
    this.background = `#${hex(mix(mix('#1a2542', '#3a4270', hope * 2), '#d99a78', up))}`
    view.sky = mix(mix('#0a1230', '#1b2658', hope * 2), '#5f8fd0', up)
    if (dawn < 0.35) { sun.strength = 0.5 * (1 - dawn / 0.35); sun.from = 2.5; sun.high = 0.75; sun.color = '#9db8ff' }
    else { sun.strength = up * 0.8; sun.from = -0.6; sun.high = -0.05 + up * 0.36; sun.color = '#ffc890' }
  }

  // The left half of a touch screen walks, and everything else looks around.
  pointerDown(p: Pointer) {
    const to = { id: p.id, x: p.screenX, y: p.screenY }
    if (this.phone && p.screenX < this.camera.width / 2 && !this.stick) this.stick = to
    else if (!this.finger) this.finger = to
  }
  pointerMove(p: Pointer) {
    const { stick, finger, input } = this
    if (stick?.id === p.id) {
      const x = p.screenX - stick.x, y = p.screenY - stick.y, k = 1 / Math.max(52, Math.hypot(x, y))
      for (const [name, v] of [['StickLeft', -x], ['StickRight', x], ['StickUp', -y], ['StickDown', y]] as const) input.press(name, Math.max(0, v * k))
    } else if (finger?.id === p.id) {
      this.turn((p.screenX - finger.x) * 0.006, (p.screenY - finger.y) * 0.004)
      finger.x = p.screenX; finger.y = p.screenY
    }
  }
  pointerUp(p: Pointer) {
    if (this.finger?.id === p.id) this.finger = null
    if (this.stick?.id !== p.id) return
    this.stick = null
    for (const name of ['StickLeft', 'StickRight', 'StickUp', 'StickDown']) this.input.release(name)
  }

  ui() {
    const phone = live(() => this.phone)
    const tag = style({ fill: '#0b1226b8', color: '#f3ead8', radius: 12, padding: [9, 16], size: 17 })
    const round = style([tag, { padding: [16, 20], size: 17, hover: { fill: '#24305c' }, press: { fill: '#ffc866', color: '#2a1c08' } }])
    const hold = (name: 'jump' | 'use' | 'eyes', label: string) => button(round, () => {}, label).held((on) => (on ? this.input.press(name) : this.input.release(name)))
    return stack({ width: 'grow', height: 'grow' }, [
      column({ place: 'top-left', padding: 14 }, text(() => `Lanterns ${this.lit.value} of ${POSTS.length}`, [tag, { color: '#ffd68a', weight: 700 }]).role('status')),
      when(() => this.hint.value && !this.done.value && !this.near.value, () => column({ place: phone.value ? 'top' : 'bottom', padding: phone.value ? [72, 16, 0, 16] : 34 }, text(() => (phone.value ? 'Left thumb walks, right thumb looks. Find the blue lights.' : `${this.hint.value} Find the blue lights.`), [tag, { textAlign: 'center' }]))),
      when(() => this.near.value && !phone.value, () => column({ place: 'bottom', padding: 34 }, text('E  Light the lantern', [tag, { color: '#ffd68a' }]))),
      when(() => phone.value && !this.done.value, () => column({ place: 'bottom-right', padding: [30, 16], gap: 10, align: 'end' }, [
        when(() => this.near.value, () => button([round, { fill: '#ffc866', color: '#2a1c08', weight: 700 }], () => { const p = this.posts.find((q) => !q.lit && Math.hypot(q.x - this.at.x, q.y - this.at.y) < 58); if (p) this.kindle(p) }, 'Light it')),
        row({ gap: 10 }, [hold('eyes', 'Eyes'), hold('jump', 'Jump')]),
      ])),
      when(() => this.done.value, () => column({ place: 'bottom', padding: 30 }, column([tag, { padding: [20, 28], gap: 10, align: 'center' }], [
        heading(1, 'Good morning', { size: 30, color: '#ffd68a' }),
        text('All five lanterns are lit.', {}),
        button([round, { fill: '#ffc866', color: '#2a1c08', weight: 700, padding: [10, 18] }], () => { void this.game?.go(Walk) }, 'Walk again'),
      ]))),
    ])
  }
}
const hex = (c: number) => [c & 255, c >> 8 & 255, c >> 16 & 255].map((v) => v.toString(16).padStart(2, '0')).join('')
