import type { EquipId } from './home'
import type { ItemId } from './items'

export type GuildId = 'junkers' | 'engineers' | 'stillhouse' | 'whitedoor' | 'hammerhall' | 'needlerow' | 'greenway' | 'watch' | 'ledger' | 'appraisers'
/** What the hands have to do for it. */
export type Work = 'wiring' | 'dismantling' | 'still' | 'scale' | 'anvil' | 'needle' | 'pans'
export interface Guild {
  name: string; trade: string; color: `#${string}`
  /** Who stands at the door. */
  keeper: string
  about: string
  /** What a level brings, apart from recipes. */
  brings: string
  fee: number; lesson: number
  work: Work | null
}

export const GUILDS: Record<GuildId, Guild> = {
  junkers: {
    name: 'Junkers Guild', trade: 'Salvage', color: '#c98f3f', keeper: 'Old Bess', fee: 25, lesson: 14, work: 'dismantling',
    about: 'They take the old world apart, one screw at a time, and sell it by weight.', brings: 'Rusty screws hold longer before they break, and you sometimes find one part more.',
  },
  engineers: {
    name: 'Engineers Guild', trade: 'Electronics', color: '#4fa3b8', keeper: 'Ohm', fee: 45, lesson: 22, work: 'wiring',
    about: 'The lights are on because of them, and they will tell you so.', brings: 'Boards with fewer wires for the same thing.',
  },
  stillhouse: {
    name: 'The Stillhouse', trade: 'Chemistry', color: '#a9b84a', keeper: 'Madame Fug', fee: 40, lesson: 20, work: 'still',
    about: 'Soap, fuel, filters and moonshine, all out of the same copper pipe.', brings: 'The still forgives you more.',
  },
  whitedoor: {
    name: 'The White Door', trade: 'Medicine', color: '#d8d4c8', keeper: 'Sister Vale', fee: 45, lesson: 22, work: 'scale',
    about: 'Four beds, two doctors, and a door that is never locked.', brings: 'A steadier hand at the scale, and your own wounds heal faster.',
  },
  hammerhall: {
    name: 'Hammerhall', trade: 'Metalwork', color: '#c4573a', keeper: 'Torben', fee: 40, lesson: 20, work: 'anvil',
    about: 'A forge in a baggage car. You hear them before you see them.', brings: 'The iron stays hot for longer.',
  },
  needlerow: {
    name: 'Needle Row', trade: 'Sewing', color: '#b0628f', keeper: 'The twins', fee: 35, lesson: 18, work: 'needle',
    about: 'Coats, boots, masks and suits. If it has a seam, it is theirs.', brings: 'You may stray further from the line.',
  },
  greenway: {
    name: 'The Greenway', trade: 'Growing and cooking', color: '#5f9a5a', keeper: 'Pim', fee: 25, lesson: 14, work: 'pans',
    about: 'Mushroom beds along the dead track. The only place that smells good.', brings: 'One more mushroom bed of your own for each level.',
  },
  watch: {
    name: 'Surface Watch', trade: 'Scouting', color: '#7f8fa6', keeper: 'Captain Ruiz', fee: 35, lesson: 20, work: null,
    about: 'They guard the gate, and know what is behind it.', brings: 'Your air lasts longer, you carry more, and people go up for you for less.',
  },
  ledger: {
    name: 'The Ledger', trade: 'Trading', color: '#d9b65a', keeper: 'Mr. Penny', fee: 30, lesson: 18, work: null,
    about: 'Merchants who write everything down. Also about you.', brings: 'People settle for less, and you may look closer without annoying anyone.',
  },
  appraisers: {
    name: 'The Appraisers', trade: 'Appraisal', color: '#9d8bd0', keeper: 'Lady Loupe', fee: 40, lesson: 20, work: null,
    about: 'Chalk sold as medicine, brass sold as gold. They see it, and now you can.', brings: 'You get a monocle, which grows with your skill. People pay you to look at their things.',
  },
}
export const ALL_GUILDS = Object.keys(GUILDS) as GuildId[]

