/** What things are good for. People want kinds of things, not only single ones. */
export type Tag = 'metal' | 'electric' | 'cloth' | 'chemical' | 'food' | 'water' | 'medicine' | 'weapon' | 'gear' | 'warm' | 'luxury' | 'junk' | 'pump' | 'illegal' | 'drink'
export interface Item {
  name: string; many?: string
  /** In chits, the ration stamps of the station. */
  value: number
  weight: number
  tags: readonly Tag[]
  about: string
  /** What is inside, for the junk that can be taken apart. */
  parts?: readonly ItemId[]
}
const item = (name: string, value: number, weight: number, tags: Tag[], about: string, more: { many?: string; parts?: readonly string[] } = {}) => ({ name, value, weight, tags, about, ...more })

const list = {
  // What other things are made of.
  scrap: item('Scrap metal', 3, 2, ['metal'], 'Bent, but it is steel.', { many: 'Scrap metal' }),
  wire: item('Copper wire', 4, 1, ['electric', 'metal'], 'A handful, pulled out of a wall.', { many: 'Copper wire' }),
  circuit: item('Circuit board', 9, 1, ['electric'], 'Green, dusty, and mostly alive.'),
  cell: item('Battery cell', 6, 1, ['electric'], 'Holds a charge, if you ask nicely.'),
  bulb: item('Bulb', 4, 1, ['electric'], 'Unbroken. A small wonder.'),
  cloth: item('Cloth', 4, 1, ['cloth'], 'Was a curtain once.', { many: 'Cloth' }),
  leather: item('Leather', 8, 1, ['cloth'], 'From a car seat.', { many: 'Leather' }),
  thread: item('Thread', 3, 1, ['cloth'], 'Waxed, and strong.', { many: 'Thread' }),
  rubber: item('Rubber', 4, 1, ['chemical'], 'Cut from a tire.', { many: 'Rubber' }),
  bottle: item('Empty bottle', 3, 1, ['junk'], 'Everything needs a bottle.'),
  charcoal: item('Charcoal', 3, 1, ['chemical'], 'Takes the bad things out of water and air.', { many: 'Charcoal' }),
  salts: item('Chemicals', 7, 1, ['chemical'], 'The label is gone. The smell is not.', { many: 'Chemicals' }),
  spirit: item('Raw spirit', 8, 1, ['chemical'], 'Burns, cleans, and blinds.', { many: 'Raw spirit' }),
  herbs: item('Tunnel herbs', 5, 1, ['medicine'], 'They grow where the pipes drip.', { many: 'Tunnel herbs' }),
  mold: item('Blue mold', 6, 1, ['medicine'], 'The good kind. Probably.', { many: 'Blue mold' }),
  // Food and water.
  dirty: item('Dirty water', 2, 2, ['water'], 'Boil it. Then boil it again.', { many: 'Dirty water' }),
  water: item('Clean water', 6, 2, ['water', 'drink'], 'You can see through it.', { many: 'Clean water' }),
  mushrooms: item('Mushrooms', 4, 1, ['food'], 'Grey, chewy, and alive in the dark.', { many: 'Mushrooms' }),
  meat: item('Tunnel meat', 5, 1, ['food'], 'Do not ask.', { many: 'Tunnel meat' }),
  can: item('Canned food', 9, 1, ['food'], 'Older than most customers.', { many: 'Canned food' }),
  stew: item('Mushroom stew', 13, 1, ['food'], 'Hot, and there is salt in it.', { many: 'Mushroom stew' }),
  jerky: item('Smoked meat', 11, 1, ['food'], 'Keeps for years. Chews like it, too.', { many: 'Smoked meat' }),
  tea: item('Herb tea', 9, 1, ['food', 'luxury', 'drink'], 'Tastes of a garden nobody remembers.', { many: 'Herb tea' }),
  fat: item('Cooking fat', 5, 1, ['food'], 'White, heavy, and good for everything.', { many: 'Cooking fat' }),
  cola: item('Cola', 14, 1, ['luxury', 'drink'], 'Flat for 23 years. Still sweet.', { many: 'Colas' }),
  // Medicine.
  bandage: item('Bandage', 9, 1, ['medicine'], 'Boiled, dried, rolled.'),
  painkiller: item('Painkillers', 14, 1, ['medicine'], 'For teeth, bones and memories.', { many: 'Painkillers' }),
  antibiotic: item('Antibiotics', 30, 1, ['medicine'], 'Worth more than a gun in fever season.', { many: 'Antibiotics' }),
  radtabs: item('Rad tablets', 22, 1, ['medicine'], 'They push the glow back out of you.', { many: 'Rad tablets' }),
  stim: item('Stim shot', 34, 1, ['medicine'], 'Gets you up. Do not plan to sleep.'),
  // Gear.
  torch: item('Torch', 24, 1, ['electric', 'gear'], 'You see more, and find more, up there.', { many: 'Torches' }),
  pack: item('Battery pack', 29, 2, ['electric'], 'Six cells and a prayer.'),
  alarm: item('Trip alarm', 38, 2, ['electric', 'gear'], 'Screams when somebody comes.'),
  radio: item('Radio', 50, 2, ['electric', 'luxury'], 'Mostly noise. Sometimes a voice.'),
  geiger: item('Geiger counter', 62, 1, ['electric', 'gear'], 'Shows where the ground is hot.'),
  knife: item('Knife', 19, 1, ['metal', 'weapon'], 'For bread, rope, and arguments.', { many: 'Knives' }),
  pot: item('Cooking pot', 15, 2, ['metal'], 'No holes. That is the whole trick.'),
  crowbar: item('Crowbar', 24, 2, ['metal', 'gear'], 'Every door is a door.'),
  crossbow: item('Crossbow', 58, 3, ['weapon'], 'Quiet, and the bolts come back.'),
  vest: item('Plate vest', 72, 4, ['metal', 'gear'], 'Road signs, mostly. It holds.'),
  picks: item('Lock picks', 18, 1, ['metal', 'gear'], 'For doors that you want to close again.', { many: 'Lock picks' }),
  bag: item('Backpack', 36, 1, ['cloth', 'gear'], 'Carry more, come home richer.'),
  boots: item('Boots', 30, 2, ['cloth', 'warm'], 'Whole soles. People stare.', { many: 'Boots' }),
  coat: item('Lined coat', 32, 2, ['cloth', 'warm'], 'Two coats, really.'),
  mask: item('Gas mask', 42, 1, ['gear'], 'Your air lasts longer behind it.'),
  suit: item('Rad suit', 95, 3, ['gear', 'cloth'], 'Rubber, lead tape, and faith.'),
  filter: item('Mask filter', 15, 1, ['chemical', 'gear'], 'Another while of breathing.'),
  flare: item('Flare', 11, 1, ['chemical', 'gear'], 'What lives up there hates it.'),
  // For the soul.
  soap: item('Soap', 9, 1, ['chemical', 'luxury'], 'You forget how much you missed it.', { many: 'Soap' }),
  shine: item('Moonshine', 18, 1, ['luxury', 'chemical', 'drink'], 'The Stillhouse says it is medicine.', { many: 'Moonshine' }),
  oil: item('Lamp oil', 11, 1, ['chemical'], 'A week of light.', { many: 'Lamp oil' }),
  smokes: item('Cigarettes', 11, 1, ['luxury'], 'Dry as the day they were rolled.', { many: 'Cigarettes' }),
  book: item('Book', 9, 1, ['luxury'], 'Half of a love story. Which half?'),
  cards: item('Deck of cards', 8, 1, ['luxury'], '51 of them.', { many: 'Decks of cards' }),
  record: item('Record', 15, 1, ['luxury'], 'Somebody still has a player.'),
  toy: item('Toy train', 10, 1, ['luxury'], 'It once had a station too.'),
  ring: item('Gold ring', 28, 1, ['luxury', 'metal'], 'With a date inside.'),
  // Not allowed in the station.
  pistol: item('Pistol', 78, 2, ['weapon', 'illegal'], 'Only the Wardens may have one. Four bullets.'),
  dust: item('Glow dust', 24, 1, ['luxury', 'illegal'], 'Makes the dark bearable, and then unbearable.', { many: 'Glow dust' }),
  stamps: item('Forged stamps', 17, 1, ['luxury', 'illegal'], 'Better printed than the real ones.', { many: 'Forged stamps' }),
  // To be taken apart.
  oldradio: item('Dead radio', 10, 2, ['junk', 'electric'], 'Something in there still works.', { parts: ['circuit', 'wire', 'circuit', 'bulb', 'scrap'] }),
  toaster: item('Toaster', 7, 2, ['junk', 'metal'], 'There is no bread to miss it.', { parts: ['wire', 'scrap', 'scrap', 'wire'] }),
  clock: item('Wall clock', 8, 1, ['junk', 'electric'], 'Stopped at 8:14, like all of them.', { parts: ['cell', 'scrap', 'circuit', 'wire'] }),
  accu: item('Car battery', 15, 4, ['junk', 'electric'], 'Heavy with lead and acid.', { many: 'Car batteries', parts: ['cell', 'cell', 'salts', 'scrap', 'cell'] }),
  case: item('Old suitcase', 9, 2, ['junk', 'cloth'], 'Packed for a holiday.', { parts: ['leather', 'cloth', 'thread', 'scrap'] }),
  machine: item('Sewing machine', 17, 4, ['junk', 'metal'], 'Rusted through, but look at the gears.', { parts: ['scrap', 'thread', 'scrap', 'wire', 'thread', 'scrap'] }),
  // The three that the station needs.
  controller: item('Pump controller', 185, 2, ['pump', 'electric'], 'Tells the pump when to breathe.'),
  ceramic: item('Ceramic filter', 165, 3, ['pump', 'chemical'], 'Keeps the river out of the water.'),
  rotor: item('Pump rotor', 175, 4, ['pump', 'metal'], 'Balanced to the width of a hair.'),
}

