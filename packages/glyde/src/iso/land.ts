// The ground, walls and things of an isometric world, on several floors. It
// keeps them as numbers in pieces, which are made when somebody comes near.

import { Body, Transform } from '../components'
import { Component, type Entity, type World } from '../ecs/world'
import type { ColorInput } from '../core/color'
import type { Sheet } from '../gpu/sheet'
import { Lighting, type Sight } from './light'
import { path as pathOn, type PathOptions } from '../path'
import { EMPTY, TileMap, Tiles } from '../tiles'
import type { Bounds } from '../physics'
import type { Isometric } from './view'

/** A frame for walls on the north side of a tile, and one for the west side. */
export type WallFrames = readonly [north: number, west: number]
export type Way = 'north' | 'east' | 'south' | 'west'
const WAYS: readonly Way[] = ['north', 'east', 'south', 'west']

/**
 * What a name stands for. One of `ground`, `wall`, `object` and `stairs`, with frames of the sheet.
 * All frames are as wide as a tile of the picture or wider, with the tile in the middle.
 */
export interface LandKind {
  /** If it is not the one of the land. */
  sheet?: Sheet
  /** The top of the frame is the back corner of the tile. Of several, each place gets one, so that a meadow is not a grid. */
  ground?: number | readonly number[]
  /** Four frames, for ground with a soft edge: a strip along the north, east, south and west side. They are drawn on the tiles next to it, if those have a lower `rank` and no wall is in between. */
  edge?: readonly number[]
  rank?: number
  /** From here on, the bottom of the frame is the front corner of the tile. A wall fills a quarter of its tile. */
  wall?: WallFrames
  /** The same wall, cut off so that one can look into the room behind it. */
  cut?: WallFrames
  /** If it is a door: how it looks when it is open, and then also when it is cut off. */
  open?: WallFrames
  cutOpen?: WallFrames
  /** Where a wall on the south side meets one on the east side, there is a gap. This fills it. First whole, then cut off. */
  post?: readonly [whole: number, cut: number]
  /** One frame, several that look different, or four if it can be turned with `way`: north, east, south, west. */
  object?: number | readonly number[]
  /** Four frames, by the way that leads up. */
  stairs?: readonly number[]
  /** How many tiles an object covers, from the one where it is put to the right and down. For stairs, how many tiles long they are. */
  size?: number | readonly [columns: number, rows: number]
  /** Does it stop bodies? Walls always do. For an object also how much of its tile, from 0 to 1, such as a trunk. */
  solid?: boolean | number
  /** Can one look over it, or through it? Solid ground, such as water, always lets look. */
  clear?: boolean
  /** Ground that is darker in some places, softly, from 0 to 1. It makes a large meadow less even. */
  patchy?: number
}

/** Things that live in the land, such as animals. */
export interface LandThing<T = any> {
  /** Create it, from what was kept. */
  make(world: World, data: T): Entity
  /** What to keep of it while nobody is near, or in a saved game. Anything that JSON can hold. `null` forgets it. */
  keep(entity: Entity): T | null
}

export interface LandOptions {
  /** What the names mean. */
  kinds: Readonly<Record<string, number | LandKind>>
  /** How many tiles there are. */
  columns: number
  rows: number
  /** The frames, unless a kind has its own. */
  sheet?: Sheet | null
  /** Side of a tile in the world. The same as in the `view`. */
  tile?: number
  /** How many floors there can be. */
  levels?: number
  /**
   * Makes a part of the land when somebody comes near it. It uses the same functions as always, and what
   * is outside of the part is left out. So a house on its edge can be built whole from both sides. It has to
   * do the same each time, so use `hash()` and not chance.
   */
  piece?: (land: Land, part: Bounds) => void
  /** How many tiles wide and high a piece is. */
  size?: number
  /** How many pieces around the middle are awake. */
  near?: number
  /** What `add` can make. */
  things?: Readonly<Record<string, LandThing>>
  /** The layer of its walls, for the `hits` of bodies. */
  layer?: number
}

/** Remembers what `things` an entity is one of. */
const Thing = new Component({ land: null as Land | null, name: '' })

/** Walls collide in parts of a tile. */
export const PARTS = 4
const SOLID = 1, CLEAR = 2
const OPEN = 0x8000, KIND = 0x3ff
/** What is on a tile, each in its own list. */
const GROUND = 0, NORTH = 1, WEST = 2, OBJECT = 3
type Slot = 0 | 1 | 2 | 3
export type Side = Way
type What = 'ground' | 'object' | Side

