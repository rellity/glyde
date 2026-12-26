import type { ItemId } from './items'

export type PlaceId = 'kettle' | 'school' | 'garage' | 'store' | 'pharmacy' | 'substation' | 'hospital' | 'waterworks'
export type Menace = 'dogs' | 'raider' | 'stranger' | 'floor' | 'cache'
export interface Site {
  name: string; about: string
  /** There and back. */
  hours: number
  /** 0 to 1. */
  danger: number; rads: number
  rooms: [columns: number, floors: number]
  /** What lies around, the more often the more likely. */
  loot: readonly ItemId[]
  /** One of these is somewhere, behind a lock. */
  prize: readonly ItemId[]
  menaces: readonly Menace[]
  /** Skill as a scout from which it is on the map. */
  level: number
  wall: `#${string}`; back: `#${string}`
  /** Where it is on the map, from 0 to 1. */
  at: [number, number]
}
export const SITES: Record<PlaceId, Site> = {
  kettle: {
    name: 'Kettle Street', about: 'The houses above the station. Picked over, but close.', hours: 3, danger: 0.12, rads: 0.15, rooms: [3, 2], level: 0,
    loot: ['scrap', 'cloth', 'fat', 'bottle', 'toaster', 'clock', 'book', 'can', 'dirty', 'thread', 'case', 'charcoal', 'bulb'], prize: ['ring', 'record', 'boots', 'knife'], menaces: ['stranger', 'floor'], wall: '#8a6a52', back: '#4a3b38', at: [0.42, 0.62],
  },
  school: {
    name: 'Elm School', about: 'Chairs still on the tables. A pack of dogs learns here now.', hours: 4, danger: 0.3, rads: 0.15, rooms: [4, 2], level: 0,
    loot: ['book', 'book', 'cloth', 'toy', 'cards', 'bulb', 'charcoal', 'scrap', 'bandage', 'clock', 'cola', 'dirty', 'wire', 'mold', 'case'], prize: ['radio', 'bag', 'torch', 'smokes'], menaces: ['dogs', 'cache', 'floor'], wall: '#7d8a62', back: '#3c4438', at: [0.2, 0.42],
  },
  garage: {
    name: 'Voss Garage', about: 'Oil, rubber and steel. Bad air.', hours: 4, danger: 0.28, rads: 0.25, rooms: [4, 2], level: 0,
    loot: ['scrap', 'scrap', 'rubber', 'rubber', 'accu', 'oil', 'wire', 'leather', 'salts', 'spirit', 'bottle', 'cell'], prize: ['crowbar', 'pack', 'mask', 'picks'], menaces: ['raider', 'dogs', 'cache'], wall: '#7a5a4a', back: '#38302e', at: [0.68, 0.7],
  },
  store: {
    name: 'Grand Department Store', about: 'Four floors of things that nobody needed.', hours: 5, danger: 0.35, rads: 0.3, rooms: [5, 3], level: 1,
    loot: ['cloth', 'leather', 'thread', 'case', 'soap', 'smokes', 'toaster', 'machine', 'record', 'oldradio', 'cards', 'toy', 'can', 'bulb', 'cola', 'fat'], prize: ['coat', 'boots', 'ring', 'bag', 'radio'], menaces: ['stranger', 'raider', 'floor', 'cache'], wall: '#8f6d7a', back: '#40323c', at: [0.55, 0.36],
  },
  pharmacy: {
    name: 'Corner Pharmacy', about: 'Small, dark, and locked for a reason.', hours: 4, danger: 0.4, rads: 0.3, rooms: [3, 2], level: 1,
    loot: ['bandage', 'salts', 'spirit', 'herbs', 'mold', 'bottle', 'painkiller', 'soap', 'cloth', 'salts', 'charcoal', 'filter'], prize: ['antibiotic', 'radtabs', 'stim', 'antibiotic'], menaces: ['stranger', 'raider', 'cache'], wall: '#8fa39a', back: '#38423f', at: [0.32, 0.28],
  },
  substation: {
    name: 'Substation 9', about: 'Copper by the meter. Some of it still hums.', hours: 5, danger: 0.4, rads: 0.4, rooms: [4, 3], level: 2,
    loot: ['wire', 'wire', 'circuit', 'circuit', 'cell', 'accu', 'bulb', 'oldradio', 'scrap', 'rubber', 'wire'], prize: ['geiger', 'pack', 'alarm', 'torch'], menaces: ['raider', 'floor', 'cache'], wall: '#6d7c8a', back: '#2f363e', at: [0.82, 0.44],
  },
  hospital: {
    name: 'St. Agnes Hospital', about: 'The best medicine in the city, and what guards it.', hours: 6, danger: 0.6, rads: 0.55, rooms: [5, 3], level: 3,
    loot: ['bandage', 'painkiller', 'mold', 'salts', 'spirit', 'cloth', 'antibiotic', 'radtabs', 'circuit', 'soap', 'bottle', 'filter'], prize: ['stim', 'antibiotic', 'suit', 'geiger'], menaces: ['dogs', 'dogs', 'raider', 'stranger'], wall: '#a3a8a0', back: '#3a4044', at: [0.12, 0.16],
  },
  waterworks: {
    name: 'The Waterworks', about: 'Hot enough to hum. The same pump as ours stands in there.', hours: 7, danger: 0.65, rads: 0.85, rooms: [5, 3], level: 3,
    loot: ['scrap', 'scrap', 'rubber', 'charcoal', 'charcoal', 'salts', 'circuit', 'wire', 'filter', 'oil', 'pack', 'dirty'], prize: ['controller', 'ceramic', 'rotor'], menaces: ['dogs', 'raider', 'floor', 'floor'], wall: '#5f8078', back: '#26383a', at: [0.88, 0.14],
  },
}
export const ALL_SITES = Object.keys(SITES) as PlaceId[]