/** Food that can go through the fryer or the freeze-dryer, and is then something else. */
export const FOODS = ['mushrooms', 'meat', 'can', 'stew'] as const
export type Food = (typeof FOODS)[number]
export type Way = 'fried' | 'dried'
export type ItemId = keyof typeof list | `${Way}_${Food}`
export const processed = (food: Food, way: Way): ItemId => `${way}_${food}`
/** What it was made from. */
export const madeOf = (id: ItemId): { food: Food; way: Way } | null => { const [way, food] = id.split('_'); return food ? { food: food as Food, way: way as Way } : null }
for (const food of FOODS) {
  const { name, value, tags } = list[food], plain = name.toLowerCase()
  Object.assign(list, {
    [processed(food, 'fried')]: item(`Fried ${plain}`, Math.round(value * 1.5 + 3), 1, [...tags], 'It crunches. Nothing down here crunches.', { many: `Fried ${plain}` }),
    [processed(food, 'dried')]: item(`Freeze-dried ${plain}`, Math.round(value * 1.6 + 4), 0.3, [...tags, 'gear'], 'Weighs nothing. Travelers love it.', { many: `Freeze-dried ${plain}` }),
  })
}
export const ITEMS = list as unknown as Record<ItemId, Item>
export const ALL_ITEMS = Object.keys(list) as ItemId[]
export const PUMP: readonly ItemId[] = ['controller', 'ceramic', 'rotor']

