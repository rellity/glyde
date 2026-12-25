// Small worlds as plain data. What physics makes of them is written down in
// `record.json`, and has to stay the same, number for number.

export interface BodyData { x: number; y: number; rotation?: number; [value: string]: unknown }
export type Item =
  | { body: BodyData }
  | { ground: number[]; x?: number; y?: number; closed?: boolean; friction?: number; layer?: number }
  | { map: string[]; x: number; y: number; size: number; layer?: number }
export type Kind = 'hinge' | 'wheel' | 'rope' | 'spring' | 'weld' | 'slider' | 'pulley' | 'gear'
export interface JointData { kind: Kind; a: number; b?: number; [value: string]: unknown }
export interface WorldData {
  name: string
  options?: object
  seconds?: number
  items: Item[]
  joints?: JointData[]
  /** Taken away after so many steps. */
  gone?: [step: number, item: number][]
  /** Hit after so many steps. */
  push?: [step: number, item: number, x: number, y: number, atX?: number, atY?: number][]
  /** Its motor from then on. */
  speed?: [step: number, joint: number, speed: number][]
}

/** The same numbers each time. */
function chance(seed: number): () => number {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}
const box = (x: number, y: number, width: number, height: number, more: object = {}): Item => ({ body: { x, y, width, height, bounce: 0, ...more } })
const ball = (x: number, y: number, radius: number, more: object = {}): Item => ({ body: { x, y, radius, ...more } })
const floor = box(0, 110, 400, 20, { mass: 0 })
const turns = { turns: true, friction: 0.6 }
const LEVEL = ['..........', '......--..', '...../#...', '..../##\\..', '##########']
const HILLS = [-300, 0, -150, 40, -60, 10, 40, 60, 160, 60, 300, -20]

const pile = (turning: boolean): Item[] => {
  const r = chance(7)
  return Array.from({ length: 60 }, (_, i) => {
    const x = r() * 240 - 120, y = r() * -300, size = 6 + r() * 14
    const more = { bounce: r() * 0.5, friction: r() * 0.7, mass: 0.5 + r() * 3, ...(turning ? { turns: true, rotation: r() * 3 } : {}) }
    return i % 3 ? box(x, y, size, 6 + r() * 14, more) : ball(x, y, size / 2, more)
  })
}
const walls = { bounds: { left: -130, top: -400, right: 130, bottom: 100 } }

