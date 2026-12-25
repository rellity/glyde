import { Body, circle, Component, polygon, rect, Transform, type Entity, type World } from 'glyde'
import type { Hex } from './look'
import type { sounds } from './sounds'

/** `hard` is the hit that breaks it. */
export const Cargo = new Component({ kind: 'crate' as Kind, hard: Infinity, broken: false, lost: false, quiet: 0 })
export type Kind = 'crate' | 'melon' | 'barrel' | 'egg' | 'piano'

const round = (w: number, h: number, cut: number) => [-w + cut, -h, w - cut, -h, w, -h + cut, w, h - cut, w - cut, h, -w + cut, h, -w, h - cut, -w, -h + cut]
const keg = round(9, 13, 3), oval = [-3, -10, 3, -10, 7, -3, 7.5, 3, 4, 9, -4, 9, -7.5, 3, -7, -3]
const WOOD: Hex[] = ['#d9a566', '#cf985a', '#e0b077']
const grand = [-28, -24, 20, -24, 28, -16, 28, 20, -28, 20]

export const GOODS: Record<Kind, { one: string; many: string; worth: number; sound: keyof typeof sounds; make: (world: World, x: number, y: number, seed: number) => Entity }> = {
  crate: {
    one: 'crate', many: 'crates', worth: 12, sound: 'knock',
    make: (world, x, y, i) => {
      const e = world.spawn(Transform.with({ x, y }), Body.with({ width: 23, height: 21, mass: 0.6, friction: 0.55, bounce: 0.05, turns: true }), rect(23, 21, WOOD[i % 3], { radius: 1.5, border: '#8a5a35', borderWidth: 2, z: 5 }), Cargo)
      e.spawn(Transform.with({ rotation: i % 2 ? 0.73 : -0.73 }), rect(24, 2.5, '#8a5a35', { z: 5 }))
      return e
    },
  },
  melon: {
    one: 'melon', many: 'melons', worth: 16, sound: 'melon',
    make: (world, x, y) => {
      const e = world.spawn(Transform.with({ x, y }), Body.with({ radius: 10.5, mass: 0.6, friction: 0.6, bounce: 0.15, turns: true }), circle(10.5, '#4f9a4a', { border: '#2f6b3a', borderWidth: 1.5, z: 5 }), Cargo.with({ kind: 'melon' }))
      for (const a of [0, Math.PI / 3, -Math.PI / 3]) e.spawn(Transform.with({ rotation: a }), rect(3, 17, '#2f6b3a', { radius: 1.5, z: 5 }))
      return e
    },
  },
  barrel: {
    one: 'barrel', many: 'barrels', worth: 20, sound: 'barrel',
    make: (world, x, y, i) => {
      const e = world.spawn(Transform.with({ x, y }), Body.with({ points: keg, mass: 0.7, friction: 0.5, bounce: 0.05, turns: true }), polygon(keg, i % 2 ? '#3f86a8' : '#e09a3a', { z: 5 }), Cargo.with({ kind: 'barrel' }))
      for (const dy of [-6, 6]) e.spawn(Transform.with({ y: dy }), rect(18, 2.5, '#2b233880', { z: 5 }))
      return e
    },
  },
  egg: {
    one: 'egg', many: 'eggs', worth: 18, sound: 'knock',
    make: (world, x, y) => world.spawn(Transform.with({ x, y }), Body.with({ points: oval, mass: 0.3, friction: 0.7, bounce: 0, turns: true }), polygon(oval, '#fff4e2', { to: '#e8cfae', z: 5 }), Cargo.with({ kind: 'egg', hard: 300 })),
  },
  piano: {
    one: 'piano', many: 'pianos', worth: 260, sound: 'piano',
    make: (world, x, y) => {
      const e = world.spawn(Transform.with({ x, y }), Body.with({ points: grand, mass: 2, friction: 0.35, bounce: 0.05, centerY: 0, turns: true }), polygon(grand, '#2b2338', { to: '#443a55', z: 5 }), Cargo.with({ kind: 'piano' }))
      e.spawn(Transform.with({ y: 1 }), rect(50, 6, '#fdf3e0', { z: 5 }))
      for (let i = -3; i <= 3; i++) e.spawn(Transform.with({ x: i * 7, y: -0.5 }), rect(2.5, 4, '#2b2338', { z: 5 }))
      return e
    },
  },
}

/** It broke: what is left of it. */
export function shatter(e: Entity): void {
  e.get(Cargo).broken = true
  const shell = [-8, 3, -4, 0, 0, 4, 4, 0, 8, 3, 5, 9, -5, 9]
  e.add(polygon(shell, '#fff4e2', { z: 5 }))
  e.spawn(Transform.with({ y: 4 }), circle(4.5, '#ffb52e', { z: 5 }))
}
