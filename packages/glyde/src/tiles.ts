// Levels made of tiles: a grid of numbers that a sheet turns into pictures, and
// that physics knows as ground and walls.

import { color, type ColorInput } from './core/color'
import { KIND, NO_CLIP, type Quads } from './gpu/quads'
import type { Sheet } from './gpu/sheet'
import type { Bounds } from './physics'
import { Group, PAINT, type GroupOptions, type Painting, type Place } from './thing'

/** Ground that rises: how high it is at the left and right edge, from 0 to 1. `[0, 1]` goes up to the right. */
export interface Slope { slope: readonly [left: number, right: number] }
/** What a tile does to bodies. One-way tiles can be jumped through from below. Low ones, such as water or a fence, stop bodies but no rays. */
export type TileKind = 'open' | 'solid' | 'one-way' | 'low' | Slope
const KINDS: TileKind[] = ['open', 'solid', 'one-way', 'low']
export const LOW = 3
/** Codes from here on are slopes. After each comes the same one mirrored. */
export const SLOPE = 4
export const EMPTY = -1

export interface TileMapOptions {
  columns: number
  rows: number
  tileWidth: number
  tileHeight?: number
  /** Frames of the sheet, row by row. -1 is empty. Left out, everything is. */
  tiles?: ArrayLike<number>
  /** Without one the map cannot be seen, but still collides. */
  sheet?: Sheet | null
  /** What the frames of the sheet do. */
  kinds?: Readonly<Record<number, TileKind>>
}

/** What a character stands for in `TileMap.fromText`. */
export interface TileSign { tile: number; kind?: TileKind }

/** A grid of tiles. `Tiles` draws it, and `physics.tiles` makes it solid. */
export class TileMap {
  readonly columns: number
  readonly rows: number
  readonly tileWidth: number
  readonly tileHeight: number
  readonly sheet: Sheet | null
  private tiles: Int32Array
  /** 1 is mirrored left to right, 2 upside down. */
  private flips: Uint8Array
  private kinds = new Map<number, number>()
  private slopes: Slope[] = []
  /** How much the steepest slope rises, in tiles. */
  steepest = 0
  private signs: readonly string[] = []
  /** The open sides of tiles, for bodies that turn. Filled when they are needed. */
  sides: (Float64Array | undefined)[] = []

  constructor({ columns, rows, tileWidth, tileHeight = tileWidth, tiles, sheet = null, kinds = {} }: TileMapOptions) {
    this.columns = columns; this.rows = rows; this.tileWidth = tileWidth; this.tileHeight = tileHeight; this.sheet = sheet
    this.tiles = new Int32Array(columns * rows).fill(EMPTY)
    this.flips = new Uint8Array(columns * rows)
    if (tiles) {
      if (tiles.length !== columns * rows) throw new Error(`A map of ${columns} by ${rows} needs ${columns * rows} tiles, not ${tiles.length}.`)
      this.tiles.set(tiles)
    }
    for (const [tile, kind] of Object.entries(kinds)) this.setKind(Number(tile), kind)
  }

  /** A map drawn with characters. What `legend` does not know stays empty, and can be found with `find`. */
  static fromText(rows: readonly string[], legend: Readonly<Record<string, TileSign>>, options: { tileWidth: number; tileHeight?: number; sheet?: Sheet | null }): TileMap {
    const map = new TileMap({ ...options, columns: Math.max(...rows.map((r) => r.length)), rows: rows.length })
    map.signs = rows
    rows.forEach((line, row) => [...line].forEach((c, column) => { if (legend[c]) map.set(column, row, legend[c].tile) }))
    for (const { tile, kind } of Object.values(legend)) if (kind) map.setKind(tile, kind)
    return map
  }

  get width(): number { return this.columns * this.tileWidth }
  get height(): number { return this.rows * this.tileHeight }
  /** The area it covers when its corner is at 0, 0. Good for the limits of a camera. */
  get bounds(): Bounds { return { left: 0, top: 0, right: this.width, bottom: this.height } }

