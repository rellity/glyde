import { effect, fade, signal, type Pen, type Pointer, type Scene } from 'glyde'
import { ARENAS, HEIGHT, WIDTH } from './arenas'
import { Controls } from './controls'
import type { Roller } from './court'
import { End } from './end'
import { Floor } from './floor'
import { INK } from './look'
import { closed, playMusic } from './sounds'
import { actions, best, isBot, isPerson, match, score, seats, settings } from './store'
import { Screen } from './ui'

export const SECONDS = 60
/** Room for the bar above the floor, and for thumbs below it on a phone. */
const TOP = 66, THUMBS = 190

/** One round, on the arena whose turn it is. */
export class Play extends Floor {
  actions = actions
  readonly state = signal<'ready' | 'play' | 'done'>('ready')
  readonly paused = signal(false)
  /** What is shown big in the middle. */
  readonly call = signal('')
  readonly clock = signal(SECONDS)
  readonly shares = signal<readonly number[]>([0, 0, 0, 0])
  /** After the end: who was first, second and so on. */
  readonly order = signal<readonly number[]>([])
  private left = SECONDS
  private ready = 3.2
  private touch = { x: 0, y: 0, dash: false }
  private finger: { id: number; x: number; y: number; toX: number; toY: number } | null = null
  private controls: (Controls | null)[]
  private quiet: (() => void)[] = []
  /** Only one person: the camera of a small screen can stay with them. */
  private alone: number | null

  constructor() {
    const all = seats.peek()
    super(ARENAS[match.round % ARENAS.length], all.map((s) => (s === 'none' ? undefined : isBot(s) ? s : null)))
    this.controls = this.court.rollers.map((r) => (isPerson(all[r.id]) ? new Controls(this.input, all[r.id], all, this.touch) : null))
    const people = this.court.rollers.filter((r) => isPerson(all[r.id]))
    this.alone = people.length === 1 ? this.court.rollers.indexOf(people[0]) : null
  }
  override enter() {
    super.enter()
    if (this.alone !== null) this.camera.follow(this.pictures[this.alone], { smooth: 0.12, ahead: 0.25 })
    this.quiet = [
      effect(() => { settings.value.music; playMusic(this.audio, 'round') }),
      effect(() => { closed.value = this.paused.value ? 500 : 20000 }),
    ]
  }
  override exit() { for (const q of this.quiet) q(); closed.value = 20000 }

  /** A screen for a phone, where fingers play. */
  get small() { return Math.min(this.camera.width, this.camera.height) < 500 }
  get tall() { return this.camera.height > this.camera.width }

  protected override tag(r: Roller) { const s = seats.peek()[r.id]; return isPerson(s) ? (this.alone !== null ? 'You' : `${r.id + 1}`) : null }
  protected override leads(r: Roller) { const { counts } = this.court; return counts[r.id] > 400 && counts[r.id] === Math.max(...counts) }
  protected override feel(r: Roller, strength: number) {
    if (settings.peek().rumble) for (const p of this.controls[this.court.rollers.indexOf(r)]?.pads ?? []) if (p.there) p.rumble(strength)
  }

  override step(dt: number) {
    if (this.paused.peek()) return
    super.step(dt)
    if (this.state.peek() === 'ready') {
      const before = Math.ceil(this.ready)
      this.ready -= dt * 1.25
      const now = Math.ceil(this.ready)
      if (now !== before && now > 0) this.noise('tick', 0)
      this.call.value = now > 0 ? `${Math.min(3, now)}` : 'Go!'
      if (this.ready <= 0) { this.state.value = 'play'; this.noise('go', 0) }
      return
    }
    if (this.state.peek() === 'done') return
    this.controls.forEach((c, i) => c?.read(this.court.rollers[i].wish))
    if (this.lost) { this.pause(true); return }
    this.advance(dt)
    this.left -= dt
    const second = Math.max(0, Math.ceil(this.left))
    if (second !== this.clock.peek()) {
      this.clock.value = second
      this.call.value = second <= 5 && second > 0 ? `${second}` : ''
      if (second <= 5 && second > 0) this.noise('tick', 0)
    }
    const shares = this.shareAll()
    if (shares.some((s, i) => Math.round(s * 100) !== Math.round(this.shares.peek()[i] * 100))) this.shares.value = shares
    if (this.left <= 0) this.finish()
  }
  /** The name of a gamepad that somebody needs and that is gone. */
  get lost(): string { return this.controls.map((c) => c?.lost).find(Boolean) ?? '' }
  private shareAll(): number[] { return [0, 1, 2, 3].map((id) => this.court.share(id)) }

