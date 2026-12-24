// Houses, from the tiles of the land.

import type { Land, Way } from 'glyde'

export interface House {
  column: number; row: number
  /** The depth is an even number up to 6, because of the roof. */
  width: number; depth: number
  /** Floors with walls. */
  floors?: number
  doors: readonly [column: number, row: number, side: Way][]
  windows?: readonly [column: number, row: number, side: Way, floor?: number][]
}
/** Walls, floors and a roof. Doors and windows count from the corner of the house. */
export function house(land: Land, { column, row, width, depth, floors = 1, doors, windows = [] }: House): void {
  for (let floor = 0; floor < floors; floor++) {
    for (let r = 0; r < depth; r++) for (let c = 0; c < width; c++) land.ground(column + c, row + r, 'plank', floor)
    for (let c = 0; c < width; c++) land.wall(column + c, row, 'north', 'logs', floor).wall(column + c, row + depth - 1, 'south', 'logs', floor)
    for (let r = 0; r < depth; r++) land.wall(column, row + r, 'west', 'logs', floor).wall(column + width - 1, row + r, 'east', 'logs', floor)
  }
  for (const [c, r, side, floor = 0] of windows) land.wall(column + c, row + r, side, 'window', floor)
  for (const [c, r, side] of doors) land.wall(column + c, row + r, side, 'door')
  const half = depth / 2
  for (let c = 0; c < width; c++) for (let k = 0; k < half; k++) {
    const end = c === width - 1 ? 'end' : ''
    land.put(column + c, row + k, `north${k}${end}`, { level: floors })
    land.put(column + c, row + depth - 1 - k, `south${k}${end}`, { level: floors })
  }
}

/** A platform on legs, two by two tiles, with a ladder in front of it. */
export function hide(land: Land, column: number, row: number): void {
  for (const [c, r] of [[0, 0], [1, 0], [0, 1], [1, 1]]) land.ground(column + c, row + r, 'plank', 1)
  land.put(column, row, 'leg').put(column + 1, row, 'leg').put(column, row + 1, 'leg').put(column + 1, row + 1, 'leg')
  for (const i of [0, 1]) land.wall(column + i, row, 'north', 'rail', 1).wall(column, row + i, 'west', 'rail', 1).wall(column + 1, row + i, 'east', 'rail', 1)
  land.wall(column + 1, row + 1, 'south', 'rail', 1)
  land.stairs(column, row + 2, 'north', 'ladder')
}