  private inside(column: number, row: number): boolean { return column >= 0 && row >= 0 && column < this.columns && row < this.rows }
  get(column: number, row: number): number { return this.inside(column, row) ? this.tiles[row * this.columns + column] : EMPTY }
  /** Change a tile, also while the game runs. */
  set(column: number, row: number, tile: number, flipX = false, flipY = false): void {
    if (!this.inside(column, row)) return
    this.tiles[row * this.columns + column] = tile
    this.flips[row * this.columns + column] = Number(flipX) + Number(flipY) * 2
    if (this.sides.length) for (let r = Math.max(0, row - 2); r <= Math.min(this.rows - 1, row + 2); r++) for (let c = Math.max(0, column - 2); c <= Math.min(this.columns - 1, column + 2); c++) this.sides[r * this.columns + c] = undefined
  }
  /** All tiles at once, row by row. */
  fill(tiles: ArrayLike<number>): void { this.tiles.set(tiles); this.sides = [] }
  /** Decide what all tiles with this frame do. */
  setKind(tile: number, kind: TileKind): void {
    this.sides = []
    if (typeof kind === 'string') { this.kinds.set(tile, KINDS.indexOf(kind)); return }
    const [left, right] = kind.slope
    if (!(left >= 0 && left <= 1 && right >= 0 && right <= 1)) throw new Error(`The slope of tile ${tile} needs two numbers from 0 to 1, not ${kind.slope}.`)
    this.kinds.set(tile, SLOPE + this.slopes.length)
    this.slopes.push({ slope: [left, right] }, { slope: [right, left] })
    this.steepest = Math.max(this.steepest, Math.abs(right - left))
  }
  kind(column: number, row: number): TileKind { const code = this.code(column, row); return KINDS[code] ?? this.slopes[code - SLOPE] }
  /** The same as a number, for physics: 0 is open, 1 solid, 2 one-way, 3 low, and others are slopes. */
  code(column: number, row: number): number {
    const code = this.kinds.get(this.get(column, row)) ?? 0
    if (code < SLOPE) return code
    const flip = this.flips[row * this.columns + column]
    // There are no slopes on ceilings.
    return flip & 2 ? 1 : code + (flip & 1)
  }
  /** The heights of a slope, by its code. */
  slope(code: number): readonly [number, number] { return this.slopes[code - SLOPE].slope }

  /** Which tile is at a point, counted from the corner of the map. */
  at(x: number, y: number): { column: number; row: number } { return { column: Math.floor(x / this.tileWidth), row: Math.floor(y / this.tileHeight) } }
  /** The middle of a tile, counted from the corner of the map. */
  middle(column: number, row: number): { x: number; y: number } { return { x: (column + 0.5) * this.tileWidth, y: (row + 0.5) * this.tileHeight } }
  /** Middles of the places where a character stands, in a map that was made from text. */
  find(sign: string): { x: number; y: number }[] {
    return this.signs.flatMap((line, row) => [...line].flatMap((c, column) => (c === sign ? [this.middle(column, row)] : [])))
  }

