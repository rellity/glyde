import { animate, Drawn, Particles, Scene, Transform, type Entity, type Pen } from 'glyde'
import { HEIGHT, WIDTH, type Arena } from './arenas'
import { Bot, type Level } from './bot'
import { Court, type Events, type Roller } from './court'
import { drawFloor, drawItem, drawRoller, drawSweeper, drawWalls, INK, newFloor, paint, TEAMS } from './look'
import { allSounds, PLACES, sound } from './sounds'

/** A floor with rollers on it. The menu and the rounds are both one. */
export class Floor extends Scene {
  assets = allSounds
  background = '#3a2c5c' as const
  readonly court: Court
  readonly bots: Bot[]
  protected bodies: Entity[]
  protected time = 0
  /** Splashes light up the dark for a moment. */
  private flashes: { x: number; y: number; radius: number; left: number }[] = []
  protected drops = TEAMS.map(({ color }) => new Particles({ life: [0.25, 0.6], speed: [60, 260], drag: 4, size: [3, 8], sizeTo: 0, colors: [color], round: 1, z: 6 }))
  systems = [animate, ...this.drops]

  constructor(readonly arena: Arena, levels: readonly (Level | null | undefined)[], seed = Math.floor(Math.random() * 1e9)) {
    super()
    // Undefined is nobody, null somebody who is not a bot.
    this.court = new Court(arena, levels.flatMap((l, i) => (l === undefined ? [] : [i])), seed)
    this.bots = this.court.rollers.flatMap((r) => { const level = levels[r.id]; return level ? [new Bot(this.court, r, level)] : [] })
    this.world.spawn(Transform, Drawn.with({ draw: (g) => drawFloor(g, arena), z: -10 }))
    this.world.spawn(Transform, Drawn.with({ draw: (g) => { for (const i of this.court.items) drawItem(g, i, this.time) }, z: 0 }))
    this.world.spawn(Transform, Drawn.with({ draw: (g) => drawWalls(g, arena), z: 1 }))
    this.bodies = this.court.rollers.map((r) => this.world.spawn(Transform.with({ x: r.x, y: r.y }), Drawn.with({ z: 3, draw: (g) => { if (!r.pipe) drawRoller(g, r, this.time, this.tag(r), this.leads(r)) } })))
    const { sweeper } = this.court
    if (sweeper) this.world.spawn(Transform, Drawn.with({ z: 4, draw: (g) => drawSweeper(g, sweeper.x, sweeper.y, this.time) }))
    this.court.events = this.events
  }
  /** Written above a roller. */
  protected tag(_: Roller): string | null { return null }
  protected leads(_: Roller): boolean { return false }
  /** Something happened to this one. */
  protected feel(_: Roller, _strength: number): void {}
  protected noise(name: Parameters<typeof sound>[1], x: number, volume = 1): void {
    sound(this.audio, name, { volume, pan: x / WIDTH, rate: 0.92 + Math.random() * 0.16, through: PLACES[this.arena.name] })
  }

  private events: Events = {
    paint,
    splash: (x, y, radius, who) => {
      this.drops[who].burst(x, y, radius / 2)
      this.flashes.push({ x, y, radius: radius * 1.7, left: 1 })
      this.noise('splash', x, Math.min(1, radius / 70))
    },
    dash: (r) => { this.drops[r.id].burst(r.x, r.y, 8, { angle: r.angle + Math.PI, spread: 1 }); this.noise('dash', r.x, 0.6) },
    hit: (by, who) => { this.noise('hit', who.x); this.camera.shake(5, 0.25); this.feel(who, 0.9); this.feel(by, 0.4) },
    took: (r) => { this.noise('take', r.x); this.feel(r, 0.3) },
    pipe: (r, out) => this.noise(out ? 'outPipe' : 'inPipe', r.x),
  }

  override enter() { newFloor(this.court) }
  /** One moment of the round. */
  protected advance(dt: number): void {
    for (const b of this.bots) b.step(dt)
    this.court.step(dt)
    this.court.rollers.forEach((r, i) => Object.assign(this.bodies[i].get(Transform), { x: r.pipe?.x ?? r.x, y: r.pipe?.y ?? r.y }))
  }
  override step(dt: number) {
    this.time += dt
    for (const f of this.flashes) f.left -= dt * 1.4
    this.flashes = this.flashes.filter((f) => f.left > 0)
  }

  override draw(g: Pen) {
    if (!this.arena.dark) return
    g.mask((m) => {
      // In rings, so that the light ends softly.
      for (const [radius, light] of [[92, '#ffffff50'], [80, '#ffffff70'], [66, '#ffffff']] as const) {
        this.court.rollers.forEach((r, i) => { const { x, y } = g.place(this.bodies[i]); m.circle(x, y, radius * (r.pipe ? 0.5 : 1) + Math.sin(this.time * 9 + i * 2) * 1.5, light) })
        for (const f of this.flashes) m.circle(f.x, f.y, f.radius * f.left * radius / 80, light)
      }
      for (const i of this.court.items) m.circle(i.x, i.y, 22, '#ffffff70')
    }, () => g.rect(0, 0, WIDTH + 16, HEIGHT + 16, `${INK}ee`, { radius: 12 }), { outside: true })
  }
}