export interface Piece {
  /** By floor and slot. Numbers of kinds, plus 1, with the frame or an open door in the upper bits. */
  tiles: (Uint16Array | null)[]
  made: boolean
  awake: boolean
  /** What sleeps here. */
  kept: [name: string, data: unknown][]
  /** Tiles that are not as they were made. */
  changed: Map<number, number>
  /** Has somebody been here, so that `kept` counts and not what `piece` would add? */
  visited: boolean
}
export interface Stair { column: number; row: number; level: number; way: number; long: number }

/** What `save` gives. Only what is different from what `piece` makes. */
export interface LandSave { pieces: Record<string, { tiles?: [number, number][]; things?: [string, unknown][] }> }

export interface LandPoint { x: number; y: number; level: number }

/** A lot of ground, with walls, houses and things. Give it to the `land` of a scene that has an `isometric` view. */
export class Land {
  readonly columns: number
  readonly rows: number
  readonly tile: number
  readonly levels: number
  readonly kinds: LandKind[] = []
  readonly sheets: (Sheet | null)[] = []
  private names: string[] = []
  private ids = new Map<string, number>()
  /** Whoever it is about: pieces around them are awake, and houses open when they walk in. Without one, the middle of the camera counts. */
  follow: Entity | null = null
  /** Goes up with each change. */
  version = 0
  /** The highest floor that has anything on it. */
  top = 0

  private size: number
  private near: number
  private pieces = new Map<number, Piece>()
  private maker: LandOptions['piece']
  private things: Readonly<Record<string, LandThing>>
  private layer: number
  private across: number
  /** While a piece is made, only this part can be changed. */
  private part: Bounds | null = null
  private world: World | null = null
  view: Isometric | null = null

  /** Daylight, moonlight. It reaches everything that has no roof, and a little through doors and windows. */
  sky: ColorInput = '#fff'
  /** Only what can be seen from here is bright, and things with `Seen` are only drawn there. */
  sight: Sight | null = null
  /** How dark the rest is. */
  unseen: ColorInput = '#6c7488'
  readonly lighting = new Lighting(this)
  /** Can the `sight` see it? From 0 to 1, as of the last picture. */
  sees(at: { x: number; y: number; level?: number }): number { return this.lighting.sees(at.x, at.y, Math.floor(at.level ?? 0)) }

  constructor({ kinds, columns, rows, sheet = null, tile = 32, levels = 2, piece, size = 16, near = 2, things = {}, layer = 1 }: LandOptions) {
    this.columns = columns; this.rows = rows; this.tile = tile; this.levels = levels
    this.maker = piece; this.things = things; this.layer = layer
    // Without a maker, all of it is one piece that never sleeps.
    this.size = piece ? size : Math.max(columns, rows)
    this.near = piece ? near : 0
    this.across = Math.ceil(columns / this.size)
    for (const [name, kind] of Object.entries(kinds)) {
      const k = typeof kind === 'number' ? { ground: kind } : kind
      this.ids.set(name, this.kinds.length)
      this.names.push(name)
      this.kinds.push(k)
      this.sheets.push(k.sheet ?? sheet)
    }
    if (this.kinds.length >= KIND) throw new Error(`A land can have ${KIND - 1} kinds.`)
    const wide = Math.min(columns, (this.near * 2 + 1) * this.size), high = Math.min(rows, (this.near * 2 + 1) * this.size)
    this.window = { column: 0, row: 0, columns: wide, rows: high, version: -1, levels: [] }
  }

  // ------------------------------------------------------------ building