  private finish() {
    const shares = this.shareAll(), order = this.court.order.map((r) => r.id)
    this.shares.value = shares
    score(order, shares)
    match.round++
    const people = Math.max(0, ...shares.filter((_, id) => isPerson(seats.peek()[id])))
    if (people > best.peek().share) best.value = { ...best.peek(), share: people }
    this.call.value = ''
    this.order.value = order
    this.state.value = 'done'
    this.noise('end', 0)
    if (isPerson(seats.peek()[order[0]])) this.noise('won', 0, 0.8)
  }
  next() { void this.game.go(match.round < settings.peek().rounds ? Play : End, fade({ color: INK, seconds: 0.6 })) }

  pause(on: boolean) { if (this.state.peek() !== 'done') this.paused.value = on }
  override away() { this.pause(true) }
  override keyDown(code: string) { if (this.input.is(code, 'pause')) this.pause(!this.paused.peek()) }

  // Wherever a finger goes down is the middle of a stick.
  override pointerDown(p: Pointer) { if (!this.finger && this.small && !this.paused.peek()) this.finger = { id: p.id, x: p.screenX, y: p.screenY, toX: p.screenX, toY: p.screenY } }
  override pointerMove(p: Pointer) {
    const f = this.finger
    if (f?.id !== p.id) return
    f.toX = p.screenX
    f.toY = p.screenY
    const x = f.toX - f.x, y = f.toY - f.y, far = Math.hypot(x, y), much = far < 7 ? 0 : Math.min(1, far / 34) / far
    this.touch.x = x * much
    this.touch.y = y * much
  }
  override pointerUp(p: Pointer) { if (this.finger?.id === p.id) { this.finger = null; this.touch.x = this.touch.y = 0 } }
  dash() { this.touch.dash = true }

  override ui() { return Screen(this) }

  override paint(...args: Parameters<Scene['paint']>) {
    const { camera } = this, { width, height } = camera
    // On a phone held upright the floor is larger than the screen.
    const close = this.alone !== null && height > width, below = close ? THUMBS : 0
    if (close) camera.zoom = Math.max(width / WIDTH, (height - TOP - THUMBS) / (HEIGHT + 24))
    else camera.fit(WIDTH + 24, HEIGHT + 24, width, height - TOP)
    camera.shiftY = (below - TOP) / 2 / height
    camera.limits = { left: -WIDTH / 2 - 12, right: WIDTH / 2 + 12, top: -HEIGHT / 2 - 12 - TOP / camera.zoom, bottom: HEIGHT / 2 + 12 + below / camera.zoom }
    return super.paint(...args)
  }
  override draw(g: Pen) {
    super.draw(g)
    const f = this.finger
    if (!f) return
    const { zoom } = this.camera, at = this.camera.toWorld(f.x, f.y), x = f.toX - f.x, y = f.toY - f.y, k = Math.min(1, 44 / (Math.hypot(x, y) || 1))
    g.at({ ...at, scale: 1 / zoom }, () => {
      g.circle(0, 0, 54, '#241a3a38', { border: '#ffffffb0', borderWidth: 2 })
      g.circle(x * k, y * k, 22, '#ffffffd0')
    })
  }
}
