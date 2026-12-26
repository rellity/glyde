// Illness, yours and the station's, and what people want to have at the moment.

import { count, ITEMS, type ItemId, type Tag } from './items'
import { hurt, levelOf, roll, take, tell, type State } from './rules'
import { newsOf } from './people'

export type IllId = 'cough' | 'fever' | 'gut' | 'wound' | 'glow'
export interface Ill { id: IllId; /** The day it began. */ since: number }
export const ILLS: Record<IllId, { name: string; about: string; /** Each night. */ hurts: number; /** Goes away by itself after so many days. */ days: number; cure: readonly ItemId[] }> = {
  cough: { name: 'Tunnel cough', about: 'A quarter less air up there. If nothing is done, it turns into a fever.', hurts: 2, days: 6, cure: ['tea', 'painkiller', 'antibiotic'] },
  fever: { name: 'Fever', about: 'Your hands shake at the bench, and each night is worse.', hurts: 7, days: 9, cure: ['antibiotic'] },
  gut: { name: 'Bad stomach', about: 'It was the water. Food does not help you.', hurts: 6, days: 3, cure: ['charcoal', 'tea', 'antibiotic'] },
  wound: { name: 'Infected wound', about: 'It gets hot, and then it gets worse. A bandage helps on the first day.', hurts: 6, days: 99, cure: ['antibiotic'] },
  glow: { name: 'Radiation sickness', about: 'Your hands shake, and sleep does not heal. Rad tablets push it out.', hurts: 4, days: 99, cure: [] },
}
export const ill = (s: State, id: IllId): boolean => s.ills.some((i) => i.id === id)
export function fallIll(s: State, id: IllId): void {
  if (ill(s, id)) return
  s.ills.push({ id, since: s.day })
  s.report.push(`You are ill: ${ILLS[id].name.toLowerCase()}.`)
}
export const cured = (s: State, id: IllId): void => { s.ills = s.ills.filter((i) => i.id !== id) }
/** Hands that shake make the work at the bench harder. From 0 to 1. */
export const shaking = (s: State): number => Math.min(1, (ill(s, 'fever') ? 0.6 : 0) + (ill(s, 'glow') ? 0.4 : 0) + (s.health < 30 ? 0.3 : 0))
/** Which of your illnesses this would help. */
export const helps = (s: State, id: ItemId): IllId | null =>
  s.ills.find((i) => ILLS[i.id].cure.includes(id) || (i.id === 'wound' && id === 'bandage' && s.day - i.since < 2))?.id ?? null
/** After every fight there is the question if it heals. */
export function dirtyWound(s: State, wounds: number): void { if (wounds > 8 && roll(s) < 0.35 - levelOf(s, 'whitedoor') * 0.05) fallIll(s, 'wound') }
/** Somebody coughs at the counter. */
export function mingle(s: State): void {
  if (s.washed < s.day && roll(s) < s.sick / 900) { fallIll(s, 'cough'); tell(s, 'You caught a cough at the counter.') }
}

export function nightIll(s: State): void {
  for (const i of [...s.ills]) {
    const { hurts, days, name } = ILLS[i.id], age = s.day - i.since
    hurt(s, hurts + (i.id === 'wound' ? Math.min(8, age) : 0), `It was ${name.toLowerCase()}, and nothing to treat it with.`)
    if (i.id === 'cough' && age >= 3 && roll(s) < 0.4) { cured(s, 'cough'); fallIll(s, 'fever') } else if (age >= days) { cured(s, i.id); s.report.push(`${name}: it is over.`) }
  }
  if (s.rads >= 50) fallIll(s, 'glow')
  if (s.rads < 35) cured(s, 'glow')

  // The station: it spreads, the worse the water is, and dies down by itself only when it is small.
  const water = s.free ? 0 : 1 + s.day / 15 - s.given.length * 0.7
  s.sick = Math.max(0, Math.min(160, s.sick * (s.sick > 25 ? 1.08 : 0.93) + Math.max(0, water) + (newsOf(s.news).ill ?? 0) - 3 + roll(s) * 4))
  if (s.sick > 100 && roll(s) < 0.4) { s.report.push('Somebody died of the fever tonight. The whole platform is quiet.'); s.sick -= 12; s.fame = Math.max(0, s.fame - 1) }
}
const DOSES: Partial<Record<ItemId, number>> = { bandage: 1, tea: 2, painkiller: 2, soap: 3, antibiotic: 9 }
/** Somebody has it now, and will be better for it. */
export function treats(s: State, id: ItemId, n: number): void { s.sick = Math.max(0, s.sick - (DOSES[id] ?? 0) * n) }
export const donatable = (id: ItemId): boolean => DOSES[id] !== undefined
/** For nothing, to the beds behind the White Door. */
export function donate(s: State, id: ItemId): string | null {
  if (!donatable(id) || !take(s, id)) return null
  treats(s, id, 2)
  s.fame += 1
  s.gifts += ITEMS[id].value
  if (s.gifts >= 25) { s.gifts = 0; s.standing.whitedoor = Math.min(5, s.standing.whitedoor + 1); return `Sister Vale writes your name on the wall, for ${count(id, 1)}.` }
  return `Sister Vale takes ${count(id, 1)} with both hands.`
}

// ------------------------------------------------------------------- demand

export const TRENDS: readonly Tag[] = ['metal', 'electric', 'cloth', 'chemical', 'food', 'water', 'medicine', 'weapon', 'gear', 'warm', 'luxury']
/** What a thing sells for now, 1 being as always. */
export function mood(s: State, id: ItemId): number {
  let k = 1
  for (const tag of ITEMS[id].tags) {
    const now = (s.trend[tag] ?? 1) * (newsOf(s.news).prices?.[tag] ?? 1) * (tag === 'medicine' ? 1 + s.sick / 220 : 1)
    if (Math.abs(now - 1) > Math.abs(k - 1)) k = now
  }
  return k / (1 + (s.glut[id] ?? 0) * 0.09)
}
/** Everybody has one now. */
export function sold(s: State, id: ItemId, n: number): void { s.glut[id] = (s.glut[id] ?? 0) + n * (ITEMS[id].value < 9 ? 0.35 : 1) }
export function nightDemand(s: State): void {
  for (const id of Object.keys(s.glut) as ItemId[]) { s.glut[id]! *= 0.72; if (s.glut[id]! < 0.1) delete s.glut[id] }
  for (const tag of TRENDS) {
    const now = s.trend[tag] ?? 1, push = roll(s) < 0.1 ? (roll(s) < 0.6 ? 0.35 : -0.25) : 0
    s.trend[tag] = Math.round(Math.max(0.7, Math.min(1.6, now + (1 - now) * 0.25 + (roll(s) - 0.5) * 0.08 + push)) * 100) / 100
  }
  // The pump gives less and less.
  if (!s.free) s.trend.water = Math.max(s.trend.water ?? 1, 1 + Math.max(0, s.day - 8) * 0.018 - s.given.length * 0.1)
}
