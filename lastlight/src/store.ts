// What the game remembers between visits.

import { saved } from 'glyde'
import type { UpgradeId } from './rules'

export type Weather = 'calm' | 'true' | 'storm'
export interface Settings { sound: number; music: number; shake: boolean; flashes: boolean; tv: boolean; weather: Weather }
/** A run, as it was at the last dawn. */
export interface Run { night: number; score: number; flames: number; upgrades: UpgradeId[] }

export const settings = saved<Settings>('last-light/settings', { sound: 0.8, music: 0.6, shake: true, flashes: true, tv: true, weather: 'true' })
export const run = saved<Run | null>('last-light/run', null)
export const best = saved('last-light/best', { score: 0, night: 0 })

export const change = (part: Partial<Settings>) => { settings.value = { ...settings.peek(), ...part } }
export const newRun = (): Run => ({ night: 1, score: 0, flames: 3, upgrades: [] })
