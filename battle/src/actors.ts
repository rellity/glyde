// What fighters look like on stage: sprites, clips, and the particles around them.

import {
  Animated, clip, color, Component, ease, rect, Shape, Sheet, Sprite, System, Transform, tween, type Clip, type ColorInput, type Entity, type Scene, type Script,
} from 'glyde'
import bat from '../art/bat.png'
import faces from '../art/faces.png'
import golem from '../art/golem.png'
import heroes from '../art/heroes.png'
import slime from '../art/slime.png'
import stag from '../art/stag.png'
import whale from '../art/whale.png'
import wyrm from '../art/wyrm.png'
import type { Kind, Skill } from './data'
import type { Fighter } from './rules'
import { effects } from './sounds'

const sheet = (url: string, size: number) => new Sheet(url, { frameWidth: size, frameHeight: size })
const heroSheet = sheet(heroes, 32)
const foeSheets = { slime: sheet(slime, 32), bat: sheet(bat, 32), golem: sheet(golem, 48), wyrm: sheet(wyrm, 96) }
export const faceSheet = sheet(faces, 64)
export const summonSheets = { stag: sheet(stag, 96), whale: sheet(whale, 96) }
export const sheets = [heroSheet, faceSheet, ...Object.values(summonSheets), ...Object.values(foeSheets)]

type Pose = 'idle' | 'step' | 'ready' | 'strike' | 'hurt' | 'down' | 'cheer'
const heroClips = (row: number): Record<Pose, Clip> => {
  const f = (...n: number[]) => n.map((i) => row * 8 + i)
  return { idle: clip(f(0, 1), 2.5), step: clip(f(2, 0), 9), ready: clip(f(3)), strike: clip(f(3, 4), 14, false), hurt: clip(f(5)), down: clip(f(6)), cheer: clip(f(7, 0), 3) }
}
const foeClips: Record<Pose, Clip> = {
  idle: clip([0, 1], 2.5), step: clip([0, 1], 8), ready: clip([1]), strike: clip([1, 2], 14, false), hurt: clip([3]), down: clip([3]), cheer: clip([0, 2], 3),
}
export const portrait = (kind: Kind): { sheet: Sheet; frame: number } => {
  const row = ['knight', 'mage', 'cleric'].indexOf(kind.look)
  return row >= 0 ? { sheet: heroSheet, frame: row * 8 } : { sheet: foeSheets[kind.look as keyof typeof foeSheets], frame: 0 }
}

/** A fighter on stage. */
export class Actor {
  readonly entity: Entity
  private clips: Record<Pose, Clip>
  readonly size: number
  /** Which way is forward: heroes face left. */
  readonly forward: number

  constructor(readonly scene: Scene, readonly fighter: Fighter, readonly x: number, readonly y: number) {
    const { sheet, frame } = portrait(fighter.kind)
    this.clips = fighter.isHero ? heroClips(frame / 8) : foeClips
    this.size = sheet.frameHeight
    this.forward = fighter.isHero ? -1 : 1
    this.entity = scene.world.spawn(
      // Off stage until walkIn().
      Transform.with({ x: x - this.forward * 200, y }),
      Sprite.with({ sheet, frame, anchorY: 1, z: y }),
      Animated.with({ clip: this.clips.idle, time: scene.world.random() }),
    )
    const width = this.size * 0.62
    this.entity.spawn(Transform.with({ y: -1 }), Shape.with({ width, height: width * 0.3, radius: width * 0.15, fill: color('#00000059'), z: -600 }))
  }
  get at() { return this.entity.get(Transform) }
  /** The middle of the body, where effects go. */
  get chest() { return { x: this.at.x, y: this.at.y - this.size * 0.42 } }

  pose(name: Pose): void {
    const a = this.entity.get(Animated)
    if (a.clip === this.clips[name] && a.clip.loop) return
    a.clip = this.clips[name]
    a.time = 0
  }
  /** The pose for when nothing is happening. */
  settle(): void { this.pose(this.fighter.alive ? 'idle' : 'down') }

