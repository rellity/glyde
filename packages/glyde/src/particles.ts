import { color, mix, type Color, type ColorInput } from './core/color'
import type { Runner, World } from './ecs/world'
import { GLOW, KIND, NO_CLIP, type Quads } from './gpu/quads'
import type { Sheet } from './gpu/sheet'
import type { Isometric } from './iso/view'
import type { Bounds } from './physics'

/** One number, or anything between two. */
export type Range = number | readonly [from: number, to: number]

export interface ParticleOptions {
  /** Seconds. */
  life?: Range
  /** Units per second. */
  speed?: Range
  /** Direction in radians. 0 is right, and -Math.PI / 2 is up. */
  angle?: number
  /** How far the direction can differ, in both directions together. A full turn goes everywhere. */
  spread?: number
  gravity?: { x: number; y: number }
  /** How much of the speed is lost per second, roughly. */
  drag?: number
  /** At the start and at the end of a life. */
  size?: Range
  sizeTo?: Range
  /** Colors over a life, spaced evenly. End with a clear one to fade out. */
  colors?: readonly ColorInput[]
  /** 0 is a square, 1 a circle. */
  round?: number
  /** Turns per second. */
  spin?: Range
  /** Pictures instead of plain shapes, with one of these frames each. */
  sheet?: Sheet
  frames?: readonly number[]
  z?: number
  /** In an isometric scene: the floor, how high above it they start, and how fast they rise. With a `fall`, they come down again, and stay on the ground. */
  level?: number
  up?: Range
  rise?: Range
  /** Units per second, each second. */
  fall?: number
  /** Add their light to what is behind them. */
  glow?: boolean
  /** More at once than this replace the oldest. */
  limit?: number
}

const pick = (r: Range): number => (typeof r === 'number' ? r : r[0] + Math.random() * (r[1] - r[0]))
const SHADES = 32

/**
 * Many small things that are only for looks: dust, sparks, smoke. Much cheaper
 * than entities, because nothing can be asked about them. Put it in the
 * `systems` of the scene, and call `burst` or `stream`.
 */
export class Particles implements Runner {
  readonly z: number
  level: number
  /** How many there are. */
  count = 0
  private limit: number
  private next = 0
  private owed = 0
  private shades: Color[]
  private x; private y; private vx; private vy; private age; private life; private from; private to; private turn; private spin; private frame; private up; private vup

  constructor(private options: ParticleOptions = {}) {
    this.z = options.z ?? 0
    this.level = options.level ?? 0
    const n = (this.limit = options.limit ?? 1000)
    const column = () => new Float32Array(n)
    this.x = column(); this.y = column(); this.vx = column(); this.vy = column()
    this.age = column(); this.life = column(); this.from = column(); this.to = column()
    this.turn = column(); this.spin = column(); this.frame = column()
    this.up = column(); this.vup = column()
    const colors = (options.colors ?? ['#ffffff', '#ffffff00']).map(color)
    this.shades = Array.from({ length: SHADES }, (_, i) => {
      const at = i / (SHADES - 1) * (colors.length - 1), k = Math.min(Math.floor(at), colors.length - 2)
      return colors.length > 1 ? mix(colors[k], colors[k + 1], at - k) : colors[0]
    })
  }

  /** Many at once. `change` can give another angle or speed for this time. */
  burst(x: number, y: number, count: number, change: Pick<ParticleOptions, 'angle' | 'spread' | 'speed' | 'up'> = {}): void {
    const { life = [0.3, 0.7], size = 6, sizeTo = size, spin = 0, frames, up = 0, rise = 0 } = this.options
    const { angle = this.options.angle ?? 0, spread = this.options.spread ?? Math.PI * 2, speed = this.options.speed ?? [40, 120] } = change
    for (; count >= 1; count--) {
      const i = this.count < this.limit ? this.count++ : (this.next = (this.next + 1) % this.limit)
      const way = angle + (Math.random() - 0.5) * spread, fast = pick(speed)
      this.x[i] = x; this.y[i] = y
      this.vx[i] = Math.cos(way) * fast; this.vy[i] = Math.sin(way) * fast
      this.up[i] = pick(change.up ?? up); this.vup[i] = pick(rise)
      this.age[i] = 0; this.life[i] = Math.max(1e-3, pick(life))
      this.from[i] = pick(size); this.to[i] = pick(sizeTo)
      this.spin[i] = pick(spin) * Math.PI * 2
      this.turn[i] = spin ? Math.random() * Math.PI * 2 : 0
      this.frame[i] = frames ? frames[Math.floor(Math.random() * frames.length)] : 0
    }
  }
  /** So many per second. Call it in each step for as long as it should go on. */
  stream(x: number, y: number, perSecond: number, dt: number, change?: Pick<ParticleOptions, 'angle' | 'spread' | 'speed' | 'up'>): void {
    this.owed += perSecond * dt
    const n = Math.floor(this.owed)
    this.owed -= n
    this.burst(x, y, n, change)
  }
  clear(): void { this.count = 0 }

  run(_world: World, dt: number): void {
    const { gravity = { x: 0, y: 0 }, drag = 0, fall = 0 } = this.options
    const slow = Math.exp(-drag * dt)
    const columns = [this.x, this.y, this.vx, this.vy, this.age, this.life, this.from, this.to, this.turn, this.spin, this.frame, this.up, this.vup]
    for (let i = 0; i < this.count; i++) {
      this.age[i] += dt
      if (this.age[i] >= this.life[i]) {
        // The last one takes its place.
        const last = --this.count
        for (const c of columns) c[i] = c[last]
        i--
        continue
      }
      this.vx[i] = (this.vx[i] + gravity.x * dt) * slow
      this.vy[i] = (this.vy[i] + gravity.y * dt) * slow
      this.x[i] += this.vx[i] * dt
      this.y[i] += this.vy[i] * dt
      this.turn[i] += this.spin[i] * dt
      this.vup[i] = (this.vup[i] - fall * dt) * slow
      this.up[i] += this.vup[i] * dt
      if (fall && this.up[i] < 0) this.up[i] = this.vup[i] = this.vx[i] = this.vy[i] = this.spin[i] = 0
    }
  }

  /** `ago` is how many seconds before the last step this picture is. */
  draw(quads: Quads, view: Bounds, ago: number, isometric?: Isometric | null): void {
    const { sheet = null, round = 1, glow = false } = this.options
    const light = glow ? GLOW : 0
    for (let i = 0; i < this.count; i++) {
      const t = this.age[i] / this.life[i]
      const half = (this.from[i] + (this.to[i] - this.from[i]) * t) / 2
      let x = this.x[i] - this.vx[i] * ago, y = this.y[i] - this.vy[i] * ago
      if (isometric) {
        const p = isometric.project(x, y, this.level, this.up[i] - this.vup[i] * ago)
        x = p.x; y = p.y
      }
      if (half <= 0 || x + half * 2 < view.left || x - half * 2 > view.right || y + half * 2 < view.top || y - half * 2 > view.bottom) continue
      const shade = this.shades[Math.min(SHADES - 1, Math.floor(t * SHADES))]
      if (!(shade >>> 24)) continue
      if (sheet) quads.add(KIND.sprite | light, x, y, half, half * sheet.frameHeight / sheet.frameWidth, shade, NO_CLIP, 0, 0, 0, this.turn[i], 0, 0, sheet.smooth ? 1 : 0, sheet.rect(this.frame[i]), null, sheet)
      else quads.add(KIND.shape | light, x, y, half, half, shade, NO_CLIP, half * round, 0, 0, this.turn[i])
    }
  }
}
