// All pictures, and what the names in the land mean.

import { Land, Sheet, type LandKind, type LandOptions } from 'glyde'
import groundUrl from '../art/ground.png'
import largeUrl from '../art/large.png'
import plantsUrl from '../art/plants.png'
import roofsUrl from '../art/roofs.png'
import smokehouseUrl from '../art/smokehouse.png'
import thingsUrl from '../art/things.png'
import treesUrl from '../art/trees.png'
import wallsUrl from '../art/walls.png'

const ground = new Sheet(groundUrl, { frameWidth: 64, frameHeight: 34 })
const walls = new Sheet(wallsUrl, { frameWidth: 64, frameHeight: 96 })
const roofs = new Sheet(roofsUrl, { frameWidth: 96, frameHeight: 128 })
const trees = new Sheet(treesUrl, { frameWidth: 96, frameHeight: 160 })
const plants = new Sheet(plantsUrl, { frameWidth: 64, frameHeight: 64 })
const things = new Sheet(thingsUrl, { frameWidth: 64, frameHeight: 96 })
const large = new Sheet(largeUrl, { frameWidth: 128, frameHeight: 128 })
const smokehouse = new Sheet(smokehouseUrl)
export const landSheets = [ground, walls, roofs, trees, plants, things, large, smokehouse]

const logs = { sheet: walls, cut: [2, 3], post: [10, 11] } as const
/** Pieces of a roof, from the edge to the ridge. The last column of a house has its own, which reach further. */
const roof = Object.fromEntries([0, 1, 2].flatMap((k) => [
  [`north${k}`, { sheet: roofs, object: k }], [`south${k}`, { sheet: roofs, object: 3 + k }],
  [`north${k}end`, { sheet: roofs, object: 6 + k }], [`south${k}end`, { sheet: roofs, object: 9 + k }],
])) as Record<string, LandKind>

export const kinds = {
  grass: { ground: [0, 1, 2, 3, 4, 5], patchy: 0.4, edge: [24, 25, 26, 27], rank: 3 }, dry: { ground: [6, 7], patchy: 0.4, edge: [28, 29, 30, 31], rank: 2 }, field: { ground: [22, 23], patchy: 0.4, edge: [32, 33, 34, 35], rank: 1 },
  path: { ground: [8, 9, 10, 11], patchy: 0.3 }, water: { ground: [12, 13, 14, 15], solid: true }, snow: { ground: [20, 21], patchy: 0.12, edge: [36, 37, 38, 39], rank: 4 },
  plank: { ground: [16, 17] }, bridge: { ground: [18, 19] },

  logs: { ...logs, wall: [0, 1] }, window: { ...logs, wall: [4, 5], clear: true }, door: { ...logs, wall: [6, 7], open: [8, 9], cut: [14, 15], cutOpen: [16, 17] },
  fence: { sheet: walls, wall: [12, 13], clear: true }, rail: { sheet: things, wall: [28, 29], clear: true },
  ...roof,

  pine: { sheet: trees, object: [0, 1, 2, 3], solid: 0.5 }, birch: { sheet: trees, object: [4, 5, 6, 7], solid: 0.5 },
  bush: { sheet: plants, object: [0, 0, 2], solid: 0.5, clear: true }, berries: { sheet: plants, object: 1, solid: 0.5, clear: true },
  rock: { sheet: plants, object: [3, 4, 5], solid: 0.5, clear: true }, stump: { sheet: plants, object: 6, solid: 0.5, clear: true },
  fallen: { sheet: plants, object: 7, solid: true, clear: true }, tall: { sheet: plants, object: [8, 9, 10] }, reeds: { sheet: plants, object: [11, 12] },
  flowers: { sheet: plants, object: [13, 14, 15] },

  cupboard: { sheet: things, object: [2, 3, 0, 1], solid: true }, cupboardOpen: { sheet: things, object: [6, 7, 4, 5], solid: true },
  chest: { sheet: things, object: [10, 11, 8, 9], solid: true, clear: true }, chestOpen: { sheet: things, object: [14, 15, 12, 13], solid: true, clear: true },
  chair: { sheet: things, object: [18, 19, 16, 17], solid: 0.5, clear: true }, table: { sheet: things, object: 20, solid: true, clear: true },
  crate: { sheet: things, object: 21, solid: true, clear: true }, barrel: { sheet: things, object: 22, solid: 0.5, clear: true },
  well: { sheet: things, object: 23, solid: true, clear: true }, woodpile: { sheet: things, object: 24, solid: true, clear: true },
  lamp: { sheet: things, object: 25, solid: 0.5, clear: true }, lampLit: { sheet: things, object: 26, solid: 0.5, clear: true }, leg: { sheet: things, object: 27, solid: 0.5, clear: true },
  stairs: { sheet: large, stairs: [0, 1, 2, 3] }, ladder: { sheet: large, stairs: [4, 5, 6, 7], size: 1 },
  stove: { sheet: large, object: 8, solid: true, clear: true }, bed: { sheet: large, object: 9, solid: true, clear: true, size: [1, 2] },
  smokehouse: { sheet: smokehouse, object: 0, solid: true, size: 2 },
} satisfies Record<string, LandKind>
export type Kind = keyof typeof kinds

export const makeLand = (options: Omit<LandOptions, 'kinds' | 'sheet' | 'tile'>): Land => new Land({ sheet: ground, tile: 32, kinds, ...options })