  /** What lies on the ground here. `null` takes it away. On upper floors, only where there is ground can one walk. */
  ground(column: number, row: number, kind: string | null, level = 0): this { return this.write(column, row, level, GROUND, this.code(kind, 'ground', column, row)) }
  /** A wall on one side of a tile. Both tiles next to it share it. */
  wall(column: number, row: number, side: Side, kind: string | null, level = 0): this {
    const [c, r, slot] = this.edge(column, row, side)
    return this.write(c, r, level, slot, this.code(kind, 'wall', c, r))
  }
  /** Something that stands on a tile. */
  put(column: number, row: number, kind: string | null, { way, level = 0 }: { way?: Way; level?: number } = {}): this {
    return this.write(column, row, level, OBJECT, this.code(kind, 'object', column, row, way))
  }
  /** Stairs or a ladder that begin on this tile and lead up `way`. There must be ground above, after their last tile. */
  stairs(column: number, row: number, way: Way, kind: string, level = 0): this {
    if (level + 1 >= this.levels) throw new Error(`There is no floor ${level + 1}. Raise \`levels\`.`)
    const stairs = this.kinds[this.id(kind)], long = lengthOf(stairs)
    this.write(column, row, level, OBJECT, this.code(kind, 'stairs', column, row, way))
    const [dx, dy] = STEP[WAYS.indexOf(way)]
    // The way through the floor above.
    for (let i = 0; i < long; i++) this.write(column + dx * i, row + dy * i, level + 1, GROUND, 0)
    return this
  }
  /** Open a door, or close it. */
  setOpen(column: number, row: number, side: Side, open: boolean, level = 0): this {
    const [c, r, slot] = this.edge(column, row, side)
    const old = this.read(c, r, level, slot)
    return old ? this.write(c, r, level, slot, open ? old | OPEN : old & ~OPEN) : this
  }
  isOpen(column: number, row: number, side: Side, level = 0): boolean {
    const [c, r, slot] = this.edge(column, row, side)
    return (this.read(c, r, level, slot) & OPEN) !== 0
  }
  /** The name of what is there, or null. */
  get(column: number, row: number, what: What = 'ground', level = 0): string | null {
    const [c, r, slot] = what === 'ground' ? [column, row, GROUND] as const : what === 'object' ? [column, row, OBJECT] as const : this.edge(column, row, what)
    const code = this.read(c, r, level, slot, true)
    return code ? this.names[(code & KIND) - 1] : null
  }
  /** Which tile is at a place in the world. */
  at(x: number, y: number): { column: number; row: number } { return { column: Math.floor(x / this.tile), row: Math.floor(y / this.tile) } }
  /** The middle of a tile, in the world. */
  middle(column: number, row: number): { x: number; y: number } { return { x: (column + 0.5) * this.tile, y: (row + 0.5) * this.tile } }
  /** All of it, for the limits of a camera. */
  get bounds(): Bounds { return { left: 0, top: 0, right: this.columns * this.tile, bottom: this.rows * this.tile } }

  private edge(column: number, row: number, side: Side): readonly [number, number, Slot] {
    return side === 'north' ? [column, row, NORTH] : side === 'west' ? [column, row, WEST] : side === 'south' ? [column, row + 1, NORTH] : [column + 1, row, WEST]
  }
  private id(name: string): number {
    const id = this.ids.get(name)
    if (id === undefined) throw new Error(`The land has no kind "${name}". It has: ${this.names.join(', ')}.`)
    return id
  }
  private code(name: string | null, need: 'ground' | 'wall' | 'object' | 'stairs', column: number, row: number, way?: Way): number {
    if (name === null) return 0
    const id = this.id(name), kind = this.kinds[id]
    const frames = kind[need]
    if (frames === undefined) throw new Error(`"${name}" is not for this: it has no \`${need}\`.`)
    if (way && Array.isArray(frames) && frames.length !== 4) throw new Error(`"${name}" cannot be turned: that needs four frames.`)
    const count = typeof frames === 'number' || need === 'wall' ? 1 : frames.length
    // Always the same one for a place, or it would change when somebody comes back.
    const which = way ? WAYS.indexOf(way) : count > 1 ? scatter(column, row) % count : 0
    return (id + 1) | which << 10
  }