  *moveTo(x: number, seconds: number, y = this.y): Script {
    this.pose('step')
    yield* tween(this.at, { x, y }, seconds)
    this.settle()
  }
  walkIn(): Script { return this.moveTo(this.x, 0.7) }

  *flinch(): Script {
    this.pose('hurt')
    const sprite = this.entity.get(Sprite)
    for (let i = 0; i < 4; i++) {
      sprite.flash = i % 2 ? 0 : 0xccffffff
      this.at.x = this.x - this.forward * (i % 2 ? 2 : 5)
      yield 0.05
    }
    sprite.flash = 0
    this.at.x = this.x
    yield 0.1
    this.settle()
  }

  /** Enemies dissolve. Heroes stay where they fell. */
  *fall(): Script {
    if (this.fighter.isHero) return this.settle()
    const sprite = this.entity.get(Sprite)
    sprite.flash = 0xa0ff50b0
    burst(this.scene, this.chest, 24, ['#b050ff', '#ff7ad0', '#ffffff'], { speed: 70, rise: 40 })
    yield* tween(sprite, { height: 2, width: this.size * 1.4 }, 0.35, ease.in)
    this.entity.destroy()
  }
}

// --------------------------------------------------------------- particles

const Drift = new Component({ vx: 0, vy: 0, gravity: 0, spin: 0 })
const Fade = new Component({ left: 1, total: 1 })

export const drift = new System([Transform, Drift], (t, d, { dt }) => {
  d.vy += d.gravity * dt
  t.x += d.vx * dt
  t.y += d.vy * dt
  t.rotation += d.spin * dt
})
export const fade = new System([Transform, Fade], (t, f, { dt, entity }) => {
  f.left -= dt
  t.scale = Math.max(0, f.left / f.total)
  if (f.left <= 0) entity.destroy()
})

interface BurstOptions { speed?: number; rise?: number; gravity?: number; size?: number; life?: number }
export function burst({ world }: Scene, at: { x: number; y: number }, count: number, colors: ColorInput[], o: BurstOptions = {}): void {
  const { speed = 60, rise = 0, gravity = 0, size = 4, life = 0.6 } = o
  for (let i = 0; i < count; i++) {
    const angle = world.random() * Math.PI * 2
    const v = speed * (0.3 + world.random() * 0.7)
    const total = life * (0.6 + world.random() * 0.6)
    const s = size * (0.6 + world.random() * 0.8)
    world.spawn(
      Transform.with({ x: at.x, y: at.y, rotation: angle }),
      rect(s, s, colors[i % colors.length], { z: 500 }),
      Drift.with({ vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - rise, gravity, spin: 4 }),
      Fade.with({ left: total, total }),
    )
  }
}

/** Something that shrinks away where it stands, or while it flies. */
function streak({ world }: Scene, x: number, y: number, w: number, h: number, fill: ColorInput, life: number, rotation = 0, move: { vx?: number; vy?: number } = {}): void {
  world.spawn(Transform.with({ x, y, rotation }), rect(w, h, fill, { z: 501, radius: Math.min(w, h) / 2 }), Drift.with(move), Fade.with({ left: life, total: life }))
}

