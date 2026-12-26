import type { ItemId, Tag } from './items'

/** Somebody who comes to the counter. */
export interface Kind {
  name: string
  wants: readonly Tag[]; brings: readonly Tag[]
  chits: [number, number]
  patience: number
  /** How much more they want to get than they give. */
  greed: number
  /** How often a piece is worse than they say. */
  tricks: number
  /** Buys and sells what is stolen or forbidden, and asks nothing. */
  shady?: boolean
  hello: readonly string[]
  /** When you talk to them. */
  chat: readonly string[]
  look: { skin?: number; coat: string; head: 'hood' | 'cap' | 'helmet' | 'scarf' | 'hair' | 'bald' | 'mask' | 'veil' | 'hat'; small?: boolean; extra?: 'beard' | 'goggles' | 'bandage' | 'apron' | 'badge' | 'pipe' }
}
export const KINDS = {
  scavver: {
    name: 'Scavver', shady: true, wants: ['food', 'water', 'gear'], brings: ['junk', 'metal', 'electric'], chits: [0, 14], patience: 4, greed: 0.12, tricks: 0.15,
    hello: ['Fresh from the top. Do not touch that one yet, it is still warm.', 'I crawled two days for this. Be nice.', 'You buy junk? Good. I am mostly junk.'],
    chat: ['The school still has books. And dogs.', 'Wear a mask in the Garage. It is the fumes.', 'I found a whole wall of wire in the substation. Could not carry it.'],
    look: { coat: '#7a5f43', head: 'hood', extra: 'goggles' },
  },
  mother: {
    name: 'Mother', wants: ['food', 'medicine', 'warm'], brings: ['cloth', 'luxury'], chits: [4, 20], patience: 5, greed: 0.05, tricks: 0,
    hello: ['Do you have anything for a cough? He is only four.', 'My husband says you are honest. Are you?', 'I sewed this myself. It is worth something, no?'],
    chat: ['The little ones get the water first. There is less of it each week.', 'If that pump stops, we will have to walk. All of us.', 'He asks what the sun looks like. I said: like your lamp, but rude.'],
    look: { coat: '#8c5a5f', head: 'scarf' },
  },
  guard: {
    name: 'Guard', wants: ['weapon', 'luxury', 'warm'], brings: ['gear', 'food'], chits: [12, 40], patience: 4, greed: 0.15, tricks: 0.05,
    hello: ['Quick, my shift starts at the bell.', 'Nothing illegal back there, is it?', 'Cold at the gate. Very cold.'],
    chat: ['Something big sleeps in the hospital. We leave it alone.', 'Captain Ruiz takes anyone who can walk and shut up.', 'Two went up on Monday. One came down.'],
    look: { coat: '#55606b', head: 'helmet', extra: 'badge' },
  },
  medic: {
    name: 'Medic', wants: ['medicine', 'chemical'], brings: ['medicine', 'chemical', 'cloth'], chits: [10, 35], patience: 4, greed: 0.05, tricks: 0,
    hello: ['The White Door is out of everything again.', 'Clean cloth. Spirit. Anything.', 'You look pale. We all look pale.'],
    chat: ['The pharmacy was never really emptied. The door just does not open.', 'Rad tablets work. Do not take them for fun.', 'Blue mold is not rubbish. Never throw it away.'],
    look: { coat: '#cfcabd', head: 'hair', extra: 'apron' },
  },
  glowling: {
    name: 'Glow Child', shady: true, wants: ['luxury', 'electric'], brings: ['chemical', 'metal', 'luxury'], chits: [0, 8], patience: 3, greed: -0.1, tricks: 0.1,
    hello: ['The light forgives you, trader.', 'I see your bones. They are nice bones.', 'We trade what the glow has blessed.'],
    chat: ['The waterworks sing at night. Bring something that counts the light.', 'You fear the green rain. We drink it.', 'Everything ends its half life. Even prices.'],
    look: { coat: '#5c6b3a', head: 'veil', skin: 3 },
  },
  kid: {
    name: 'Tunnel kid', shady: true, wants: ['luxury', 'food'], brings: ['junk', 'food'], chits: [0, 5], patience: 3, greed: -0.15, tricks: 0.1,
    hello: ['I can reach places that you cannot. So this is rare.', 'Is it true that you were outside?', 'I found it. Finding is not stealing.'],
    chat: ['There is a hole behind the department store. I fit through it.', 'My sister counts the drips of the pump. There are fewer now.', 'If you ever have a toy train, call me first.'],
    look: { coat: '#a87a3a', head: 'cap', small: true },
  },
  gambler: {
    name: 'Gambler', shady: true, wants: ['luxury'], brings: ['luxury', 'gear', 'weapon'], chits: [5, 60], patience: 3, greed: 0.2, tricks: 0.4,
    hello: ['Friend! My favorite shop. My only shop.', 'This? Belonged to a general. Feel the weight.', 'I am having a lucky week. Let us not talk about last week.'],
    chat: ['Look twice at what I sell. I tell you because I like you.', 'Mr. Penny pays for lessons in lying. No, he teaches them.', 'Half of this station owes me. The other half is you.'],
    look: { coat: '#6a3f5c', head: 'hat', extra: 'pipe' },
  },
  machinist: {
    name: 'Machinist', wants: ['electric', 'metal'], brings: ['electric', 'metal', 'chemical'], chits: [8, 30], patience: 4, greed: 0.1, tricks: 0.02,
    hello: ['Wire. Boards. Cells. In that order.', 'The pump ate another fuse. I need parts.', 'Do you hear that? That should not sound like that.'],
    chat: ['Three things keep that pump alive: a controller, a ceramic filter, and the rotor. All three are dying.', 'The substation is full of boards. And of current. Mind the current.', 'Ohm would teach a chair to solder, if it paid.'],
    look: { coat: '#3f6470', head: 'cap', extra: 'goggles' },
  },
  cook: {
    name: 'Cook', wants: ['food', 'water', 'metal'], brings: ['food', 'luxury'], chits: [8, 26], patience: 4, greed: 0.1, tricks: 0.05,
    hello: ['Tell me you have a pot. Mine has a window now.', 'Meat, mushrooms, anything that holds still.', 'The queue is already longer than the soup.'],
    chat: ['Salt it, smoke it, or eat it today.', 'Pim gives you a bed of mushrooms if you ask the right way. The right way is money.', 'Never eat what glows. Unless there is a sauce.'],
    look: { coat: '#9a8a6a', head: 'bald', extra: 'apron' },
  },
  smuggler: {
    name: 'Smuggler', shady: true, wants: ['medicine', 'weapon', 'luxury'], brings: ['weapon', 'gear', 'medicine', 'electric'], chits: [15, 70], patience: 3, greed: 0.25, tricks: 0.2,
    hello: ['You did not see me. How much?', 'It fell off a train. We are at a station. It happens.', 'Low voice. The Ledger has ears.'],
    chat: ['There is another station, nine stops east. They have salt, and no doctor.', 'When the storm comes, prices go up. I only say.', 'I sold the council its own flour once.'],
    look: { coat: '#3a3d4a', head: 'mask' },
  },
  veteran: {
    name: 'Veteran', wants: ['medicine', 'luxury', 'warm'], brings: ['weapon', 'metal', 'luxury'], chits: [4, 24], patience: 5, greed: 0, tricks: 0,
    hello: ['Slowly, my ears are not what they were.', 'I remember when this was a ticket booth. I bought a ticket here.', 'The knee says: rain. The knee is never wrong.'],
    chat: ['I drove the last train in. Nobody asked for a ticket.', 'Pay your fee, or the council gets ideas. I was the council.', 'A good knife is a short prayer.'],
    look: { coat: '#6b6a52', head: 'hat', extra: 'beard' },
  },
} satisfies Record<string, Kind>
export type KindId = keyof typeof KINDS
export const kindOf = (id: KindId): Kind => KINDS[id]
export const ALL_KINDS = Object.keys(KINDS) as KindId[]

