import { Body, circle, Line, line, path, ray, rect, Scene, TileMap, Tiles, Transform } from 'glyde'

const museum = TileMap.fromText([
  '############',
  '#..........#',
  '#..##..#...#',
  '#..##..#...#',
  '#......#...#',
  '#..#.......#',
  '#..####..#.#',
  '#........#.#',
  '#..##......#',
  '#..##..##..#',
  '#..........#',
  '############',
], { '#': { tile: 0, kind: 'solid' } }, { tileWidth: 30 })
/** The map's corner, so that its middle is at 0, 0. */
const LEFT = -180, TOP = -180

export class Guard extends Scene {
  private floor = this.world.spawn(Transform.with({ x: LEFT, y: TOP }), Tiles.with({ map: museum }))
  private way = this.world.spawn(Transform, line([], '#ffffff60', { width: 3 }))
  private light = Array.from({ length: 61 }, () => this.world.spawn(Transform, line([], '#ffd60a2a', { width: 9, glow: true })))
  private guard = this.world.spawn(Transform.with({ x: -135, y: -135 }), Body.with({ radius: 9, mass: 0 }), circle(9, '#ffffff', { z: 1 }))
  private todo: { x: number; y: number }[] = []
  private looks = 0

  enter() {
    for (let row = 0; row < museum.rows; row++) for (let column = 0; column < museum.columns; column++) {
      if (museum.kind(column, row) !== 'solid') continue
      const { x, y } = museum.middle(column, row)
      this.world.spawn(Transform.with({ x: x + LEFT, y: y + TOP }), rect(30, 30, '#101a6b', { z: 2 }))
    }
    this.goTo(135, 135)
  }

  private goTo(x: number, y: number) {
    const at = this.guard.get(Transform)
    const way = path(museum, { x: at.x - LEFT, y: at.y - TOP }, { x: x - LEFT, y: y - TOP }, { size: 20 })
    this.todo = (way ?? []).map((p) => ({ x: p.x + LEFT, y: p.y + TOP }))
  }

  step(dt: number) {
    const at = this.guard.get(Transform)
    const next = this.todo[0]
    if (next) {
      const x = next.x - at.x, y = next.y - at.y, far = Math.hypot(x, y)
      const go = Math.min(far, 90 * dt)
      if (far > 0.01) {
        at.x += x / far * go
        at.y += y / far * go
        // Turn the short way round.
        const turn = Math.atan2(y, x) - this.looks
        this.looks += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 8)
      } else this.todo.shift()
    }
    this.way.get(Line).points = [at.x, at.y, ...this.todo.flatMap((p) => [p.x, p.y])]
    // Each line ends where a ray hits a wall.
    this.light.forEach((beam, i) => {
      const angle = this.looks + (i / 60 - 0.5) * 1.2
      const end = { x: at.x + Math.cos(angle) * 150, y: at.y + Math.sin(angle) * 150 }
      const { x, y } = ray(this.world, at, end) ?? end
      beam.get(Line).points = [at.x, at.y, x, y]
    })
  }

  pointerDown(p: { x: number; y: number }) { this.goTo(p.x, p.y) }
}
