import { saved, signal } from 'glyde'
import { newGame, type State } from './rules'

export const settings = saved('last-stop/settings', { sound: 0.8, music: 0.5, easy: false })
export const change = (part: Partial<typeof settings.value>): void => { settings.value = { ...settings.peek(), ...part } }
/** Kept only between two things that you do. Whoever leaves in the middle of a shift or up in a house begins it again, with the same luck. */
const kept = saved<State | null>('last-stop/life', null)
export const best = saved('last-stop/best', { days: 0, won: false })

let now: State | null = null
const turned = signal(0)
/** The life that is being played. Reading it in the interface means that this is built again after `changed()`. */
export function life(): State {
  turned.value
  return (now ??= kept.peek() ?? newGame(1))
}
export const there = (): State | null => kept.peek()
/** Something in it is different. */
export const changed = (): void => { turned.value = turned.peek() + 1 }
export function keep(): void {
  const s = life()
  kept.value = structuredClone(s)
  if (s.day > best.peek().days || (s.over === 'won' && !best.peek().won)) best.value = { days: Math.max(s.day, best.peek().days), won: best.peek().won || s.over === 'won' }
  changed()
}
export function begin(seed: number): void { now = newGame(seed); keep() }
/** Back to what was kept. */
export function reload(): void { const old = kept.peek(); now = old && structuredClone(old); changed() }
