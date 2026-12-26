// Figures made of parts that turn at their joints. Each part is drawn once, into a Canvas, and poses only turn them.
// So a figure costs a dozen pictures in each frame, and can flow from any pose into any other.

import { alpha, Canvas, Drawing, lerp, type ColorInput, type GroupOptions, type Pen } from 'glyde'
import { glow } from './fills'

export type Pose = 'idle' | 'step' | 'ready' | 'strike' | 'hurt' | 'down' | 'cheer'

export interface Part {
  name: string
  /** What it hangs on. Without one, on the ground below the figure. */
  on?: string
  /** Where its joint is, counted from the joint of `on`. */
  at: [x: number, y: number]
  /** Around its joint at 0, 0. */
  draw: (g: Pen) => void
  /** Its angle does not follow what it hangs on. */
  free?: boolean
  /** Only while the eyes are open, or shut. */
  eyes?: 'open' | 'shut'
}

/** Angles by the name of the part. `x`, `y` and `turn` move the whole figure, `tall` squashes it. */
export type Angles = Record<string, number | undefined>
export interface Rig {
  /** From back to front. */
  parts: Part[]
  /** No part reaches further from its joint. */
  reach: number
  /** One unit of the drawings in the world. */
  unit: number
  /** Height in the world, for the rules of the show: distances, effects, clicks. */
  size: number
  /** Where a marker goes above it, and how wide its shadow is. */
  top: number
  wide: number
  /** How it holds itself. The others count from here. */
  stance?: Angles
  poses: Partial<Record<Pose, Angles>>
  /** What moves by itself, on top of the pose. */
  live?: (time: number, pose: Pose) => Angles
  lights?: { on: string; x: number; y: number; radius: number; color: ColorInput; pose?: Pose }[]
}

const FINE = 2.4, COLUMNS = 5
const drawn = new Map<Rig, Canvas>()
function picture(rig: Rig): Canvas {
  let canvas = drawn.get(rig)
  if (!canvas) {
    const size = Math.ceil(rig.reach * 2 * FINE)
    const all = (g: Pen) => rig.parts.forEach((part, i) => g.at({ x: (i % COLUMNS + 0.5) * size, y: (Math.floor(i / COLUMNS) + 0.5) * size, scale: FINE }, part.draw))
    canvas = new Canvas(size * COLUMNS, size * Math.ceil(rig.parts.length / COLUMNS), { frameWidth: size, frameHeight: size, restore: all })
    canvas.draw(all)
    drawn.set(rig, canvas)
  }
  return canvas
}

/** How fast it gets into a pose: a strike is over before you see it start. */
const HASTE: Record<Pose, number> = { idle: 9, step: 14, ready: 16, strike: 34, hurt: 40, down: 9, cheer: 9 }
const WINDUP = 0.05

export class Puppet extends Drawing {
  /** This much white over it, from 0 to 1. */
  flash = 0
  flashColor: ColorInput = '#ffffff'
  fade = 1
  /** Above 0 it comes apart. */
  apart = 0
  /** Looks the other way. */
  flip = false
  private posed: Pose = 'idle'
  private since = 0
  private angles: Angles
  private spots: { x: number; y: number; turn: number; tall: number }[] = []
  private index: Map<string, number>

  constructor(readonly rig: Rig, private time: number, options: GroupOptions) {
    super(null, options)
    this.angles = { ...rig.stance }
    this.index = new Map(rig.parts.map((p, i) => [p.name, i]))
    this.put()
  }

  pose(name: Pose): void {
    this.posed = name
    this.since = 0
  }

  /** Go on by one step. */
  live(dt: number): void {
    const { rig, angles } = this
    this.time += dt
    this.since += dt
    // A strike comes from above, whatever was before.
    const name = this.posed === 'strike' && this.since < WINDUP ? 'ready' : this.posed
    const to = rig.poses[name] ?? {}, much = 1 - Math.exp(-HASTE[this.posed] * dt)
    for (const key of new Set([...Object.keys(angles), ...Object.keys(to)])) angles[key] = lerp(angles[key] ?? 0, to[key] ?? rig.stance?.[key] ?? 0, much)
    this.put()
  }

  private put(): void {
    const { angles, rig } = this
    const own = rig.live?.(this.time, this.posed) ?? {}
    const get = (key: string) => (angles[key] ?? 0) + (own[key] ?? 0)
    const root = { x: get('x'), y: get('y'), turn: get('turn'), tall: 1 + get('tall') }
    this.spots = []
    for (const part of rig.parts) this.spots.push(root)
    // A part can hang on one that is drawn after it.
    const placed = new Set<string>()
    const place = (part: Part) => {
      if (placed.has(part.name)) return
      placed.add(part.name)
      const above = part.on ? rig.parts[this.index.get(part.on)!] : null
      if (above) place(above)
      const from = above ? this.spots[this.index.get(part.on!)!] : root
      const c = Math.cos(from.turn), s = Math.sin(from.turn), x = part.at[0] / from.tall, y = part.at[1] * from.tall
      this.spots[this.index.get(part.name)!] = { x: from.x + x * c - y * s, y: from.y + x * s + y * c, turn: (part.free ? root.turn : from.turn) + get(part.name), tall: root.tall }
    }
    rig.parts.forEach(place)
  }

  /** Where a point of a part is in the world. */
  spot(name: string, x: number, y: number): { x: number; y: number } {
    const at = this.spots[this.index.get(name)!], { unit } = this.rig, c = Math.cos(at.turn), s = Math.sin(at.turn)
    return { x: this.x + (at.x + x * c - y * s) * unit * this.scale * (this.flip ? -1 : 1), y: this.y + (at.y + x * s + y * c) * unit * this.scale }
  }

  override draw(g: Pen): void {
    const { rig, flip, apart, fade, flash } = this
    if (fade <= 0) return
    const canvas = picture(rig), side = flip ? -1 : 1
    const shut = this.posed === 'hurt' || this.posed === 'down' || this.time % 3.7 < 0.13
    const show = (tint: ColorInput) => rig.parts.forEach((part, i) => {
      if (part.eyes && (part.eyes === 'shut') !== shut) return
      const { x, y, turn, tall } = this.spots[i], away = i * 2.4
      g.image(canvas, side * x + Math.cos(away) * apart * 60, y + Math.sin(away) * apart * 40 - apart * 40, {
        frame: i, width: rig.reach * 2 / tall, height: rig.reach * 2 * tall, rotation: side * (turn + Math.sin(away) * apart * 3), flip, tint,
      })
    })
    g.at({ scale: rig.unit }, (g) => {
      show(alpha('#ffffff', fade))
      if (flash > 0) g.blend('add', () => { show(alpha(this.flashColor, flash * fade)); show(alpha(this.flashColor, flash * fade)) })
      if (rig.lights && !apart) g.blend('add', () => {
        for (const light of rig.lights!) {
          if (this.posed === 'down' || (light.pose && light.pose !== this.posed)) continue
          const at = this.spots[this.index.get(light.on)!], c = Math.cos(at.turn), s = Math.sin(at.turn)
          const pulse = 1 + Math.sin(this.time * 5 + light.x) * 0.12
          g.circle(side * (at.x + light.x * c - light.y * s), at.y + light.x * s + light.y * c, light.radius * 1.25 * pulse, alpha(light.color, 0.6 * fade), { shader: glow })
        }
      })
    })
  }
}
