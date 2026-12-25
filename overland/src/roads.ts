// The five roads, written down as a list of what comes after what.

import type { Kind } from './cargo'
import { MOODS, type Mood } from './look'

/** What stands on a road, apart from the ground. */
export type Thing =
  | { type: 'bridge'; x: number; y: number; width: number; planks: number; weak: boolean }
  | { type: 'seesaw'; x: number; y: number; long: number; high: number }
  | { type: 'wall'; x: number; y: number; columns: number; rows: number }
  | { type: 'water'; x: number; y: number; width: number }
  | { type: 'sign'; x: number; y: number; text: string }

const STEP = 8

/** Builds the ground from left to right. */
export class Way {
  x = -700
  y = 0
  lines: { points: number[]; friction: number }[] = [{ points: [-700, -500, -700, 0], friction: 1 }]
  things: Thing[] = []
  /** Up to here nothing grows. */
  bare: [number, number][] = [[-160, 160]]
  private get line() { return this.lines[this.lines.length - 1] }

  private to(x: number, y: number) { this.line.points.push(x, y); this.x = x; this.y = y }
  /** Goes on for `long`, and gently up by `rise`. */
  go(long: number, rise = 0): this {
    const { x, y } = this, n = Math.max(1, Math.round(long / STEP))
    if (!rise) { this.to(x + long, y); return this }
    for (let i = 1; i <= n; i++) this.to(x + long * i / n, y - rise * (1 - Math.cos(i / n * Math.PI)) / 2)
    return this
  }
  /** Hills, one after the other. */
  hills(count: number, long: number, high: number): this { for (let i = 0; i < count; i++) this.go(long / 2, high).go(long / 2, -high); return this }
  /** Small ones, that shake the cargo. */
  bumps(count: number, high: number, apart = 90): this { for (let i = 0; i < count; i++) this.go(apart * 0.3).go(apart * 0.35, high).go(apart * 0.35, -high); return this }
  /** From here on the ground is this slippery. */
  ground(friction: number): this { this.lines.push({ points: [this.x, this.y], friction }); return this }
  private gap(width: number) {
    const { x, y } = this
    this.bare.push([x - 60, x + width + 60])
    this.to(x, y + 420)
    this.lines.push({ points: [x + width, y + 420], friction: this.line.friction })
    this.to(x + width, y)
  }
  bridge(width: number, weak = false): this {
    const { x, y } = this
    this.gap(width)
    this.things.push({ type: 'bridge', x, y, width, planks: Math.round(width / 24), weak }, { type: 'water', x, y: y + 150, width })
    return this
  }
  /** A gap to jump over. */
  jump(width: number): this { const { x, y } = this; this.gap(width); this.things.push({ type: 'water', x, y: y + 150, width }); return this }
  seesaw(long: number, high: number): this {
    this.bare.push([this.x - 40, this.x + long + 40])
    this.things.push({ type: 'seesaw', x: this.x + long / 2, y: this.y, long, high })
    return this.go(long)
  }
  wall(columns: number, rows: number): this { this.things.push({ type: 'wall', x: this.x, y: this.y, columns, rows }); return this.go(columns * 26 + 60) }
  sign(text: string): this { this.things.push({ type: 'sign', x: this.x, y: this.y, text }); return this }
  /** The road ends at a depot. */
  end(): this {
    this.goal = { x: this.x + 160, y: this.y }
    this.bare.push([this.x - 40, this.x + 620])
    this.go(1300)
    this.to(this.x + 1, this.y - 500)
    return this
  }
  goal = { x: 0, y: 0 }
}

export interface Road {
  name: string; about: string; mood: Mood
  cargo: Kind; count: number
  /** With a trailer that carries it. */
  trailer?: boolean
  /** Seconds for the third star. */
  par: number
  build: (way: Way) => Way
}

export const ROADS: Road[] = [
  {
    name: 'Meadow hills', about: 'Six crates for the farm. Go easy on the gas, and brake early.', mood: MOODS.morning, cargo: 'crate', count: 6, par: 56,
    build: (w) => w.go(700).go(360, 60).go(260).go(420, -90).go(200).hills(2, 460, 56).go(200).bumps(5, 11, 100).go(200).go(620, 165).go(160).go(700, -210).go(200)
      .hills(4, 300, 34).go(240, 30).bumps(6, 13, 110).go(300).go(500, 120).go(140).go(380, -60).go(380, 70).go(600, -150).go(240).hills(2, 420, 40).go(300).end(),
  },
  {
    name: 'The river', about: 'Melons. They roll, and the bridges sag.', mood: MOODS.noon, cargo: 'melon', count: 6, par: 46,
    build: (w) => w.go(700).go(300, -40).go(240).bridge(260).go(260).hills(2, 460, 44).go(200).go(420, 110).go(200).bridge(400).go(300).bumps(4, 8, 120).go(500, -160).go(220)
      .hills(1, 600, 80).go(160).bridge(300).go(180).go(90, 14).bridge(300).go(300).go(520, 130).go(200).go(560, -120).go(260).end(),
  },
  {
    name: 'The quarry', about: 'Barrels, over a seesaw and through whatever is in the way.', mood: MOODS.dust, cargo: 'barrel', count: 6, par: 50,
    build: (w) => w.go(700).bumps(3, 8, 120).go(300, 50).go(200).seesaw(380, 34).go(300).wall(2, 3).go(240).go(480, -140).go(200).hills(2, 380, 40).go(260).wall(3, 4).go(200)
      .go(640, 175).go(200).seesaw(460, 44).go(260).go(420, -90).bumps(6, 9, 100).go(260).go(300, -70).go(240).wall(4, 3).go(260).go(520, 120).go(180).seesaw(380, 36).go(300).end(),
  },
  {
    name: 'The ice road', about: 'Eggs. They crack, and brakes do little here.', mood: MOODS.ice, cargo: 'egg', count: 8, par: 56,
    build: (w) => w.ground(0.55).go(700).go(400, 40).go(200).ground(0.32).go(500, -90).go(260).hills(2, 460, 36).bumps(3, 6, 130).ground(0.5).go(160).go(420, 90).go(160).ground(0.32).go(640, -150).go(320)
      .ground(0.5).bumps(5, 10, 120).ground(0.32).hills(4, 380, 28).go(240).bridge(280).go(260).ground(0.5).go(560, 130).go(200).ground(0.28).go(760, -190).go(420).hills(1, 500, 30).ground(0.6).go(300).end(),
  },
  {
    name: 'The mountain pass', about: 'A piano, on a trailer, by rope. Do not stop on the old bridges.', mood: MOODS.sunset, cargo: 'piano', count: 1, trailer: true, par: 50,
    build: (w) => w.go(700).go(500, 60).go(200).go(500, -50).go(240).hills(3, 420, 48).go(200).go(700, 140).go(240).bridge(330, true).go(300).go(640, 130).go(200).bumps(5, 14, 130).go(700, -150).go(260)
      .bridge(420, true).go(340).go(760, 155).go(300).go(800, -170).go(300).hills(3, 380, 44).go(300).end(),
  },
]