  /**
   * Only what can be seen. Edges are moved to whole pixels, or thin lines would
   * show between the tiles. `middleX` and `middleY` say where the world's 0 is, in pixels.
   */
  draw(quads: Quads, x: number, y: number, scale: number, view: Bounds, pixels: { zoom: number; middleX: number; middleY: number }, tint: number): void {
    const { sheet, columns, rows } = this
    if (!sheet) return
    const w = this.tileWidth * scale, h = this.tileHeight * scale
    const { zoom, middleX, middleY } = pixels
    const edge = (at: number, middle: number) => (Math.round(at * zoom + middle) - middle) / zoom
    const left = Math.max(0, Math.floor((view.left - x) / w)), right = Math.min(columns - 1, Math.floor((view.right - x) / w))
    const top = Math.max(0, Math.floor((view.top - y) / h)), bottom = Math.min(rows - 1, Math.floor((view.bottom - y) / h))
    for (let row = top; row <= bottom; row++) {
      const y0 = edge(y + row * h, middleY), y1 = edge(y + (row + 1) * h, middleY)
      for (let column = left; column <= right; column++) {
        const i = row * columns + column
        const tile = this.tiles[i]
        if (tile < 0) continue
        const x0 = edge(x + column * w, middleX), x1 = edge(x + (column + 1) * w, middleX)
        const [u0, v0, u1, v1] = sheet.rect(tile)
        const flip = this.flips[i]
        quads.add(KIND.sprite, (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, tint, NO_CLIP, 0, 0, 0, 0, 0, 0, sheet.smooth ? 1 : 0,
          [flip & 1 ? u1 : u0, flip & 2 ? v1 : v0, flip & 1 ? u0 : u1, flip & 2 ? v0 : v1], null, sheet)
      }
    }
  }
}

/** For the engine: where physics keeps it, or -1, and what tells it that they are gone. */
export const ROW = Symbol('row'), END = Symbol('end')

/** Draws a TileMap. Its place is the top left corner. It can move and grow, but not turn. Give it to `physics.tiles` too, and bodies collide with it. */
export class Tiles extends Group {
  tint: ColorInput
  /** For the `hits` of bodies. */
  layer: number;
  [ROW] = -1;
  [END]: { remove(): void } | null = null
  constructor(public map: TileMap | null, options: GroupOptions & { tint?: ColorInput; layer?: number } = {}) {
    super(options)
    this.tint = options.tint ?? 0xffffffff
    this.layer = options.layer ?? 1
  }
  [PAINT]({ quads, view, grid }: Painting, { x, y, scale }: Place): void { this.map?.draw(quads, x, y, scale, view, grid, color(this.tint)) }
}

// ------------------------------------------------------------------- Tiled

/** Something that was placed on an object layer in Tiled. The position is its middle. */
export interface TiledObject {
  name: string
  /** What Tiled calls the class. */
  type: string
  x: number
  y: number
  width: number
  height: number
  layer: string
  properties: Readonly<Record<string, string | number | boolean>>
}
export interface TiledMap {
  width: number
  height: number
  /** By name, in the order in which Tiled draws them. */
  layers: Readonly<Record<string, TileMap>>
  objects: readonly TiledObject[]
}

type Json = any
const propertiesOf = (from: Json): Record<string, string | number | boolean> => Object.fromEntries((from.properties ?? []).map((p: Json) => [p.name, p.value]))
const FLIP_X = 0x80000000, FLIP_Y = 0x40000000, TURN = 0x20000000

/**
 * Reads a map of the Tiled editor, saved as JSON: `import level from './level.tmj'`.
 * `sheets` gives the picture for each tileset by name, or one for all. Tiles
 * with a property `solid`, `oneWay` or `slope` (such as "0,1") collide, and so do all of a layer that has it.
 */
export function tiled(map: unknown, sheets: Sheet | Readonly<Record<string, Sheet>>): TiledMap {
  const m = map as Json
  const wrong = (what: string): never => { throw new Error(`This map from Tiled cannot be used: ${what}`) }
  if (m?.orientation !== 'orthogonal') wrong('it has to be orthogonal.')
  if (m.infinite) wrong('turn off "Infinite" in its properties.')
  const sets = (m.tilesets as Json[]).map((t) => {
    if (t.source) wrong(`the tileset ${t.source} is a file of its own. Choose "Embed Tileset" in Tiled.`)
    if (t.margin || t.spacing) wrong(`the tileset ${t.name} has space between its tiles.`)
    return t
  }).sort((a, b) => b.firstgid - a.firstgid)
  const sheetOf = (name: string): Sheet => ('rect' in sheets && typeof sheets.rect === 'function' ? sheets as Sheet : (sheets as Record<string, Sheet>)[name]) ?? wrong(`there is no sheet for the tileset ${name}.`)
  const layers: Record<string, TileMap> = {}
  const objects: TiledObject[] = []

  const visit = (l: Json, ox: number, oy: number): void => {
    const x = ox + (l.offsetx ?? 0), y = oy + (l.offsety ?? 0)
    if (l.type === 'group') { for (const inner of l.layers) visit(inner, x, y); return }
    if (l.type === 'objectgroup') {
      for (const o of l.objects as Json[]) {
        const w = o.width ?? 0, h = o.height ?? 0
        // Pictures hang above their point in Tiled, everything else below it.
        objects.push({ name: o.name, type: o.type || o.class || '', x: x + o.x + w / 2, y: y + o.y + (o.gid ? -h / 2 : h / 2), width: w, height: h, layer: l.name, properties: propertiesOf(o) })
      }
      return
    }
    if (l.type !== 'tilelayer') return
    let data = l.data as number[] | string
    if (typeof data === 'string') {
      if (l.compression) wrong(`the layer ${l.name} is compressed. Choose CSV or Base64 (uncompressed) as its format.`)
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
      data = Array.from(new Uint32Array(bytes.buffer))
    }
    const used = new Set(data.filter(Boolean).map((g) => sets.find((s) => (g & 0x1fffffff) >= s.firstgid)))
    if (used.size > 1) wrong(`the layer ${l.name} uses tiles of several tilesets. Give each a layer of its own.`)
    const set = [...used][0]
    const grid = new TileMap({ columns: l.width, rows: l.height, tileWidth: m.tilewidth, tileHeight: m.tileheight, sheet: set ? sheetOf(set.name) : null })
    data.forEach((g, i) => {
      if (!g) return
      if (g & TURN) wrong(`the layer ${l.name} has a turned tile. Tiles can be flipped, but not turned.`)
      grid.set(i % l.width, Math.floor(i / l.width), (g & 0x1fffffff) - set.firstgid, (g & FLIP_X) !== 0, (g & FLIP_Y) !== 0)
    })
    const all = propertiesOf(l)
    const kindOf = (p: Record<string, unknown>): TileKind | null => {
      if (p.slope === undefined || p.slope === '') return p.solid ? 'solid' : p.oneWay ? 'one-way' : null
      const parts = String(p.slope).split(',').map((v) => (v.trim() ? Number(v) : NaN))
      if (parts.length !== 2 || !parts.every((v) => v >= 0 && v <= 1)) wrong(`the slope "${p.slope}" has to be two numbers from 0 to 1, such as "0,1".`)
      return { slope: [parts[0], parts[1]] }
    }
    for (const t of set?.tiles ?? []) { const kind = kindOf(propertiesOf(t)); if (kind) grid.setKind(t.id, kind) }
    const whole = kindOf(all)
    if (whole) for (let i = 0; i < data.length; i++) if (data[i]) grid.setKind(grid.get(i % l.width, Math.floor(i / l.width)), whole)
    layers[l.name] = grid
  }
  for (const l of m.layers) visit(l, 0, 0)
  return { width: m.width * m.tilewidth, height: m.height * m.tileheight, layers, objects }
}