export function* playEffect(scene: Scene, effect: Skill['effect'], from: Actor, on: Actor): Script {
  const c = on.chest
  const sound = effects[effect]
  if (sound) scene.audio.play(sound, { pan: Math.max(-0.7, Math.min(0.7, c.x / 220)), rate: 0.94 + scene.world.random() * 0.12, volume: 0.6 })
  switch (effect) {
    case 'slash':
      streak(scene, c.x, c.y, 58, 4, '#ffffff', 0.22, -0.8)
      streak(scene, c.x + 4, c.y + 3, 44, 2, '#9fd0ff', 0.28, -0.8)
      return
    case 'bite':
      for (const s of [-1, 1]) streak(scene, c.x + s * 7, c.y, 4, 28, '#ffe6e6', 0.22, s * 0.35)
      return
    case 'rock':
      burst(scene, { x: c.x, y: on.at.y }, 14, ['#b9b6c6', '#8d8a99', '#5e5b6e'], { speed: 90, rise: 90, gravity: 420, size: 6 })
      return
    case 'fire':
      for (let i = 0; i < 8; i++) {
        burst(scene, { x: c.x + (scene.world.random() - 0.5) * 22, y: on.at.y - 4 }, 4, ['#ffd25a', '#ff8a3a', '#e0432e'], { speed: 25, rise: 70, size: 7 })
        yield 0.05
      }
      return
    case 'ice':
      for (let i = 0; i < 6; i++) streak(scene, c.x - 60 + i * 9, c.y - 80 - i * 3, 5, 20, i % 2 ? '#e4fbff' : '#8fdcff', 0.55, -0.6, { vx: 125, vy: 180 })
      yield 0.38
      burst(scene, c, 16, ['#e4fbff', '#8fdcff', '#5aa8f0'], { speed: 80, gravity: 160 })
      return
    case 'bolt':
      for (let n = 0; n < 2; n++) {
        let x = c.x + (scene.world.random() - 0.5) * 30
        for (let y = -130; y < c.y; y += 18) {
          const next = y > c.y - 20 ? c.x : x + (scene.world.random() - 0.5) * 26
          streak(scene, (x + next) / 2, y + 9, Math.hypot(next - x, 18) + 3, 4, n ? '#ffffff' : '#ffe66b', 0.24, Math.atan2(18, next - x))
          x = next
        }
        yield 0.1
      }
      burst(scene, c, 10, ['#ffe66b', '#ffffff'], { speed: 90 })
      return
    case 'meteor':
      for (let i = 0; i < 5; i++) {
        const x = c.x + (scene.world.random() - 0.5) * 60
        streak(scene, x + 130, c.y - 230, 34, 26, i % 2 ? '#ff8a3a' : '#e0432e', 1.1, 2.08, { vx: -230, vy: 410 })
        streak(scene, x + 142, c.y - 250, 60, 12, '#ffd25a', 0.9, 2.08, { vx: -230, vy: 410 })
        if (i > 2) burst(scene, { x, y: on.at.y - 6 }, 12, ['#ffd25a', '#ff8a3a', '#5e2a2e'], { speed: 110, rise: 80, gravity: 300, size: 8 })
        yield 0.13
      }
      yield 0.25
      burst(scene, c, 30, ['#ffffff', '#ffd25a', '#ff8a3a', '#e0432e'], { speed: 170, rise: 40, size: 10, life: 0.8 })
      return
    case 'dawn':
      for (let i = 0; i < 10; i++) {
        streak(scene, c.x + (scene.world.random() - 0.5) * 40, c.y - 40, 5, 150, i % 2 ? '#fff6c8' : '#ffffff', 0.5)
        burst(scene, { x: c.x, y: on.at.y }, 3, ['#9cffb0', '#fff6c8'], { speed: 30, rise: 70, size: 6 })
        yield 0.06
      }
      return
    case 'holy':
      for (let i = 0; i < 6; i++) {
        streak(scene, c.x + (i - 2.5) * 6, c.y - 20, 4, 90, i % 2 ? '#fff6c8' : '#ffffff', 0.35)
        yield 0.04
      }
      burst(scene, c, 12, ['#fff6c8', '#ffe066'], { speed: 60, rise: 20 })
      return
    case 'heal':
      for (let i = 0; i < 5; i++) {
        burst(scene, { x: c.x + (scene.world.random() - 0.5) * 26, y: on.at.y - 4 }, 3, ['#9cffb0', '#e8ffe8'], { speed: 12, rise: 45, size: 5 })
        yield 0.06
      }
      return
    case 'inferno': {
      const mouth = { x: from.at.x + 38, y: from.at.y - 62 }
      for (let i = 0; i < 14; i++) {
        const angle = Math.atan2(c.y - mouth.y, c.x - mouth.x) + (scene.world.random() - 0.5) * 0.35
        streak(scene, mouth.x, mouth.y, 16, 12, ['#ffd25a', '#ff8a3a', '#e0432e'][i % 3] as ColorInput, 0.7, angle, { vx: Math.cos(angle) * 330, vy: Math.sin(angle) * 330 })
        yield 0.035
      }
      return
    }
  }
}