export interface Recipe {
  guild: GuildId; makes: ItemId; n: number
  /** Skill that it takes. */
  level: number
  /** In hours at the bench. */
  hours: number
  /** For learning it. */
  price: number
  needs: Partial<Record<ItemId, number>>
  /** The equipment that it takes. In most of it, the work then stays until tomorrow. */
  on?: EquipId
}
const recipe = (guild: GuildId, level: number, makes: ItemId, n: number, needs: Recipe['needs'], price: number, hours = 1, on?: EquipId): Recipe => ({ guild, level, makes, n, needs, price, hours, on })
export const RECIPES = {
  boil: recipe('stillhouse', 0, 'water', 2, { dirty: 2, charcoal: 1 }, 0),
  soap: recipe('stillhouse', 1, 'soap', 3, { oil: 1, salts: 1 }, 18),
  oil: recipe('stillhouse', 1, 'oil', 2, { rubber: 2, bottle: 1 }, 18),
  shine: recipe('stillhouse', 1, 'shine', 2, { mushrooms: 2, spirit: 1, bottle: 1 }, 26, 1, 'vat'),
  flare: recipe('stillhouse', 2, 'flare', 3, { salts: 1, spirit: 1, scrap: 1 }, 30),
  filter: recipe('stillhouse', 2, 'filter', 2, { charcoal: 2, cloth: 1, scrap: 1 }, 35),
  ceramic: recipe('stillhouse', 4, 'ceramic', 1, { charcoal: 4, salts: 3, filter: 2 }, 90, 2, 'kiln'),

  picks: recipe('junkers', 1, 'picks', 1, { scrap: 1, wire: 1 }, 20),
  pack: recipe('junkers', 2, 'pack', 1, { cell: 3, wire: 1, rubber: 1 }, 30),

  torch: recipe('engineers', 1, 'torch', 1, { bulb: 1, cell: 1, wire: 1, scrap: 1 }, 25),
  alarm: recipe('engineers', 2, 'alarm', 1, { circuit: 1, cell: 1, wire: 2 }, 40),
  radio: recipe('engineers', 3, 'radio', 1, { circuit: 2, wire: 2, cell: 1 }, 55, 2),
  geiger: recipe('engineers', 3, 'geiger', 1, { circuit: 2, bulb: 1, cell: 2, wire: 1 }, 65, 2),
  controller: recipe('engineers', 4, 'controller', 1, { circuit: 4, wire: 4, cell: 4, bulb: 2 }, 100, 2, 'testbench'),

  bandage: recipe('whitedoor', 0, 'bandage', 2, { cloth: 1, spirit: 1 }, 0),
  painkiller: recipe('whitedoor', 1, 'painkiller', 2, { herbs: 2, spirit: 1 }, 25),
  radtabs: recipe('whitedoor', 2, 'radtabs', 2, { salts: 2, charcoal: 1, herbs: 1 }, 40),
  antibiotic: recipe('whitedoor', 3, 'antibiotic', 2, { mold: 3, spirit: 1, bottle: 1 }, 60, 1, 'culture'),
  stim: recipe('whitedoor', 3, 'stim', 1, { herbs: 1, salts: 1, painkiller: 1 }, 55),

  pot: recipe('hammerhall', 1, 'pot', 1, { scrap: 3 }, 20),
  knife: recipe('hammerhall', 1, 'knife', 1, { scrap: 2, leather: 1 }, 24),
  crowbar: recipe('hammerhall', 2, 'crowbar', 1, { scrap: 4 }, 30),
  crossbow: recipe('hammerhall', 3, 'crossbow', 1, { scrap: 4, wire: 2, leather: 1 }, 55, 2),
  vest: recipe('hammerhall', 3, 'vest', 1, { scrap: 6, leather: 2 }, 65, 2),
  rotor: recipe('hammerhall', 4, 'rotor', 1, { scrap: 9, rubber: 3, oil: 2 }, 95, 2, 'kiln'),

  bag: recipe('needlerow', 1, 'bag', 1, { cloth: 3, leather: 1, thread: 1 }, 28),
  coat: recipe('needlerow', 1, 'coat', 1, { cloth: 4, thread: 1 }, 28),
  boots: recipe('needlerow', 2, 'boots', 1, { leather: 2, rubber: 1, thread: 1 }, 32, 1, 'press'),
  mask: recipe('needlerow', 2, 'mask', 1, { rubber: 2, leather: 1, filter: 1, thread: 1 }, 42, 1, 'press'),
  suit: recipe('needlerow', 4, 'suit', 1, { rubber: 5, cloth: 3, scrap: 2, thread: 3 }, 85, 2, 'press'),

  stew: recipe('greenway', 1, 'stew', 2, { mushrooms: 2, meat: 1, water: 1 }, 15),
  jerky: recipe('greenway', 1, 'jerky', 2, { meat: 2, charcoal: 1 }, 15, 1, 'smoker'),
  tea: recipe('greenway', 2, 'tea', 3, { herbs: 1, water: 2 }, 22),
} satisfies Record<string, Recipe>
export type RecipeId = keyof typeof RECIPES
export const recipeOf = (id: RecipeId): Recipe => RECIPES[id]
export const ALL_RECIPES = Object.keys(RECIPES) as RecipeId[]
export const needsOf = (id: RecipeId): [ItemId, number][] => Object.entries(recipeOf(id).needs) as [ItemId, number][]

/** Practice that each level takes. */
export const LEVELS = [0, 30, 80, 160, 280, 450]
export const TITLES = ['Stranger', 'Beginner', 'Helper', 'Journeyman', 'Expert', 'Master']
