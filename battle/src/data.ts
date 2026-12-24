// All numbers of the game. Nothing here knows about drawing.

export type Element = 'fire' | 'ice' | 'bolt' | 'holy'
export type StatusName = 'burn' | 'poison' | 'guard' | 'haste' | 'slow'
export type Target = 'enemy' | 'enemies' | 'ally' | 'allies' | 'self' | 'fallen'

export interface Skill {
  name: string
  target: Target
  kind: 'physical' | 'magic' | 'heal' | 'mana' | 'revive' | 'status'
  cost?: number
  power?: number
  element?: Element
  status?: { name: StatusName; turns: number; chance: number }
  /** Strikes this many times. */
  hits?: number
  /** Needs a full gauge, and empties it. */
  ultimate?: boolean
  /** The creature that carries it out. */
  summon?: 'stag' | 'whale'
  /** How it looks. */
  effect: 'meteor' | 'dawn' | 'slash' | 'bite' | 'fire' | 'ice' | 'bolt' | 'holy' | 'heal' | 'rock' | 'inferno' | 'none'
  hint: string
}

export interface Stats { hp: number; mp: number; attack: number; magic: number; defense: number; spirit: number; speed: number }
export interface Kind {
  name: string
  look: 'knight' | 'mage' | 'cleric' | 'slime' | 'bat' | 'golem' | 'wyrm'
  stats: Stats
  skills: Skill[]
  ultimate?: Skill
  weak?: Element[]
  resist?: Element[]
  /** Fixed order of skills, by index. Without it, enemies choose at random. */
  pattern?: number[]
}

export const attack: Skill = { name: 'Attack', target: 'enemy', kind: 'physical', power: 1, effect: 'slash', hint: 'Strike one enemy.' }

const guard: Skill = { name: 'Guard', target: 'self', kind: 'status', status: { name: 'guard', turns: 1, chance: 1 }, effect: 'none', hint: 'Halve damage until your next turn.' }
const cleave: Skill = { name: 'Cleave', target: 'enemies', kind: 'physical', power: 0.75, cost: 6, effect: 'slash', hint: 'Strike all enemies.' }
const shatter: Skill = { name: 'Shatter', target: 'enemy', kind: 'physical', power: 1.7, cost: 9, effect: 'rock', hint: 'A heavy blow. May slow.', status: { name: 'slow', turns: 3, chance: 0.5 } }
const fire: Skill = { name: 'Ember', target: 'enemy', kind: 'magic', power: 1.2, cost: 5, element: 'fire', effect: 'fire', hint: 'Fire on one enemy. May burn.', status: { name: 'burn', turns: 3, chance: 0.5 } }
const ice: Skill = { name: 'Rime', target: 'enemy', kind: 'magic', power: 1.35, cost: 5, element: 'ice', effect: 'ice', hint: 'Ice on one enemy.' }
const storm: Skill = { name: 'Storm', target: 'enemies', kind: 'magic', power: 0.95, cost: 11, element: 'bolt', effect: 'bolt', hint: 'Lightning on all enemies.' }
const cure: Skill = { name: 'Mend', target: 'ally', kind: 'heal', power: 1.7, cost: 5, effect: 'heal', hint: 'Heal one ally.' }
const cureAll: Skill = { name: 'Chorus', target: 'allies', kind: 'heal', power: 1.0, cost: 12, effect: 'heal', hint: 'Heal everyone.' }
const smite: Skill = { name: 'Dawn', target: 'enemy', kind: 'magic', power: 1.2, cost: 6, element: 'holy', effect: 'holy', hint: 'Holy light on one enemy.' }
const stag: Skill = { name: 'Hoarfrost Stag', target: 'enemies', kind: 'magic', power: 1.7, cost: 26, element: 'ice', effect: 'ice', summon: 'stag', hint: 'Summon. Ice on all enemies. May slow.', status: { name: 'slow', turns: 3, chance: 0.6 } }
const whale: Skill = { name: 'Lantern Whale', target: 'enemies', kind: 'magic', power: 1.6, cost: 28, element: 'holy', effect: 'holy', summon: 'whale', hint: 'Summon. Holy light on all enemies.' }

