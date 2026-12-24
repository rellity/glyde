// What animals leave behind, and what a hunter can read in it.

import { facing, signal, Sprite, Transform, type Entity } from 'glyde'
import type { Animal, Beast } from './animals'
import type { Hunt } from './hunt'
import { small, SMALL } from './look'
import { DAY } from './store'

export type Sign = 'print' | 'droppings' | 'twig' | 'tuft'
interface Mark { entity: Entity; by: number; kind: Animal; sign: Sign; x: number; y: number; way: number; born: number }
/** After so many seconds, the wind has covered them. */
const GONE = 190
const LIMIT = 1100
const FEET: Record<Animal, number> = { deer: 0, stag: 0, boar: 0, rabbit: 1, duck: 1, fox: 2, wolf: 2, raccoon: 2, bear: 3 }
const SIGNS: Record<Sign, string> = { print: 'Tracks', droppings: 'Droppings', twig: 'A broken twig', tuft: 'Hair on a thorn' }

/** How long ago, in the hours of the valley. */
export function ago(seconds: number): string {
  const hours = seconds / DAY * 18
  return hours < 0.6 ? 'fresh' : hours < 1.6 ? 'an hour old' : hours < 12 ? `${Math.round(hours)} hours old` : 'from yesterday'
}

export class Tracks {
  marks: Mark[] = []
  /** Whose tracks stand out, because they were read. */
  readonly following = signal<{ id: number; kind: Animal; text: string; way: number } | null>(null)
  constructor(private hunt: Hunt) {}

  add(b: Beast, x: number, y: number, way: number, before = 0, sign: Sign = 'print'): void {
    const { hunt, marks } = this
    const frame = sign === 'print' ? SMALL.print + FEET[b.kind] * 8 + facing(way, 8) : SMALL.sign + (sign === 'droppings' ? 0 : sign === 'twig' ? 1 : 2)
    const entity = hunt.world.spawn(Transform.with({ x, y }), Sprite.with({ sheet: small, frame, z: -1, anchorY: sign === 'print' ? 0.5 : 0.62 }))
    const mark = { entity, by: b.id, kind: b.kind, sign, x, y, way, born: hunt.clock - before }
    this.paint(mark)
    marks.push(mark)
    if (marks.length > LIMIT) marks.shift()!.entity.destroy()
  }

  /** Where an animal came from before anybody was here to see it. A trail that leads to it. */
  past(b: Beast): void {
    if (b.kind === 'duck') return
    const { hunt } = this, { land } = hunt, step = b.kind === 'rabbit' ? 26 : 38
    let { x, y } = b.at, way = b.looks + Math.PI
    for (let i = 1; i <= (b.kind === 'rabbit' ? 9 : 22); i++) {
      way += (hunt.chance() - 0.5) * 0.8
      const turn = [0, 0.7, -0.7, 1.4, -1.4].find((t) => !land.blocks(x + Math.cos(way + t) * step, y + Math.sin(way + t) * step))
      if (turn === undefined) return
      way += turn
      x += Math.cos(way) * step; y += Math.sin(way) * step
      const signs: Sign[] = ['droppings', 'twig', 'tuft']
      this.add(b, x, y, way + Math.PI, i * 6, i % 7 === 4 ? signs[Math.floor(hunt.chance() * 3)] : 'print')
    }
  }

  /** The nearest that tells something new. */
  near(x: number, y: number, reach: number): Mark | null {
    let found: Mark | null = null, least = reach
    for (const m of this.marks) {
      if (m.by === this.following.peek()?.id) continue
      const far = Math.hypot(m.x - x, m.y - y)
      if (far < least) { least = far; found = m }
    }
    return found
  }
  read(m: Mark): void {
    this.follow(m.by, m.kind)
    const age = ago(this.hunt.clock - m.born)
    this.hunt.say(`${SIGNS[m.sign]} of a ${m.kind}, ${age}. Follow them.`, 5)
  }
  follow(id: number, kind: Animal): void {
    if (this.following.peek()?.id !== id) this.following.value = { id, kind, text: '', way: 0 }
    for (const m of this.marks) this.paint(m)
    this.update()
  }
  /** That animal is no more, or they gave up. */
  forget(id = this.following.peek()?.id): void {
    if (id === undefined || this.following.peek()?.id !== id) return
    this.following.value = null
    for (const m of this.marks) this.paint(m)
  }

  /** A few times per second. */
  update(): void {
    const { hunt } = this, now = this.following.peek(), old = this.marks.length
    this.marks = this.marks.filter((m) => hunt.clock - m.born < GONE || (m.entity.destroy(), false))
    if (hunt.steps % 120 < 12 || this.marks.length < old) for (const m of this.marks) this.paint(m)
    if (!now) return
    const { x, y } = hunt.hero.at
    let last: Mark | null = null, least = Infinity
    for (const m of this.marks) if (m.by === now.id) {
      const far = Math.hypot(m.x - x, m.y - y)
      least = Math.min(least, far)
      // Of those around here, the newest one shows where to go.
      if (far < 90 && (!last || m.born > last.born)) last = m
    }
    if (least > 900) { this.forget(); hunt.say('The tracks end here.'); return }
    const beast = hunt.beasts.find((b) => b.id === now.id), seen = beast && hunt.land.sees(beast.at) > 0.5 && Math.hypot(beast.at.x - x, beast.at.y - y) < 420
    const text = seen ? 'in sight' : last ? ago(hunt.clock - last.born) : 'lost, look around'
    const way = facing((seen ? Math.atan2(beast.at.y - y, beast.at.x - x) : last?.way ?? 0) , 16)
    if (text !== now.text || way !== now.way) this.following.value = { ...now, text, way: seen || last ? way : -1 }
  }

  private paint(m: Mark): void {
    const age = (this.hunt.clock - m.born) / GONE, mine = this.following.peek()?.id === m.by, sprite = m.entity.get(Sprite)
    const strong = Math.round(255 * Math.max(0.15, mine ? 1 - age * 0.4 : 0.8 - age * 0.7))
    sprite.tint = (strong * 0x1000000 + 0xffffff) >>> 0
    // Gold, and those that are newer shine more.
    sprite.flash = mine ? (Math.round(230 - age * 130) * 0x1000000 + 0x6bd4ff) >>> 0 : 0
  }
}
