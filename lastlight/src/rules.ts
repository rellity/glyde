// Numbers of the game, apart from how they look.

export const NIGHTS = 7
export const FLAMES = 3
/** How far the beam reaches, and where shades appear. */
export const REACH = 560
export const FAR = 600
/** Shades this near have arrived. */
export const SHORE = 60

export interface Kind { hp: number; speed: number; size: number; points: number; sway: number; from: number; often: number }
export const kinds: Kind[] = [
  { hp: 1.3, speed: 46, size: 62, points: 10, sway: 0.15, from: 1, often: 5 },
  { hp: 0.62, speed: 98, size: 42, points: 15, sway: 0, from: 2, often: 3 },
  { hp: 1.3, speed: 58, size: 54, points: 20, sway: 1, from: 3, often: 3 },
  { hp: 5, speed: 27, size: 118, points: 40, sway: 0.1, from: 4, often: 1.5 },
]

/** What the lamp can do, with everything that was added to it. */
export interface Lamp { width: number; heat: number; turn: number; charge: number }
export const upgrades = {
  lens: { name: 'Wider lens', about: 'The beam covers more of the sea.' },
  oil: { name: 'Hotter oil', about: 'Shades burn away faster.' },
  bearing: { name: 'Smooth bearing', about: 'The lamp turns faster.' },
  powder: { name: 'Flare powder', about: 'The flare is ready sooner.' },
  wick: { name: 'Spare wick', about: 'Lights one flame again.' },
}
export type UpgradeId = keyof typeof upgrades

export function lampWith(have: readonly UpgradeId[]): Lamp {
  const n = (id: UpgradeId) => have.filter((h) => h === id).length
  return { width: 0.15 * 1.25 ** n('lens'), heat: 1.32 ** n('oil'), turn: 2.7 * 1.35 ** n('bearing'), charge: 1.5 ** n('powder') }
}

/** Three things to choose from at dawn. */
export function offer(flames: number, random: () => number): UpgradeId[] {
  const from = (Object.keys(upgrades) as UpgradeId[]).filter((id) => id !== 'wick' || flames < FLAMES)
  const out: UpgradeId[] = []
  while (out.length < 3) out.push(...from.splice(Math.floor(random() * from.length), 1))
  // A lost flame can always be mended.
  if (flames < FLAMES && !out.includes('wick')) out[2] = 'wick'
  return out
}

/** Which shades come in a night, and how many seconds after the one before. */
export function plan(night: number, random: () => number): { kind: number; wait: number }[] {
  const open = kinds.map((k, i) => ({ i, often: k.from <= night ? k.often : 0 }))
  const sum = open.reduce((s, k) => s + k.often, 0)
  const count = 4 + night * 7
  return Array.from({ length: count }, (_, n) => {
    let at = random() * sum
    const kind = open.find((k) => (at -= k.often) < 0)?.i ?? 0
    // Now and then two or three come at once.
    return { kind: n === 0 ? 0 : kind, wait: random() < 0.25 ? 0.1 : (0.7 + random() * 1.3) * 28 / count }
  })
}

export const weathers = {
  calm: { name: 'Calm', speed: 0.85, hp: 0.85 },
  true: { name: 'Fair', speed: 1, hp: 1 },
  storm: { name: 'Storm', speed: 1.12, hp: 1.12 },
}
