import { saved, signal, type Actions } from 'glyde'

export const actions = {
  left: ['ArrowLeft', 'KeyA', 'StickLeft', 'PadLeft'],
  right: ['ArrowRight', 'KeyD', 'StickRight', 'PadRight'],
  up: ['ArrowUp', 'KeyW', 'StickUp', 'PadUp'],
  down: ['ArrowDown', 'KeyS', 'StickDown', 'PadDown'],
  dash: ['Space', 'ShiftLeft', 'ShiftRight', 'PadA', 'PadR2'],
  pause: ['Escape', 'KeyP', 'PadStart'],
} satisfies Actions

export const settings = saved('nightshift/settings', { sound: 0.8, music: 0.6, rumble: true, full: false })
/** The first floors are open, and the best time for each, or 0. */
export const progress = saved('nightshift/progress', { open: 1, best: [0, 0, 0] })
/** The floor that is played, and how often they were caught on it. */
export const run = { floor: signal(0), caught: 0 }

export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`