export const WORLDS: WorldData[] = [
  { name: 'a stack', items: [floor, ...[0, 1, 2, 3, 4].map((i) => box(i % 2, 80 - i * 45, 40, 40, { friction: 0.6 }))] },
  { name: 'a pile', options: walls, seconds: 4, items: pile(false) },
  { name: 'a pile that turns', options: walls, seconds: 4, items: pile(true) },
  { name: 'giants', options: { ...walls, substeps: 2 }, items: [ball(0, 60, 60, { mass: 0 }), ...pile(false).slice(0, 30), box(0, -350, 200, 60, { mass: 40 })] },
  { name: 'on tiles', items: [{ map: LEVEL, x: -80, y: 0, size: 16 }, ...pile(false).slice(0, 20)] },
  { name: 'on tiles, turning', items: [{ map: LEVEL, x: -80, y: 0, size: 16 }, ...pile(true).slice(0, 20)] },
  { name: 'on hills', items: [{ ground: HILLS, y: 60 }, ...pile(true).slice(0, 24), ball(-200, -50, 12, { ...turns, bounce: 0.1 })] },
  { name: 'in a bowl', items: [{ ground: [-90, -90, -90, 90, 90, 90, 90, -90], closed: true, friction: 0.5 }, ...pile(true).slice(0, 12).map((i) => ('body' in i ? { body: { ...i.body, y: -40 } } : i))] },
  { name: 'fast', items: [box(200, 0, 4, 300, { mass: 0 }), ball(0, -50, 3, { vx: 9000 }), box(0, 0, 6, 6, { vx: 12000 }), { map: ['#', '#', '#', '#'], x: -200, y: -64, size: 32 }, ball(0, -10, 3, { vx: -9000 })] },
  { name: 'fast and turning', items: [box(200, 0, 4, 300, { mass: 0 }), ball(0, -50, 3, { vx: 9000, ...turns }), box(0, 0, 6, 6, { vx: 12000, ...turns }), { map: ['#', '#', '#', '#'], x: -200, y: -64, size: 32 }, ball(0, -10, 3, { vx: -9000, ...turns }), { ground: [-150, 90, 150, 90] }, ball(20, 0, 3, { vy: 15000, ...turns })] },
  { name: 'one way', items: [box(0, 60, 200, 8, { mass: 0, oneWay: true }), box(0, 90, 20, 20, { vy: -400 }), ball(40, -30, 8)] },
  { name: 'sensors and layers', items: [floor, ball(0, 0, 40, { mass: 0, sensor: true }), ball(5, -80, 8, { layer: 2 }), ball(9, -100, 8, { layer: 4, hits: 1 }), ball(12, -130, 8, { layer: 2, hits: 3 })] },
  { name: 'shapes', items: [{ ground: [-200, 90, 200, 90] }, ...[0, 1, 2].map((i): Item => ({ body: { x: i * 9 - 10, y: -i * 40, points: [-16, 10, 0, -14, 16, 10], turns: true, friction: 0.5, bounce: 0.1, rotation: i } })), { body: { x: 60, y: 0, points: [-20, -6, 20, -6, 14, 8, -14, 8], turns: true, centerY: 6, friction: 0.4 } }] },
  { name: 'a chain', items: [...Array.from({ length: 12 }, (_, i) => box(i * 12, 0, 12, 4, { ...turns, mass: 0.3 })), ball(150, 0, 12, { ...turns, mass: 6 })], joints: Array.from({ length: 13 }, (_, i) => ({ kind: 'hinge' as const, a: i, b: i ? i - 1 : undefined, x: i === 12 ? -12 : -6, y: 0 })) },
  { name: 'a motor and limits', items: [box(0, 0, 60, 6, turns), box(40, 0, 60, 6, turns)], joints: [{ kind: 'hinge', a: 0, speed: 4, torque: 9e5 }, { kind: 'hinge', a: 1, b: 0, x: -25, y: 0, min: -0.5, max: 0.8 }], speed: [[120, 0, -6]] },
  { name: 'a car', items: [{ ground: HILLS, y: 80 }, box(-200, 40, 60, 12, { ...turns, mass: 4 }), ball(-220, 56, 9, { ...turns, friction: 1 }), ball(-180, 56, 9, { ...turns, friction: 1 }), box(-200, 20, 12, 12, { ...turns, mass: 0.4 })], joints: [{ kind: 'wheel', a: 2, b: 1, bounce: 5, speed: 18, force: 5000 }, { kind: 'wheel', a: 3, b: 1, bounce: 5, speed: 18, force: 5000 }], seconds: 5 },
  { name: 'ropes and springs', items: [ball(0, 0, 8, turns), ball(50, 0, 8, { ...turns, mass: 3 }), ball(90, 0, 8, turns), box(-60, 0, 14, 14, turns)], joints: [{ kind: 'rope', a: 0, toX: 0, toY: -60 }, { kind: 'rope', a: 1, b: 0, length: 40 }, { kind: 'spring', a: 2, b: 1, bounce: 2, damping: 0.2 }, { kind: 'spring', a: 3, toX: -90, toY: -20, length: 0, bounce: 4 }] },
  { name: 'welded, sliding, over rolls', items: [box(0, 0, 30, 10, turns), box(0, -20, 10, 30, turns), box(80, 0, 20, 20, turns), box(-80, 0, 20, 20, { ...turns, mass: 2 }), box(-120, 0, 20, 20, turns), floor], joints: [{ kind: 'weld', a: 1, b: 0 }, { kind: 'slider', a: 2, angle: -Math.PI / 2, min: -10, max: 60, speed: 50, force: 9000 }, { kind: 'pulley', a: 3, b: 4, rollX: -80, rollY: -80, toRollX: -120, toRollY: -80, ratio: 1.5 }] },
  { name: 'gears', items: [ball(0, 0, 20, turns), ball(30, 0, 10, turns)], joints: [{ kind: 'hinge', a: 0, speed: 3, torque: 1e6 }, { kind: 'hinge', a: 1 }, { kind: 'gear', a: 1, b: 0, ratio: 0.5 }] },
  { name: 'something breaks', items: [ball(0, 0, 10, { ...turns, mass: 2 }), ball(0, 40, 10, { ...turns, mass: 9 }), floor], joints: [{ kind: 'rope', a: 0, toX: 0, toY: -50 }, { kind: 'rope', a: 1, b: 0, breaks: 9200 }] },
  { name: 'some go', options: walls, items: pile(true).slice(0, 30), joints: [{ kind: 'spring', a: 0, b: 5, bounce: 1 }], gone: [[60, 3], [60, 4], [90, 20], [150, 5]], push: [[30, 1, 900, -900], [100, 6, -500, 0, -20, 40]] },
  { name: 'some go, upright', options: walls, items: pile(false).slice(0, 30), gone: [[60, 3], [60, 4], [90, 20]], push: [[30, 1, 900, -900]] },
]

/** What happened, as numbers and words. */
export interface Outcome { name: string; places: number[][]; touches: number; parts: number; broke: number; /** Over all steps. */ sum: string }

/** Follows every number of every step. */
export class Sum {
  private h = 0x811c9dc5
  private bytes = new DataView(new ArrayBuffer(8))
  add(v: number): void {
    this.bytes.setFloat64(0, v)
    for (let i = 0; i < 8; i++) this.h = Math.imul(this.h ^ this.bytes.getUint8(i), 0x01000193)
  }
  get text(): string { return (this.h >>> 0).toString(16) }
}
