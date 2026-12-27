import { saved, signal, type Actions } from 'glyde'

export const actions = {
  gas: ['ArrowRight', 'KeyD', 'ArrowUp', 'KeyW', 'PadR2', 'StickRight', 'PadA'],
  brake: ['ArrowLeft', 'KeyA', 'ArrowDown', 'KeyS', 'Space', 'PadL2', 'StickLeft', 'PadX'],
  again: ['KeyR', 'PadY'],
  pause: ['Escape', 'KeyP', 'PadStart'],
} satisfies Actions

export type Part = 'tires' | 'engine' | 'springs' | 'sides'
export type Truck = Record<Part, number>
export const PARTS: Record<Part, { name: string; about: string; prices: readonly number[] }> = {
  tires: { name: 'Tires', about: 'Hold better, also on ice', prices: [80, 200, 420] },
  engine: { name: 'Engine', about: 'Stronger and faster', prices: [80, 200, 420] },
  springs: { name: 'Springs', about: 'Swallow bumps, so less jumps out', prices: [60, 160, 360] },
  sides: { name: 'Sides', about: 'Higher, for more hold', prices: [60, 160, 360] },
}

export const settings = saved('overland/settings', { sound: 0.8, music: 0.5, rumble: true, full: false, fps: false })
export const truck = saved<Truck>('overland/truck', { tires: 0, engine: 0, springs: 0, sides: 0 })
export const money = saved('overland/money', 0)
/** Stars, best time and most cargo of each road. 0 stars: not there yet. */
export const results = saved<{ stars: number; time: number; cargo: number }[]>('overland/roads', [])
/** The road that is driven next. */
export const chosen = signal(0)

/** Each road opens with a star on the one before. */
export const open = (road: number): boolean => road === 0 || (results.value[road - 1]?.stars ?? 0) > 0

export function buy(part: Part): boolean {
  const level = truck.peek()[part], price = PARTS[part].prices[level]
  if (price === undefined || price > money.peek()) return false
  money.value -= price
  truck.value = { ...truck.peek(), [part]: level + 1 }
  return true
}
export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`