  /** What is there as a number. 0 is nothing. Asking does not make a piece, unless `make` says so. */
  read(column: number, row: number, level: number, slot: Slot, make = false): number {
    if (column < 0 || row < 0 || column >= this.columns || row >= this.rows || level < 0 || level >= this.levels) return 0
    const { size } = this
    const key = Math.floor(row / size) * this.across + Math.floor(column / size)
    const piece = make && !this.part ? this.piece(key) : this.pieces.get(key)
    return piece?.tiles[level * 4 + slot]?.[(row % size) * size + (column % size)] ?? 0
  }
  private write(column: number, row: number, level: number, slot: Slot, code: number): this {
    if (level < 0 || level >= this.levels) throw new Error(`There is no floor ${level}: the land has ${this.levels}. Raise \`levels\`.`)
    if (column < 0 || row < 0 || column >= this.columns || row >= this.rows) return this
    const { size, part } = this
    if (part && (column < part.left || column >= part.right || row < part.top || row >= part.bottom)) return this
    const key = Math.floor(row / size) * this.across + Math.floor(column / size)
    const piece = part ? this.pieces.get(key)! : this.piece(key)
    const list = level * 4 + slot, i = (row % size) * size + (column % size)
    const tiles = (piece.tiles[list] ??= new Uint16Array(size * size))
    if (tiles[i] === code) return this
    tiles[i] = code
    if (code) this.top = Math.max(this.top, level)
    if (!part) {
      this.version++
      if (this.maker) piece.changed.set(list * size * size + i, code)
      this.redo(column, row)
    }
    return this
  }

  // -------------------------------------------------------------- pieces

  /** A piece that is made, if there is one with this number. */
  private piece(key: number): Piece {
    let piece = this.pieces.get(key)
    if (!piece) this.pieces.set(key, (piece = { tiles: [], made: false, awake: false, kept: [], changed: new Map(), visited: false }))
    if (piece.made) return piece
    piece.made = true
    if (!this.maker) return piece
    const { size } = this
    const left = (key % this.across) * size, top = Math.floor(key / this.across) * size
    const before = this.part
    this.part = { left, top, right: left + size, bottom: top + size }
    try { this.maker(this, this.part) } finally { this.part = before }
    for (const [at, code] of piece.changed) {
      const list = Math.floor(at / (size * size))
      ;(piece.tiles[list] ??= new Uint16Array(size * size))[at % (size * size)] = code
      if (code) this.top = Math.max(this.top, list >> 2)
    }
    return piece
  }
  /** Add one of the `things`. In `piece` it belongs to the land from the start, and elsewhere to the game that is played. Far away it sleeps. */
  add<T extends { x: number; y: number }>(name: string, data: T): Entity | null {
    const thing = this.things[name]
    if (!thing) throw new Error(`The land knows no thing "${name}". It has: ${Object.keys(this.things).join(', ')}.`)
    const { column, row } = this.at(data.x, data.y), { part } = this
    if (part && (column < part.left || column >= part.right || row < part.top || row >= part.bottom)) return null
    const piece = this.pieceAt(column, row)
    if (part) { if (!piece.visited) piece.kept.push([name, data]); return null }
    if (piece.awake && this.world) return this.wake(name, data)
    piece.kept.push([name, data])
    return null
  }
  private pieceAt(column: number, row: number): Piece {
    const c = Math.max(0, Math.min(this.columns - 1, column)), r = Math.max(0, Math.min(this.rows - 1, row))
    const key = Math.floor(r / this.size) * this.across + Math.floor(c / this.size)
    return this.part ? this.pieces.get(key)! : this.piece(key)
  }
  private wake(name: string, data: unknown): Entity {
    return this.things[name].make(this.world!, data).add(Thing.with({ land: this, name }))
  }

  /** Put what is in sleeping pieces to sleep, and wake up what is in others. */
  private settle(world: World, middle: { column: number; row: number }): void {
    const { size, across, near } = this
    const c = Math.floor(middle.column / size), r = Math.floor(middle.row / size)
    const down = Math.ceil(this.rows / size)
    const wanted = (x: number, y: number, more = 0) => Math.abs(x - c) <= near + more && Math.abs(y - r) <= near + more
    const { column, row } = this.window
    const left = Math.max(0, Math.min(this.columns - this.window.columns, (c - near) * size)), top = Math.max(0, Math.min(this.rows - this.window.rows, (r - near) * size))
    const moved = left !== column || top !== row || this.window.version < 0
    if (moved) {
      this.window.column = left; this.window.row = top
      for (const [key, piece] of this.pieces) if (piece.awake && !wanted(key % across, Math.floor(key / across))) piece.awake = false
      const fresh: Piece[] = []
      for (let y = Math.max(0, r - near); y <= Math.min(down - 1, r + near); y++) for (let x = Math.max(0, c - near); x <= Math.min(across - 1, c + near); x++) {
        const piece = this.piece(y * across + x)
        if (!piece.awake) fresh.push(piece)
        piece.awake = piece.visited = true
      }
      this.sleep(world)
      this.version++
      this.bake()
      for (const p of fresh) for (const [name, data] of p.kept.splice(0)) this.wake(name, data)
      return
    }
    // One more each step, so that there is no long pause when they are needed.
    if (this.maker) for (let y = Math.max(0, r - near - 1); y <= Math.min(down - 1, r + near + 1); y++) for (let x = Math.max(0, c - near - 1); x <= Math.min(across - 1, c + near + 1); x++) {
      if (!this.pieces.get(y * across + x)?.made) { this.piece(y * across + x); return }
    }
  }
  private sleep(world: World): void {
    const { entities, count } = world.query([Thing, Transform])
    const { land, name } = world.store(Thing), { x, y } = world.store(Transform)
    const gone: Entity[] = []
    for (let i = 0; i < count; i++) {
      const e = entities[i]
      if (land[e] !== this) continue
      const at = this.at(x[e], y[e]), piece = this.pieceAt(at.column, at.row)
      if (piece.awake) continue
      const entity = world.entity(e), data = this.things[name[e]].keep(entity)
      if (data !== null) piece.kept.push([name[e], data])
      gone.push(entity)
    }
    for (const e of gone) e.destroy()
  }

