import { saved, type Actions } from 'glyde'

export const actions = {
  left: ['StickLeft', 'PadLeft'], right: ['StickRight', 'PadRight'], up: ['StickUp', 'PadUp'], down: ['StickDown', 'PadDown'],
  dash: ['PadA', 'PadB', 'PadX', 'PadR2'], pause: ['Escape', 'KeyP', 'PadStart'],
} satisfies Actions
export const LETTERS = { left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'], dash: ['Space'] } satisfies Actions
export const ARROWS = { left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'], dash: ['Enter', 'ShiftRight'] } satisfies Actions

/** Who sits on one of the four seats. `all` plays with everything that nobody else has taken. */
export const SEATS = {
  all: 'You', letters: 'W A S D and Space', arrows: 'Arrows and Enter',
  pad0: 'Gamepad 1', pad1: 'Gamepad 2', pad2: 'Gamepad 3', pad3: 'Gamepad 4',
  hard: 'Good bot', easy: 'Lazy bot', none: 'Nobody',
} as const
export type Seat = keyof typeof SEATS
export const isBot = (seat: Seat): seat is 'easy' | 'hard' => seat === 'easy' || seat === 'hard'
export const isPerson = (seat: Seat): boolean => seat !== 'none' && !isBot(seat)

export const settings = saved('spill/settings', { sound: 0.8, music: 0.5, rumble: true, rounds: 5 })
export const seats = saved<Seat[]>('spill/seats', ['all', 'hard', 'easy', 'easy'])
/** The largest part of a floor that a person ever had, and how many games people have won. */
export const best = saved('spill/best', { share: 0, won: 0 })

/** The next one for this seat. Two people cannot hold the same gamepad, only `there` can be held, and it takes two to play. */
export function nextSeat(all: readonly Seat[], at: number, there: readonly number[]): Seat[] {
  const names = Object.keys(SEATS) as Seat[]
  for (let i = 1; i <= names.length; i++) {
    const to = names[(names.indexOf(all[at]) + i) % names.length]
    const next = all.map((s, k) => (k === at ? to : s))
    if (to.startsWith('pad') && !there.includes(+to.slice(3))) continue
    if ((isPerson(to) && all.some((s, k) => k !== at && s === to)) || next.filter((s) => s !== 'none').length < 2) continue
    return next
  }
  return [...all]
}

/** The game that is being played. */
export const match = { round: 0, points: [0, 0, 0, 0], shares: [0, 0, 0, 0] }
export function newMatch(): void { Object.assign(match, { round: 0, points: [0, 0, 0, 0], shares: [0, 0, 0, 0] }) }
/** The best first. With the same points, whoever had more of the floors. */
export const ranking = (): number[] => [0, 1, 2, 3].filter((i) => seats.peek()[i] !== 'none').sort((a, b) => match.points[b] - match.points[a] || match.shares[b] - match.shares[a])
/** 3, 2, 1 and 0, from the first to the last. */
export function score(order: readonly number[], shares: readonly number[]): void {
  order.forEach((id, place) => { match.points[id] += 3 - place; match.shares[id] += shares[id] })
}
