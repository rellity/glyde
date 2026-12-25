import { Canvas, type Pen } from 'glyde'
import { HEIGHT, WIDTH, type Arena } from './arenas'
import { CELL, FREE, WALL, type Court, type Item, type Roller } from './court'

export type Hex = `#${string}`
export const INK: Hex = '#241a3a', PAPER: Hex = '#fffaf0', DIM: Hex = '#6e6485'
/** They differ in how bright they are, too, for those who cannot tell some colors apart. */
export const TEAMS: readonly { name: string; color: Hex; dark: Hex; ink: Hex }[] = [
  { name: 'Pink', color: '#ff4d8d', dark: '#b3245c', ink: '#ffffff' },
  { name: 'Teal', color: '#17c3b2', dark: '#0c7d78', ink: '#10302e' },
  { name: 'Yellow', color: '#ffd23f', dark: '#c48a10', ink: '#3a2a05' },
  { name: 'Violet', color: '#6a4be8', dark: '#3f2a9c', ink: '#ffffff' },
]
const FLOORS: Record<string, { ground: Hex; line: Hex; wall: Hex; side: Hex }> = {
  'The court': { ground: '#f6ead2', line: '#e3d3b4', wall: '#ff9a62', side: '#c9603a' },
  'The pipes': { ground: '#e4ecf0', line: '#c6d3dc', wall: '#5b7f98', side: '#38546c' },
  'The cellar': { ground: '#d9d0e2', line: '#b9adc8', wall: '#7c5c8c', side: '#4c3560' },
}
export const floorOf = (arena: Arena) => FLOORS[arena.name]

/** Twice as fine as the world, so that the edges of paint stay sharp. */
const FINE = 2
let shown: Court | null = null
/** There is one floor at a time, so all rounds share its picture. If the graphics card forgets it, it comes back from the cells. */
const restore = (fine: number) => (g: Pen) => {
  shown?.floor.forEach((who, i) => {
    if (who >= WALL) return
    const [x, y] = shown!.middle(i)
    g.circle((x + WIDTH / 2) * fine, (y + HEIGHT / 2) * fine, CELL * 0.8 * fine, TEAMS[who].color)
  })
}
export const paper = new Canvas(WIDTH * FINE, HEIGHT * FINE, { restore: restore(FINE) })
/** The same, small: for the map on a phone and the flags, where the large one would look torn. */
export const map = new Canvas(WIDTH / 2, HEIGHT / 2, { restore: restore(0.5) })
/** Boards or tiles, for multiplying: white leaves the paint as it is. */
export const pattern = new Canvas(WIDTH, HEIGHT)

export function newFloor(court: Court): void {
  shown = court
  paper.clear()
  map.clear()
  const { line } = floorOf(court.arena), wide = court.arena.pipes.length ? 64 : court.arena.dark ? 48 : 32
  pattern.clear('#ffffff')
  pattern.draw((g) => {
    if (court.arena.sweeper) {
      for (let y = 0; y < HEIGHT; y += wide) {
        g.rect(WIDTH / 2, y, WIDTH, 2, line)
        for (let x = (y / wide % 3) * 70 + 30; x < WIDTH; x += 210) g.rect(x, y + wide / 2, 2, wide, line)
      }
      g.circle(WIDTH / 2, HEIGHT / 2, 70, '#ffffff00', { border: line, borderWidth: 5 })
      g.rect(WIDTH / 2, HEIGHT / 2, 5, HEIGHT, line)
    } else for (let y = 0; y < HEIGHT; y += wide) for (let x = 0; x < WIDTH; x += wide) {
      const odd = court.arena.dark && y / wide % 2 ? wide / 2 : 0
      g.rect(x + wide / 2 - odd, y + wide / 2, wide - 2, wide - 2, (x + y) / wide % 3 === 1 ? '#f1f1f1' : '#ffffff', { border: line, borderWidth: 1.5, radius: 3 })
    }
  })
}
export function paint(x: number, y: number, radius: number, who: number | null): void {
  for (const [canvas, fine] of [[paper, FINE], [map, 0.5]] as const) canvas.draw((g) => {
    const blot = () => g.circle((x + WIDTH / 2) * fine, (y + HEIGHT / 2) * fine, radius * fine, who === null ? '#ffffff' : TEAMS[who].color)
    if (who === null) g.blend('erase', blot)
    else blot()
  })
}