  /** Everything that is not as `piece` makes it, and all things where somebody has been. */
  save(): LandSave {
    const pieces: LandSave['pieces'] = {}
    const things = new Map<Piece, [string, unknown][]>()
    if (this.world) {
      const { entities, count } = this.world.query([Thing, Transform])
      const { land, name } = this.world.store(Thing), { x, y } = this.world.store(Transform)
      for (let i = 0; i < count; i++) {
        const e = entities[i]
        if (land[e] !== this) continue
        const at = this.at(x[e], y[e]), piece = this.pieceAt(at.column, at.row)
        const data = this.things[name[e]].keep(this.world.entity(e))
        if (data === null) continue
        if (!things.has(piece)) things.set(piece, [])
        things.get(piece)!.push([name[e], data])
      }
    }
    for (const [key, piece] of this.pieces) {
      const out: LandSave['pieces'][string] = {}
      const { size } = this
      if (this.maker) { if (piece.changed.size) out.tiles = [...piece.changed] } else {
        // Without a maker there is nothing to compare it with.
        piece.tiles.forEach((tiles, list) => tiles?.forEach((code, i) => { if (code) (out.tiles ??= []).push([list * size * size + i, code]) }))
      }
      const all = [...piece.kept, ...(things.get(piece) ?? [])]
      if (piece.visited || (things.has(piece) && !this.maker)) out.things = all
      if (out.tiles || out.things) pieces[key] = out
    }
    return JSON.parse(JSON.stringify({ pieces }))
  }
  /** Go on from what `save` gave. */
  load(save: LandSave): void {
    if (this.world) {
      const { entities, count } = this.world.query([Thing])
      const { land } = this.world.store(Thing)
      const old = Array.from(entities.subarray(0, count)).filter((e) => land[e] === this).map((e) => this.world!.entity(e))
      for (const e of old) e.destroy()
    }
    this.pieces.clear()
    for (const [key, { tiles = [], things }] of Object.entries(JSON.parse(JSON.stringify(save.pieces)) as LandSave['pieces'])) {
      const piece: Piece = { tiles: [], made: false, awake: false, kept: things ?? [], changed: new Map(tiles), visited: things !== undefined }
      this.pieces.set(Number(key), piece)
      if (this.maker) continue
      const { size } = this
      for (const [at, code] of tiles) {
        const list = Math.floor(at / (size * size))
        ;(piece.tiles[list] ??= new Uint16Array(size * size))[at % (size * size)] = code
        this.top = Math.max(this.top, list >> 2)
      }
      piece.made = true
    }
    this.version++
    this.window.version = -1
  }

  // ----------------------------------------------------------- collision

  /** The part that is awake, as maps that physics, rays and paths can use: one for each floor, with four parts to the side of a tile. */
  readonly window: { column: number; row: number; columns: number; rows: number; version: number; levels: { cells: Int32Array; map: TileMap; entity: Entity | null }[] }
  /** Stairs in this part. */
  stairways: Stair[] = []

