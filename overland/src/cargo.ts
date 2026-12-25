import { Circle, Group, Polygon, Rect, type Body, type BodyOptions, type Physics } from 'glyde'
import type { Hex } from './look'
import type { sounds } from './sounds'

export type Kind = 'crate' | 'melon' | 'barrel' | 'egg' | 'piano'

const round = (w: number, h: number, cut: number) => [-w + cut, -h, w - cut, -h, w, -h + cut, w, h - cut, w - cut, h, -w + cut, h, -w, h - cut, -w, -h + cut]
const keg = round(9, 13, 3), oval = [-3, -10, 3, -10, 7, -3, 7.5, 3, 4, 9, -4, 9, -7.5, 3, -7, -3]
const WOOD: Hex[] = ['#d9a566', '#cf985a', '#e0b077']
const grand = [-28, -24, 20, -24, 28, -16, 28, 20, -28, 20]

/** What is delivered. */
export class Cargo extends Group {
  broken = false
  lost = false
  /** Seconds until it makes a noise again. */
  quiet = 0
  /** The hit that breaks it. */
  readonly hard: number
  readonly body: Body
  constructor(physics: Physics, kind: Kind, x: number, y: number, seed: number) {
    super({ x, y, z: 5 })
    const { body, hard = Infinity, looks } = GOODS[kind]
    this.hard = hard
    this.body = physics.add(this, { turns: true, ...body })
    for (const part of looks(seed)) this.add(part)
  }
  /** It broke: what is left of it. */
  shatter() {
    this.broken = true
    this.clear()
    this.add(new Polygon([-8, 3, -4, 0, 0, 4, 4, 0, 8, 3, 5, 9, -5, 9], '#fff4e2'))
    this.add(new Circle(4.5, '#ffb52e', { y: 4 }))
  }
}

export const GOODS: Record<Kind, { one: string; many: string; worth: number; sound: keyof typeof sounds; body: BodyOptions; hard?: number; looks(seed: number): Group[] }> = {
  crate: {
    one: 'crate', many: 'crates', worth: 12, sound: 'knock',
    body: { width: 23, height: 21, mass: 0.6, friction: 0.55, bounce: 0.05 },
    looks: (i) => [new Rect(23, 21, WOOD[i % 3], { radius: 1.5, border: '#8a5a35', borderWidth: 2 }), new Rect(24, 2.5, '#8a5a35', { rotation: i % 2 ? 0.73 : -0.73 })],
  },
  melon: {
    one: 'melon', many: 'melons', worth: 16, sound: 'melon',
    body: { radius: 10.5, mass: 0.6, friction: 0.6, bounce: 0.15 },
    looks: () => [new Circle(10.5, '#4f9a4a', { border: '#2f6b3a', borderWidth: 1.5 }), ...[0, Math.PI / 3, -Math.PI / 3].map((rotation) => new Rect(3, 17, '#2f6b3a', { rotation, radius: 1.5 }))],
  },
  barrel: {
    one: 'barrel', many: 'barrels', worth: 20, sound: 'barrel',
    body: { points: keg, mass: 0.7, friction: 0.5, bounce: 0.05 },
    looks: (i) => [new Polygon(keg, i % 2 ? '#3f86a8' : '#e09a3a'), ...[-6, 6].map((y) => new Rect(18, 2.5, '#2b233880', { y }))],
  },
  egg: {
    one: 'egg', many: 'eggs', worth: 18, sound: 'knock', hard: 300,
    body: { points: oval, mass: 0.3, friction: 0.7, bounce: 0 },
    looks: () => [new Polygon(oval, '#fff4e2', { to: '#e8cfae' })],
  },
  piano: {
    one: 'piano', many: 'pianos', worth: 260, sound: 'piano',
    body: { points: grand, mass: 2, friction: 0.35, bounce: 0.05, centerY: 0 },
    looks: () => [new Polygon(grand, '#2b2338', { to: '#443a55' }), new Rect(50, 6, '#fdf3e0', { y: 1 }), ...[-3, -2, -1, 0, 1, 2, 3].map((i) => new Rect(2.5, 4, '#2b2338', { x: i * 7, y: -0.5 }))],
  },
}
