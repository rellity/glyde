import { clamp, type Pen } from 'glyde'
import type { sounds } from '../sounds'

/** One kind of handiwork. It fills a square of 400 by 400 around 0, 0. */
export interface Handwork {
  /** What to do now. */
  hint(): string
  step(dt: number): void
  draw(g: Pen, time: number): void
  down(x: number, y: number): void
  move(x: number, y: number): void
  up(x: number, y: number): void
  /** How well it was done, from 0 to 1, as soon as it is. */
  score: number | null
  /** For taking things apart: what came out whole. */
  whole?: boolean[]
}
export interface Tools {
  /** From 0 to 1. */
  hard: number
  dice: () => number
  sound: (name: keyof typeof sounds, volume?: number, rate?: number) => void
}
/** 1 as long as `off` is small, and 0 at `most`. */
export const close = (off: number, good: number, most: number): number => clamp(1 - (Math.abs(off) - good) / (most - good), 0, 1)
export const mean = (list: readonly number[]): number => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0)
/** A round meter from 0 to 1, with a green part. */
export function meter(g: Pen, x: number, y: number, r: number, at: number, from: number, to: number): void {
  const arc = (a: number, b: number, color: string, width: number) => { const p: number[] = []; for (let i = 0; i <= 28; i++) { const t = Math.PI * (0.75 + 1.5 * (a + (b - a) * i / 28)); p.push(x + Math.cos(t) * r, y + Math.sin(t) * r) } g.line(p, color as '#fff', { width }) }
  arc(0, 1, '#120d0acc', 8)
  arc(from, to, '#86b362', 5)
  if (at > 0.005) arc(0, clamp(at, 0, 1), at > to ? '#d6533a' : at >= from ? '#fff3c4' : '#f2a93b', 3)
}