  /** Work all of it out. */
  private bake(): void {
    const { window: w } = this
    w.version = this.version
    this.stairways = []
    for (let level = 0; level < this.levels; level++) {
      const floor = (w.levels[level] ??= {
        cells: new Int32Array(w.columns * w.rows * PARTS * PARTS), entity: null,
        map: new TileMap({ columns: w.columns * PARTS, rows: w.rows * PARTS, tileWidth: this.tile / PARTS, kinds: { [SOLID]: 'solid', [CLEAR]: 'low' } }),
      })
      if (floor.entity?.alive !== true && this.world) floor.entity = this.world.spawn(Transform.with({ level }), Tiles.with({ map: floor.map, layer: this.layer }))
      if (floor.entity) { const at = floor.entity.get(Transform); at.x = w.column * this.tile; at.y = w.row * this.tile }
      floor.cells.fill(EMPTY)
    }
    // One more around it, for things that reach in.
    for (let level = 0; level <= Math.min(this.top + 1, this.levels - 1); level++) this.stamp(level, w.column - 4, w.row - 4, w.column + w.columns + 1, w.row + w.rows + 1)
    for (const { cells, map } of w.levels) map.fill(cells)
  }
  /** Only around a tile that has changed. */
  private redo(column: number, row: number): void {
    const { window: w } = this
    if (w.version < 0) return
    if (column < w.column - 4 || row < w.row - 4 || column > w.column + w.columns || row > w.row + w.rows) return
    this.bake()
  }

  /** Mark what stops bodies on some tiles. */
  private stamp(level: number, left: number, top: number, right: number, bottom: number): void {
    const { kinds, window: w } = this
    const { cells } = w.levels[level]
    const wide = w.columns * PARTS, high = w.rows * PARTS
    /** In parts of tiles. */
    const mark = (x0: number, y0: number, x1: number, y1: number, kind: number) => {
      const a = Math.max(0, x0 - w.column * PARTS), b = Math.min(wide, x1 - w.column * PARTS)
      for (let y = Math.max(0, y0 - w.row * PARTS); y < Math.min(high, y1 - w.row * PARTS); y++) {
        for (let x = a; x < b; x++) if (cells[y * wide + x] !== SOLID) cells[y * wide + x] = kind
      }
    }
    for (let r = Math.max(0, top); r < Math.min(this.rows, bottom); r++) for (let c = Math.max(0, left); c < Math.min(this.columns, right); c++) {
      const x = c * PARTS, y = r * PARTS
      const ground = this.read(c, r, level, GROUND)
      if (ground ? kinds[(ground & KIND) - 1].solid : level > 0) mark(x, y, x + PARTS, y + PARTS, CLEAR)
      const north = this.read(c, r, level, NORTH), west = this.read(c, r, level, WEST)
      const how = (code: number) => (kinds[(code & KIND) - 1].clear ? CLEAR : SOLID)
      if (north && !(north & OPEN)) mark(x, y, x + PARTS, y + 1, how(north))
      if (west && !(west & OPEN)) mark(x, y, x + 1, y + PARTS, how(west))
      if (this.corner(c, r, level)) mark(x, y, x + 1, y + 1, SOLID)
      const object = this.read(c, r, level, OBJECT)
      if (!object) continue
      const kind = kinds[(object & KIND) - 1]
      if (kind.stairs) { this.stairways.push({ column: c, row: r, level, way: object >> 10 & 3, long: lengthOf(kind) }); continue }
      if (!kind.solid) continue
      const [columns, rows] = sizeOf(kind)
      const least = Math.round((typeof kind.solid === 'number' ? 1 - kind.solid : 0) * PARTS / 2)
      mark(x + least, y + least, x + columns * PARTS - least, y + rows * PARTS - least, kind.clear ? CLEAR : SOLID)
    }
    // Stairs can only be entered at their ends. Those from below end on this floor.
    for (const s of this.stairways) if (s.level === level || s.level === level - 1) {
      const [dx, dy] = STEP[s.way], up = s.level === level
      for (let i = 0; i < s.long; i++) {
        const x = (s.column + dx * i) * PARTS, y = (s.row + dy * i) * PARTS
        // The first half of the first tile is open, or the last half of the last one from above.
        const open = up ? i === 0 : i === s.long - 1
        const way = up ? 1 : -1, half = PARTS / 2
        for (let v = 0; v < PARTS; v++) for (let u = 0; u < PARTS; u++) {
          const along = dx ? (dx * way > 0 ? u : PARTS - 1 - u) : dy * way > 0 ? v : PARTS - 1 - v
          const px = x + u - w.column * PARTS, py = y + v - w.row * PARTS
          if (px >= 0 && py >= 0 && px < wide && py < high) cells[py * wide + px] = open && along < half ? EMPTY : CLEAR
        }
      }
    }
  }
  /** Do a wall from the west and one from the north end at the back corner of this tile, with no other one there? Then it has a gap. The code of one of them, or 0. */
  corner(column: number, row: number, level: number): number {
    if (this.read(column, row, level, NORTH) || this.read(column, row, level, WEST)) return 0
    const west = this.read(column - 1, row, level, NORTH)
    return west && this.read(column, row - 1, level, WEST) ? west : 0
  }