/** What is worth imitating. */
const FAKES: readonly string[] = ['painkiller', 'antibiotic', 'radtabs', 'stim', 'water', 'cola', 'shine', 'tea', 'smokes', 'ring', 'record', 'can', 'filter', 'soap', 'dust', 'pistol']
export const canBeFake = (id: ItemId): boolean => FAKES.includes(id)
/** What an imitation is worth, for those who know. */
export const FAKE_WORTH = 0.15
export const illegal = (id: ItemId): boolean => ITEMS[id].tags.includes('illegal')

/** How good a piece is. */
export type Quality = 0 | 1 | 2
export const QUALITY = ['worn', 'good', 'fine'] as const
const WORTH = [0.5, 1, 1.5]
export const worth = (id: ItemId, q: Quality = 1): number => ITEMS[id].value * WORTH[q]
export const nameOf = (id: ItemId, n = 1): string => (n === 1 ? ITEMS[id].name : ITEMS[id].many ?? `${ITEMS[id].name}s`)
/** "3 bandages", "a knife" */
export function count(id: ItemId, n: number): string {
  const name = nameOf(id, n).toLowerCase()
  return n === 1 ? (ITEMS[id].many === ITEMS[id].name ? name : `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}`) : `${n} ${name}`
}
const BY_TAG = new Map<Tag, ItemId[]>()
for (const id of ALL_ITEMS) for (const tag of ITEMS[id].tags) BY_TAG.set(tag, [...(BY_TAG.get(tag) ?? []), id])
export const withTag = (tag: Tag): readonly ItemId[] => BY_TAG.get(tag)!
/** From cheapest: what can be eaten and drunk, and how much it helps beyond the hunger. */
export const MEALS: readonly [ItemId, number][] = [['mushrooms', 0], ['meat', 0], ['can', 2], ['jerky', 3], ['stew', 6], ...FOODS.flatMap((f): [ItemId, number][] => [[processed(f, 'fried'), f === 'stew' ? 9 : 5], [processed(f, 'dried'), f === 'stew' ? 6 : 2]])]
export const DRINKS: readonly [ItemId, number][] = [['dirty', -9], ['water', 0], ['tea', 4], ['cola', 5]]
