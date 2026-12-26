import { saved, type Actions, type LandSave } from 'glyde'

export const actions = {
  left: ['ArrowLeft', 'KeyA', 'StickLeft', 'PadLeft'],
  right: ['ArrowRight', 'KeyD', 'StickRight', 'PadRight'],
  up: ['ArrowUp', 'KeyW', 'StickUp', 'PadUp'],
  down: ['ArrowDown', 'KeyS', 'StickDown', 'PadDown'],
  lookLeft: ['Stick2Left'], lookRight: ['Stick2Right'], lookUp: ['Stick2Up'], lookDown: ['Stick2Down'],
  run: ['ShiftLeft', 'ShiftRight', 'PadL2'],
  sneak: ['KeyC', 'PadB'],
  draw: ['Space', 'PadR2'],
  use: ['KeyE', 'Enter', 'PadA'],
  lantern: ['KeyF', 'PadY'],
  swap: ['KeyQ', 'PadX'],
  bow: ['Digit1'], rifle: ['Digit2'], shotgun: ['Digit3'],
  pause: ['Escape', 'KeyP', 'PadStart'],
} satisfies Actions

/** Better things from the huts. */
export type Find = 'string' | 'boots' | 'soap' | 'bag' | 'shotgun'
export type Weapon = 'bow' | 'rifle' | 'shotgun'
export interface Game {
  day: number
  /** Of the day, from 0 in the morning to 1 at midnight. */
  time: number
  /** `level` is the floor. Games that were saved long ago call it that, here and in the land. */
  x: number; y: number; level: number
  arrows: number; cartridges: number; shells: number; weapon: Weapon
  /** Meat that is carried, and that hangs in the smokehouse. */
  meat: number; hung: number
  finds: Find[]
  /** Containers that were searched. */
  searched: string[]
  land: LandSave
  /** The part of the deep forest they are in, by its seed. */
  forest: { seed: number; land: LandSave } | null
  /** How often they went there. Each time it is another place. */
  trips: number
}

export const settings = saved('firstsnow/settings', { sound: 0.8, music: 0.6, rumble: true, full: false })
/** The game that can be continued. */
export const game = saved<{ now: Game | null }>('firstsnow/game', { now: null })
/** Has anybody ever filled the smokehouse, and on which day at best? */
export const best = saved('firstsnow/best', { day: 0 })

export const DAYS = 4
/** Seconds from morning to midnight. */
export const DAY = 200
/** So much has to hang in the smokehouse. */
export const FULL = 70