  /** Everything that stops bodies on a floor, as rows of parts of tiles, so close to a place. For the outlines of F2. */
  solids(level: number, x: number, y: number, reach: number): Bounds[] {
    const { window: w } = this, side = this.tile / PARTS, wide = w.columns * PARTS, high = w.rows * PARTS, out: Bounds[] = []
    const cells = w.levels[level]?.cells
    if (!cells) return out
    const left = w.column * this.tile, top = w.row * this.tile
    const c0 = Math.max(0, Math.floor((x - reach - left) / side)), c1 = Math.min(wide, Math.ceil((x + reach - left) / side))
    for (let r = Math.max(0, Math.floor((y - reach - top) / side)); r < Math.min(high, (y + reach - top) / side); r++) for (let c = c0; c < c1; c++) {
      if (cells[r * wide + c] <= 0) continue
      const from = c
      while (c < c1 && cells[r * wide + c] > 0) c++
      out.push({ left: left + from * side, top: top + r * side, right: left + c * side, bottom: top + (r + 1) * side })
    }
    return out
  }
  /** How it is at a place: 0 is free, 1 stops everything, 2 stops bodies but not looks. */
  blocks(x: number, y: number, level = 0): number {
    const { window: w } = this
    const c = Math.floor(x / this.tile * PARTS) - w.column * PARTS, r = Math.floor(y / this.tile * PARTS) - w.row * PARTS
    const wide = w.columns * PARTS
    if (c < 0 || r < 0 || c >= wide || r >= w.rows * PARTS) return SOLID
    return Math.max(0, w.levels[level]?.cells[r * wide + c] ?? 0)
  }

  /**
   * The way around walls, and up and down the stairs, or null. Both ends say on which floor they are,
   * and so does each point. Only in the part that is awake.
   */
  path(from: { x: number; y: number; level?: number }, to: { x: number; y: number; level?: number }, options: PathOptions = {}): LandPoint[] | null {
    const { window: w, tile } = this
    if (w.version < 0) return null
    const x = w.column * tile, y = w.row * tile
    const a = { x: from.x, y: from.y, level: Math.round(from.level ?? 0) }, b = { x: to.x, y: to.y, level: Math.round(to.level ?? 0) }
    const direct = (p: LandPoint, q: LandPoint): LandPoint[] | null =>
      pathOn(w.levels[p.level].map, { x: p.x - x, y: p.y - y }, { x: q.x - x, y: q.y - y }, options)?.map((o) => ({ x: o.x + x, y: o.y + y, level: p.level })) ?? null
    if (a.level === b.level) { const way = direct(a, b); if (way) return way }
    if (!this.stairways.length) return null
    // From one flight of stairs to the next, always on from where the way is shortest so far.
    const ends = this.stairways.map((s) => {
      const [dx, dy] = STEP[s.way]
      // Past the ends, because on the stairs nobody has arrived on a floor yet.
      const m = this.middle(s.column, s.row), below = tile * 0.8, above = tile * (s.long - 0.2)
      return [{ x: m.x - dx * below, y: m.y - dy * below, level: s.level }, { x: m.x + dx * above, y: m.y + dy * above, level: s.level + 1 }]
    })
    const open: { at: LandPoint; way: LandPoint[]; far: number; used: number }[] = [{ at: a, way: [], far: 0, used: -1 }]
    const done = new Set<number>()
    const length = (start: LandPoint, way: LandPoint[]) => { let all = 0, p = start; for (const q of way) { all += Math.hypot(q.x - p.x, q.y - p.y); p = q } return all }
    let best: { way: LandPoint[]; far: number } | null = null
    while (open.length) {
      open.sort((p, q) => q.far - p.far)
      const next = open.pop()!
      if (best && best.far <= next.far) break
      if (next.used >= 0) { if (done.has(next.used)) continue; done.add(next.used) }
      if (next.at.level === b.level) {
        const way = direct(next.at, b)
        if (way) { const far = next.far + length(next.at, way); if (!best || far < best.far) best = { way: [...next.way, ...way], far } }
      }
      ends.forEach((pair, i) => pair.forEach((end, side) => {
        const exit = i * 2 + 1 - side
        if (end.level !== next.at.level || done.has(exit)) return
        const way = direct(next.at, end)
        if (!way) return
        const other = pair[1 - side], all = [...way, end, other]
        open.push({ at: other, way: [...next.way, ...all], far: next.far + length(next.at, all), used: exit })
      }))
    }
    return best?.way ?? null
  }