export function drawFloor(g: Pen, arena: Arena): void {
  g.rect(0, 0, WIDTH + 16, HEIGHT + 16, INK, { radius: 12 })
  g.rect(0, 0, WIDTH, HEIGHT, floorOf(arena).ground)
  g.image(paper, 0, 0, { scale: 1 / FINE })
  // The boards show through the paint.
  g.blend('multiply', () => g.image(pattern, 0, 0))
  for (const pair of arena.pipes) for (const [x, y] of pair) {
    g.circle(x, y, 20, '#38546c')
    g.circle(x, y, 16, '#5b7f98')
    g.circle(x, y, 13, '#131a2a')
  }
}
const HIGH = 9
export function drawWalls(g: Pen, arena: Arena): void {
  const { wall, side } = floorOf(arena)
  for (const [x, y, w, h] of arena.walls) g.rect(x + 4, y + 6, w, h, '#241a3a30', { radius: 6 })
  for (const [x, y, w, h] of arena.walls) {
    g.rect(x, y, w, h, side, { radius: 5 })
    g.rect(x, y - HIGH / 2, w, h - HIGH, wall, { radius: 5, border: '#ffffff50', borderWidth: 1.5 })
  }
}

export function drawRoller(g: Pen, r: Roller, time: number, tag: string | null, first: boolean): void {
  const { color, dark } = TEAMS[r.id]
  g.circle(3, 5, 12, '#241a3a40')
  g.at({ rotation: r.angle }, () => {
    const long = r.brush * 1.9
    if (r.dash > 0) for (const y of [-7, 0, 7]) g.line([-14, y, -30 - Math.abs(y) * -1, y], '#ffffffa0', { width: 3 })
    // The drum in front, with grooves that turn as it rolls.
    g.rect(12, 0, 9, long, dark, { radius: 4 })
    for (let i = 0; i < 3; i++) {
      const turn = ((r.rolled / 5 + i) % 3) / 3
      g.rect(8.5 + turn * 7, 0, 1.4, long - 5, '#ffffff70')
    }
    g.circle(0, 0, 10.5, color, { border: '#ffffff', borderWidth: 2 })
    for (const y of [-4, 4]) {
      if (r.dizzy > 0) { g.line([1, y - 2, 5, y + 2], INK, { width: 1.6 }); g.line([1, y + 2, 5, y - 2], INK, { width: 1.6 }); continue }
      g.circle(3, y, 3, '#ffffff')
      g.circle(4.2, y, 1.6, INK)
    }
  })
  if (r.dizzy > 0) for (let i = 0; i < 3; i++) { const a = time * 7 + i * 2.1; g.circle(Math.cos(a) * 13, -13 + Math.sin(a) * 4, 2.2, '#ffd23f', { border: INK, borderWidth: 0.7 }) }
  else if (first) g.polygon([-7, -14, -8, -23, -3.5, -18.5, 0, -25, 3.5, -18.5, 8, -23, 7, -14], '#ffc21a')
  if (tag) g.text(tag, 0, first && r.dizzy === 0 ? -31 : -20, { size: 11, weight: 800, color: '#ffffff', shadow: INK })
}

export function drawItem(g: Pen, item: Item, time: number): void {
  const grow = Math.min(1, item.age * 4), bob = Math.sin(time * 4 + item.x) * 2
  g.circle(item.x + 2, item.y + 7, 10 * grow, '#241a3a30')
  g.at({ x: item.x, y: item.y + bob, scale: grow }, () => {
    g.circle(0, 0, 13, PAPER, { border: INK, borderWidth: 2 })
    if (item.kind === 'splash') {
      g.circle(0, 2, 5.5, '#ff7b3a')
      g.polygon([-4.8, -0.5, 0, -9, 4.8, -0.5], '#ff7b3a')
    } else {
      g.rect(0, -3, 17, 6, '#ff7b3a', { radius: 3 })
      g.rect(0, 4, 2.5, 8, INK)
    }
  })
}

export function drawSweeper(g: Pen, x: number, y: number, time: number): void {
  g.circle(x + 4, y + 6, 24, '#241a3a40')
  g.at({ x, y, rotation: time * 5 }, () => {
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; g.line([Math.cos(a) * 12, Math.sin(a) * 12, Math.cos(a + 0.25) * 24, Math.sin(a + 0.25) * 24], i % 2 ? '#8fd3ff' : '#ffffff', { width: 4 }) }
  })
  g.circle(x, y, 15, '#3d4a66', { border: '#ffffff', borderWidth: 2 })
  g.circle(x, y, 5, Math.sin(time * 9) > 0 ? '#ff5a4a' : '#7a2f34')
}
