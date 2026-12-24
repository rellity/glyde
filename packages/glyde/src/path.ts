import type { TileMap } from './tiles'

interface Point { x: number; y: number }
export interface PathOptions {
  /** How wide and high the one who walks is. A large one does not fit through narrow gaps. */
  size?: number
  /** Without diagonals it goes only left, right, up and down. */
  diagonal?: boolean
}

const EDGE = 1e-6

/**
 * The shortest way around solid tiles, for games that are seen from above: the
 * corners where it turns, and at the end `to`. Null if there is none. Points are
 * counted from the corner of the map, as in `map.at`. If `to` is so close to a
 * wall that `size` does not fit there, the way ends next to it.
 */
export function path(map: TileMap, from: Point, to: Point, { size = 0, diagonal = true }: PathOptions = {}): Point[] | null {
  const { tileWidth: w, tileHeight: h } = map
  // Someone two tiles wide walks on the lines between tiles, so a place is the
  // first of all tiles that are covered, and its middle is the middle of them.
  const wide = Math.max(1, Math.ceil(size / w - EDGE)), high = Math.max(1, Math.ceil(size / h - EDGE))
  const columns = map.columns - wide + 1, rows = map.rows - high + 1
  if (columns < 1 || rows < 1) return null
  const blocked = (column: number, row: number) => {
    if (column < 0 || row < 0 || column >= map.columns || row >= map.rows) return true
    const code = map.code(column, row)
    return code !== 0 && code !== 2
  }
  /** 0 is not known yet, 1 free, 2 not. */
  const known = new Uint8Array(columns * rows)
  const free = (c: number, r: number): boolean => {
    if (c < 0 || r < 0 || c >= columns || r >= rows) return false
    const i = r * columns + c
    if (!known[i]) {
      known[i] = 1
      for (let y = r; y < r + high; y++) for (let x = c; x < c + wide; x++) if (blocked(x, y)) known[i] = 2
    }
    return known[i] === 1
  }
  const middle = (i: number): Point => ({ x: (i % columns + wide / 2) * w, y: (Math.floor(i / columns) + high / 2) * h })

  /** Can it go straight from a to b? */
  const half = Math.max(0, size / 2 - EDGE)
  const clear = (a: Point, b: Point): boolean => {
    const dx = b.x - a.x, dy = b.y - a.y
    const top = Math.floor((Math.min(a.y, b.y) - half) / h), bottom = Math.floor((Math.max(a.y, b.y) + half) / h)
    for (let row = top; row <= bottom; row++) {
      // The part of the way on which it touches this row.
      let t0 = 0, t1 = 1
      if (Math.abs(dy) > 1e-12) {
        const one = (row * h - half - a.y) / dy, two = ((row + 1) * h + half - a.y) / dy
        t0 = Math.max(0, Math.min(one, two)); t1 = Math.min(1, Math.max(one, two))
        if (t0 > t1) continue
      }
      const x0 = a.x + dx * t0, x1 = a.x + dx * t1
      const right = Math.floor((Math.max(x0, x1) + half) / w)
      for (let column = Math.floor((Math.min(x0, x1) - half) / w); column <= right; column++) if (blocked(column, row)) return false
    }
    return true
  }
  /** The nearest place to a point, best one with a free way to it. Of two that are as near, the one on the side of `other`. */
  const near = (p: Point, other: Point): { place: number; clear: boolean } | null => {
    const c = Math.floor(p.x / w - wide / 2), r = Math.floor(p.y / h - high / 2)
    let best = -1, least = Infinity, open = false
    for (let y = r - 1; y <= r + 2; y++) for (let x = c - 1; x <= c + 2; x++) {
      if (!free(x, y)) continue
      const at = middle(y * columns + x)
      const straight = clear(p, at), far = Math.hypot(at.x - p.x, at.y - p.y) + Math.hypot(at.x - other.x, at.y - other.y) * 1e-3
      if (straight === open ? far < least : straight) { best = y * columns + x; least = far; open = straight }
    }
    return best < 0 ? null : { place: best, clear: open }
  }

  if (diagonal && clear(from, to)) return [{ x: to.x, y: to.y }]
  const start = near(from, to), end = near(to, from)
  if (!start || !end) return null

  // A*: always go on from the place where the whole way looks shortest.
  const goal = end.place, goalC = goal % columns, goalR = Math.floor(goal / columns)
  const cost = new Float64Array(columns * rows).fill(Infinity)
  const before = new Int32Array(columns * rows).fill(-1)
  const done = new Uint8Array(columns * rows)
  const across = Math.hypot(w, h)
  const guess = (i: number) => {
    const c = Math.abs(i % columns - goalC), r = Math.abs(Math.floor(i / columns) - goalR)
    if (!diagonal) return c * w + r * h
    const both = Math.min(c, r)
    return both * across + (c - both) * w + (r - both) * h
  }
  const heap = new Heap()
  cost[start.place] = 0
  heap.push(start.place, guess(start.place))
  while (heap.size) {
    const i = heap.pop()
    if (done[i]) continue
    if (i === goal) break
    done[i] = 1
    const c = i % columns, r = Math.floor(i / columns)
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
      if ((!x && !y) || (x && y && !diagonal) || !free(c + x, r + y)) continue
      // Not through the corner of a wall.
      if (x && y && !(free(c + x, r) && free(c, r + y))) continue
      const j = i + y * columns + x
      const all = cost[i] + (x && y ? across : x ? w : h)
      if (all >= cost[j] - 1e-9) continue
      cost[j] = all
      before[j] = i
      heap.push(j, all + guess(j))
    }
  }
  if (cost[goal] === Infinity) return null

  const points: Point[] = []
  for (let i = goal; i >= 0; i = before[i]) points.push(middle(i))
  points.reverse()
  if (end.clear) points.push({ x: to.x, y: to.y })
  if (!diagonal) {
    // Only where it turns.
    return points.filter((p, i) => {
      const a = i ? points[i - 1] : from, b = points[i + 1]
      return !b || !((a.x === p.x && p.x === b.x) || (a.y === p.y && p.y === b.y))
    })
  }
  // Leave out each corner that is not needed.
  const out: Point[] = []
  let at: Point = from
  for (let i = 0; i < points.length;) {
    let next = i
    while (next + 1 < points.length && clear(at, points[next + 1])) next++
    at = points[next]
    out.push(at)
    i = next + 1
  }
  return out
}

/** Numbers, of which the one with the least rank comes first. */
class Heap {
  private items: number[] = []
  private ranks: number[] = []
  get size(): number { return this.items.length }
  push(item: number, rank: number): void {
    const { items, ranks } = this
    let i = items.length
    while (i > 0) {
      const up = (i - 1) >> 1
      if (ranks[up] <= rank) break
      items[i] = items[up]; ranks[i] = ranks[up]
      i = up
    }
    items[i] = item; ranks[i] = rank
  }
  pop(): number {
    const { items, ranks } = this
    const first = items[0], item = items.pop()!, rank = ranks.pop()!
    const count = items.length
    if (!count) return first
    let i = 0
    for (;;) {
      let down = i * 2 + 1
      if (down >= count) break
      if (down + 1 < count && ranks[down + 1] < ranks[down]) down++
      if (ranks[down] >= rank) break
      items[i] = items[down]; ranks[i] = ranks[down]
      i = down
    }
    items[i] = item; ranks[i] = rank
    return first
  }
}