  // --------------------------------------------------------------- steps

  /** The scene calls this at the start of each step. */
  run(world: World, camera: { x: number; y: number }): void {
    if (this.world !== world) {
      if (this.world) throw new Error('This land is already in another world. Make one for each scene.')
      this.world = world
      this.window.version = -1
    }
    const at = this.follow?.alive ? this.follow.get(Transform) : camera
    const { column, row } = this.at(at.x, at.y)
    this.settle(world, { column: Math.max(0, Math.min(this.columns - 1, column)), row: Math.max(0, Math.min(this.rows - 1, row)) })
    this.climb(world)
  }

  /**
   * Bodies on stairs are between two floors, half a `level` up, so that they meet neither the walls
   * below nor those above. `up` makes the rest of the height.
   */
  private climb(world: World): void {
    if (!this.stairways.length) return
    const { entities, count } = world.query([Transform, Body])
    const { x, y, level, up } = world.store(Transform)
    const { radius, width, sensor } = world.store(Body)
    const { tile } = this, high = this.view?.level ?? 48
    for (let i = 0; i < count; i++) {
      const e = entities[i]
      if (sensor[e] || world.parents[e] >= 0) continue
      const on = level[e] % 1 !== 0
      let held = false
      for (const s of this.stairways) {
        if (on ? level[e] !== s.level + 0.5 : level[e] !== s.level && level[e] !== s.level + 1) continue
        const [dx, dy] = STEP[s.way]
        const mx = (s.column + 0.5) * tile, my = (s.row + 0.5) * tile
        /** From the first edge, and from the middle to the side. */
        const along = (x[e] - mx) * dx + (y[e] - my) * dy + tile / 2, side = (x[e] - mx) * -dy + (y[e] - my) * dx
        const long = s.long * tile
        if (Math.abs(side) > tile / 2) continue
        if (!on) {
          const inside = level[e] === s.level ? along : long - along
          if (inside < ENTER || inside > tile / 2) continue
          up[e] += (level[e] - s.level - 0.5) * high
          level[e] = s.level + 0.5
        } else if (along < 0 || along > long) {
          if (along < -tile || along > long + tile) continue
          const to = along < 0 ? s.level : s.level + 1
          level[e] = to
          up[e] = 0
          held = true
          break
        }
        const room = Math.max(0, tile / 2 - (width[e] > 0 ? width[e] / 2 : radius[e]))
        const kept = Math.max(-room, Math.min(room, side)) - side
        x[e] += kept * -dy; y[e] += kept * dx
        up[e] = (Math.max(0, Math.min(1, along / long)) - 0.5) * high
        held = true
        break
      }
      // Thrown off its stairs, or they are gone.
      if (on && !held) { level[e] = Math.floor(level[e]); up[e] = 0 }
    }
  }
}

/** So far inside, a body is on the stairs. More than 0, so that it does not go to and fro on the edge. */
const ENTER = 2
/** By the number of a way. */
export const STEP: readonly (readonly [number, number])[] = [[0, -1], [1, 0], [0, 1], [-1, 0]]
const lengthOf = (kind: LandKind): number => (typeof kind.size === 'number' ? kind.size : 2)
export const sizeOf = ({ size = 1 }: LandKind): readonly [number, number] => (typeof size === 'number' ? [size, size] : size)
/** A number that looks random for each tile. */
export function scatter(x: number, y: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  return (h ^ (h >>> 13)) >>> 0
}
export { GROUND, NORTH, WEST, OBJECT, OPEN, KIND, SOLID, CLEAR, lengthOf }