const oath: Skill = { name: 'Last Oath', target: 'enemy', kind: 'physical', power: 0.75, hits: 6, ultimate: true, effect: 'slash', hint: 'Ultimate. Six strikes on one enemy.' }
const cinderfall: Skill = { name: 'Cinderfall', target: 'enemies', kind: 'magic', power: 2.4, element: 'fire', ultimate: true, effect: 'meteor', hint: 'Ultimate. The sky falls on all enemies.', status: { name: 'burn', turns: 3, chance: 1 } }
const firstLight: Skill = { name: 'First Light', target: 'allies', kind: 'heal', power: 3, ultimate: true, effect: 'dawn', hint: 'Ultimate. Heals and quickens everyone.', status: { name: 'haste', turns: 4, chance: 1 } }

const haste: Skill = { name: 'Quicken', target: 'ally', kind: 'status', cost: 7, status: { name: 'haste', turns: 4, chance: 1 }, effect: 'holy', hint: 'An ally acts more often.' }

export const party: Kind[] = [
  { name: 'Bram', look: 'knight', stats: { hp: 190, mp: 30, attack: 30, magic: 8, defense: 16, spirit: 10, speed: 10 }, skills: [guard, cleave, shatter], ultimate: oath },
  { name: 'Isolde', look: 'mage', stats: { hp: 120, mp: 80, attack: 12, magic: 32, defense: 8, spirit: 14, speed: 11 }, skills: [fire, ice, storm, stag], ultimate: cinderfall },
  { name: 'Wren', look: 'cleric', stats: { hp: 140, mp: 75, attack: 14, magic: 26, defense: 10, spirit: 17, speed: 12 }, skills: [cure, cureAll, smite, haste, whale], ultimate: firstLight },
]

const foe = (name: string, power: number, extra: Partial<Skill> = {}): Skill =>
  ({ name, target: 'enemy', kind: 'physical', power, effect: 'bite', hint: '', ...extra })

const slime: Kind = {
  name: 'Slime', look: 'slime', weak: ['fire'], stats: { hp: 105, mp: 0, attack: 48, magic: 24, defense: 6, spirit: 6, speed: 7 },
  skills: [foe('Bounce', 1), foe('Spit', 0.6, { status: { name: 'poison', turns: 3, chance: 0.6 } })],
}
const bat: Kind = {
  name: 'Duskwing', look: 'bat', weak: ['bolt'], stats: { hp: 128, mp: 0, attack: 58, magic: 34, defense: 5, spirit: 8, speed: 15 },
  skills: [foe('Bite', 1), foe('Screech', 0.45, { target: 'enemies', kind: 'magic', effect: 'none', status: { name: 'slow', turns: 2, chance: 0.3 } })],
}
const golem: Kind = {
  name: 'Mossback', look: 'golem', weak: ['ice'], resist: ['fire', 'bolt'], stats: { hp: 390, mp: 0, attack: 82, magic: 24, defense: 18, spirit: 6, speed: 6 },
  skills: [foe('Slam', 1.1, { effect: 'rock' }), foe('Quake', 0.7, { target: 'enemies', effect: 'rock' })],
}
const wyrm: Kind = {
  name: 'Cinder Wyrm', look: 'wyrm', weak: ['ice'], resist: ['fire'], stats: { hp: 2550, mp: 0, attack: 91, magic: 82, defense: 14, spirit: 13, speed: 12 },
  skills: [
    foe('Claw', 1.1), foe('Tail', 0.75, { target: 'enemies' }),
    foe('Inhale', 0, { target: 'self', kind: 'status', effect: 'none' }),
    foe('Inferno', 1.25, { target: 'enemies', kind: 'magic', element: 'fire', effect: 'inferno', status: { name: 'burn', turns: 2, chance: 0.4 } }),
  ],
  pattern: [0, 1, 0, 2, 3],
}
export const waves: Kind[][] = [[slime, slime, slime], [bat, golem, bat], [wyrm]]

export interface Item { skill: Skill; count: number }
export const items: Item[] = [
  { count: 4, skill: { name: 'Potion', target: 'ally', kind: 'heal', power: 90, effect: 'heal', hint: 'Restores 90 HP.' } },
  { count: 2, skill: { name: 'Tonic', target: 'ally', kind: 'mana', power: 40, effect: 'holy', hint: 'Restores 40 MP.' } },
  { count: 2, skill: { name: 'Ember Feather', target: 'fallen', kind: 'revive', power: 0.5, effect: 'heal', hint: 'Revives a fallen ally.' } },
]
