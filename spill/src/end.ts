import { Canvas, Drawn, ease, effect, grid, Mesh, Particles, Scene, Transform, tween, type Entity, type Script } from 'glyde'
import { Roller } from './court'
import { drawRoller, map, TEAMS } from './look'
import { allSounds, playMusic, sound } from './sounds'
import { best, isPerson, match, ranking, seats, settings } from './store'
import { Final } from './ui'

/** The winners, with flags that show the last floor. */
export class End extends Scene {
  background = '#3a2c5c' as const
  assets = allSounds
  readonly order = ranking()
  private time = 0
  private confetti = TEAMS.map(({ color }) => new Particles({ life: [2, 4], speed: [100, 320], angle: -Math.PI / 2, spread: 1.6, gravity: { x: 0, y: 160 }, drag: 0.8, size: [5, 10], spin: [-2, 2], colors: [color], z: 8 }))
  systems = this.confetti
  private flags: { flag: Entity; side: number }[] = []
  private quiet = () => {}

  override enter() {
    this.quiet = effect(() => { settings.value.music; playMusic(this.audio, 'menu') })
    if (isPerson(seats.peek()[this.order[0]])) best.value = { ...best.peek(), won: best.peek().won + 1 }
    this.order.slice(0, 3).forEach((id, place) => this.winner(id, place))

    // Two flags in the color of the winner, with a picture of the last floor.
    const cloth = new Canvas(320, 192)
    cloth.clear(TEAMS[this.order[0]].color)
    cloth.draw((g) => {
      g.rect(160, 96, 296, 168, '#fffaf0')
      g.image(map, 160, 96, { width: 288, height: 160 })
    })
    for (const side of [-1, 1]) {
      const pole = this.world.spawn(Transform.with({ x: side * 205, y: 20 }), Drawn.with({ draw: (g) => { g.line([0, -190, 0, 900], '#cfc4e6', { width: 7 }); g.circle(0, -194, 8, '#ffc21a') }, z: 0 }))
      this.flags.push({ flag: pole.spawn(Transform.with({ y: -182 }), Mesh.with({ sheet: cloth, z: 0 })), side })
    }
    this.play(this.party())
  }
  override exit() { this.quiet() }

  private winner(id: number, place: number) {
    const { color, dark, name } = TEAMS[id], hero = new Roller(id, 0, 0)
    hero.angle = Math.PI / 2
    const step = this.world.spawn(Transform.with({ x: [0, -118, 118][place], y: 420 }))
    step.spawn(Transform, Drawn.with({ z: 1, draw: (g) => {
      g.rect(0, 320, 108, 900, dark, { radius: 8 })
      g.rect(0, -126, 116, 16, color, { radius: 6 })
      g.text(place + 1, 0, -90, { size: 44, weight: 900, color: '#ffffff' })
    } }))
    step.spawn(Transform.with({ y: -152, scale: 2 }), Drawn.with({ z: 3, draw: (g) => {
      hero.rolled = this.time * 30
      // The better the place, the higher they jump.
      g.at({ y: -Math.abs(Math.sin(this.time * (5 - place))) * (6 - place * 2) }, () => drawRoller(g, hero, this.time, name, place === 0))
    } }))
    this.play(this.rise(step, [160, 200, 228][place], 0.5 * (2 - place)))
  }
  private *rise(step: Entity, y: number, wait: number): Script { yield wait; yield* tween(step.get(Transform), { y }, 0.6, ease.out) }
  private *party(): Script {
    yield 1.5
    sound(this.audio, 'won')
    for (let i = 0; i < 5; i++) { for (const p of this.confetti) for (const x of [-200, 200]) p.burst(x, 160, 12); yield 0.8 }
  }
  override step(dt: number) { this.time += dt }
  override frame() {
    for (const { flag, side } of this.flags) Object.assign(flag.get(Mesh), grid(14, 6, (u, v) =>
      [side * (u * 138 + Math.cos(u * 6 - this.time * 5) * 3 * u), v * 86 + Math.sin(u * 6 - this.time * 5 + side) * 11 * u]))
  }
  override paint(...args: Parameters<Scene['paint']>) {
    const { camera } = this, { width, height } = camera, tall = height > width
    camera.fit(tall ? 500 : 1160, 500, width, tall ? height * 0.45 : height)
    camera.shiftX = tall ? 0 : -0.17
    camera.shiftY = tall ? 0.26 : 0
    return super.paint(...args)
  }
  override ui() { return Final(this) }
  /** For the list: points, and the part of all floors. */
  row(id: number) { return { points: match.points[id], share: match.shares[id] / Math.max(1, match.round) } }
}