export const NAMES = ['Ada', 'Bruno', 'Cato', 'Dara', 'Edda', 'Fitch', 'Gus', 'Hanna', 'Ilya', 'Juno', 'Kess', 'Lotte', 'Milo', 'Nadia', 'Otis', 'Petra', 'Quill', 'Rosa', 'Sable', 'Tove', 'Ugo', 'Vera', 'Wim', 'Xenia', 'Yuri', 'Zora', 'Anselm', 'Birdie', 'Corvo', 'Doyle', 'Esther', 'Flint']

/** What is going on in the station today. */
export interface News { title: string; about: string; prices?: Partial<Record<Tag, number>>; guests?: number; storm?: boolean; raid?: boolean; /** New sick people. */ ill?: number; only?: KindId }
export const NEWS = {
  quiet: { title: 'A quiet day', about: 'Only the pump, coughing.' },
  fever: { title: 'Fever in the station', about: 'Coughs all along the platform. Everyone asks for medicine.', prices: { medicine: 1.5 }, only: 'mother', ill: 12 },
  cold: { title: 'Cold air from the tunnels', about: 'The heaters have given up. Warm things sell.', prices: { warm: 1.6, chemical: 1.15 }, ill: 5 },
  storm: { title: 'Radiation storm', about: 'The gate stays shut. Nobody goes up, and nobody comes down.', prices: { gear: 0.85, medicine: 1.25 }, storm: true },
  market: { title: 'Market day', about: 'People from the side tunnels are here, with full bags.', guests: 2 },
  shortage: { title: 'Short rations', about: 'The council has cut the soup. Food is worth more.', prices: { food: 1.5, water: 1.4 } },
  dark: { title: 'The lights are out', about: 'The engineers buy everything with a plug.', prices: { electric: 1.35 }, only: 'machinist' },
  feast: { title: 'Founders\' night', about: 'Tonight there is music. Today everyone wants to look good, and drink.', prices: { luxury: 1.5 }, guests: 1 },
  raiders: { title: 'Raiders near the gate', about: 'The Watch buys weapons, and asks no questions.', prices: { weapon: 1.6, gear: 1.15 }, only: 'guard' },
  sweep: { title: 'The Wardens are searching', about: 'Somebody robbed the council store. Every bag is opened today.', raid: true, only: 'guard' },
} satisfies Record<string, News>
export type NewsId = keyof typeof NEWS
export const newsOf = (id: NewsId): News => NEWS[id]

/** People that go up for you. */
export interface Trait { name: string; about: string; luck: number; care: number; load: number; wage: number }
export const TRAITS = {
  careful: { name: 'careful', about: 'comes back', luck: -1, care: 2, load: 0, wage: 2 },
  greedy: { name: 'greedy', about: 'finds more, and keeps some', luck: 2, care: 0, load: 0, wage: -2 },
  strong: { name: 'strong', about: 'carries twice as much', luck: 0, care: 0, load: 3, wage: 3 },
  green: { name: 'new to it', about: 'cheap, and scared', luck: -1, care: -2, load: 0, wage: -6 },
  sharp: { name: 'sharp-eyed', about: 'finds the good things', luck: 3, care: 0, load: -1, wage: 5 },
  lucky: { name: 'lucky', about: 'nobody knows why', luck: 1, care: 1, load: 0, wage: 4 },
} satisfies Record<string, Trait>
export type TraitId = keyof typeof TRAITS

export const START: readonly [ItemId, number][] = [['can', 3], ['water', 3], ['dirty', 3], ['charcoal', 2], ['scrap', 3], ['cloth', 3], ['spirit', 1], ['toaster', 1], ['oldradio', 1], ['cards', 1], ['book', 1], ['knife', 1], ['filter', 1]]
