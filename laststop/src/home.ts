// What stands in and under the booth: equipment, and other improvements.

import { processed, type Food, type ItemId, type Way } from './items'
import { add, best, canSpend, has, learn, levelOf, put, spend, take, takeOut, type Stack, type State } from './rules'

/** What some work needs. Each holds one thing at a time, for a night, except for the fryer. */
export type EquipId = 'kiln' | 'vat' | 'smoker' | 'culture' | 'press' | 'testbench' | 'fryer' | 'dryer'
export type WorkId = EquipId | 'room' | 'lock' | 'cooler' | 'bed' | 'sign'
interface Works { name: string; about: string; needs: Partial<Record<ItemId, number>>; chits: number; times: number }
export const WORKS: Record<WorkId, Works> = {
  smoker: { name: 'Smoke box', about: 'Meat hangs in it overnight.', needs: { scrap: 3, charcoal: 1 }, chits: 6, times: 1 },
  vat: { name: 'Fermenting vat', about: 'It bubbles all night. You get used to it.', needs: { pot: 1, rubber: 1, bottle: 1 }, chits: 10, times: 1 },
  press: { name: 'Rubber press', about: 'Soles, masks and suits have to set overnight.', needs: { scrap: 5, oil: 1 }, chits: 14, times: 1 },
  culture: { name: 'Culture cabinet', about: 'Mold grows in it, on purpose.', needs: { bottle: 2, bulb: 1, wire: 1 }, chits: 14, times: 1 },
  testbench: { name: 'Test bench', about: 'Large boards run on it for a night, to see what burns.', needs: { circuit: 2, wire: 2, cell: 2 }, chits: 16, times: 1 },
  kiln: { name: 'Kiln', about: 'Burns clay, and casts iron. It takes all night to cool.', needs: { scrap: 6, charcoal: 4 }, chits: 20, times: 1 },
  fryer: { name: 'Fryer', about: 'Makes a fried version of any food, at once. It takes fat.', needs: { pot: 1, scrap: 3, wire: 1 }, chits: 14, times: 1 },
  dryer: { name: 'Freeze-dryer', about: 'Makes a freeze-dried version of any food, overnight.', needs: { scrap: 4, circuit: 1, cell: 2, rubber: 1 }, chits: 22, times: 1 },
  cooler: { name: 'Cool box', about: 'Cold drinks sell for a third more.', needs: { scrap: 3, wire: 2, cell: 2 }, chits: 16, times: 1 },
  room: { name: 'Dig out the floor', about: 'Hides four more things from searches and thieves.', needs: { scrap: 3 }, chits: 12, times: 3 },
  lock: { name: 'A better lock', about: 'Fewer break-ins.', needs: { scrap: 4, wire: 1 }, chits: 15, times: 3 },
  bed: { name: 'A real bed', about: 'You heal more at night.', needs: { cloth: 4, scrap: 2 }, chits: 12, times: 1 },
  sign: { name: 'A sign with a light', about: 'One more customer in each shift.', needs: { bulb: 3, wire: 2, cell: 1 }, chits: 18, times: 1 },
}
export const overnight = (e: EquipId): boolean => e !== 'fryer'
export const ALL_WORKS = Object.keys(WORKS) as WorkId[]
export const timesBuilt = (s: State, w: WorkId): number => s.built.filter((b) => b === w).length
const needs = (w: WorkId) => Object.entries(WORKS[w].needs) as [ItemId, number][]
export const worksNeeds = needs
export const canBuild = (s: State, w: WorkId): boolean => s.chits >= WORKS[w].chits && timesBuilt(s, w) < WORKS[w].times && needs(w).every(([id, n]) => has(s, id) >= n)
export function build(s: State, w: WorkId): boolean {
  if (!canBuild(s, w)) return false
  s.chits -= WORKS[w].chits
  for (const [id, n] of needs(w)) take(s, id, n)
  s.built.push(w)
  return true
}
export const roomOf = (s: State): number => 4 + timesBuilt(s, 'room') * 4
export const roomLeft = (s: State): number => roomOf(s) - s.hidden.reduce((n, k) => n + k.n, 0)
export function hide(s: State, k: Stack): boolean {
  const one = roomLeft(s) > 0 && takeOut(s, k.id, 1, k.q, !!k.hot, !!k.seen)
  if (!one) return false
  put(s.hidden, one[0])
  return true
}
export function unhide(s: State, k: Stack): void {
  if (!s.hidden.includes(k)) return
  put(s.stock, { ...k, n: 1 })
  if (--k.n < 1) s.hidden = s.hidden.filter((x) => x !== k)
}

/** How much goes into the fryer or the freeze-dryer at once. */
export const batch = (s: State, food: Food): number => Math.min(has(s, food), 3 + levelOf(s, 'greenway'))
export const canPreserve = (s: State, food: Food, way: Way): boolean =>
  batch(s, food) > 0 && (way === 'fried' ? s.built.includes('fryer') && has(s, 'fat') > 0 && canSpend(s, 1) : s.built.includes('dryer') && !s.cooking.some((c) => c.on === 'dryer'))
/** Turns food into another version of itself. Fried it is ready at once, for an hour and some fat. Freeze-dried it is ready in the morning. */
export function preserve(s: State, food: Food, way: Way): number {
  if (!canPreserve(s, food, way)) return 0
  const n = batch(s, food), q = best(s, food)!, id = processed(food, way)
  take(s, food, n)
  if (way === 'fried') { take(s, 'fat'); spend(s, 1); add(s, id, n, q) } else s.cooking.push({ on: 'dryer', ready: s.day + 1, out: { id, n, q } })
  learn(s, 'greenway', 6)
  return n
}
