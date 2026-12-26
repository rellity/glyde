import { Circle, Line, path, Physics, Rect, Scene, TileMap, Tiles } from 'glyde'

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
  private physics = new Physics()
  private way = this.add(new Line([], '#ffffff60', { width: 3 }))
  private light = Array.from({ length: 61 }, () => this.add(new Line([], '#ffd60a2a', { width: 9, glow: true })))
  private guard = this.add(new Circle(9, '#ffffff', { x: -135, y: -135 }))
  private todo: { x: number; y: number }[] = []
  private looks = 0

  enter() {
    this.physics.tiles(new Tiles(museum, { x: LEFT, y: TOP }))
    for (let row = 0; row < museum.rows; row++) for (let column = 0; column < museum.columns; column++) {
      if (museum.kind(column, row) !== 'solid') continue
      const { x, y } = museum.middle(column, row)
      this.add(new Rect(30, 30, '#101a6b', { x: x + LEFT, y: y + TOP }))
    }
    this.goTo(135, 135)
  }

  private goTo(x: number, y: number) {
    const { guard } = this
    const way = path(museum, { x: guard.x - LEFT, y: guard.y - TOP }, { x: x - LEFT, y: y - TOP }, { size: 20 })
    this.todo = (way ?? []).map((p) => ({ x: p.x + LEFT, y: p.y + TOP }))
  }

  step(dt: number) {
    const { guard } = this
    const next = this.todo[0]
    if (next) {
      const x = next.x - guard.x, y = next.y - guard.y, far = Math.hypot(x, y)
      const go = Math.min(far, 90 * dt)
      if (far > 0.01) {
        guard.x += x / far * go
        guard.y += y / far * go
        // Turn the short way round.
        const turn = Math.atan2(y, x) - this.looks
        this.looks += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 8)
      } else this.todo.shift()
    }
    this.way.points = [guard.x, guard.y, ...this.todo.flatMap((p) => [p.x, p.y])]
    // Each line ends where a ray hits a wall.
    this.light.forEach((beam, i) => {
      const angle = this.looks + (i / 60 - 0.5) * 1.2
      const end = { x: guard.x + Math.cos(angle) * 150, y: guard.y + Math.sin(angle) * 150 }
      const { x, y } = this.physics.ray(guard, end) ?? end
      beam.points = [guard.x, guard.y, x, y]
    })
  }

  pointerDown(p: { x: number; y: number }) { this.goTo(p.x, p.y) }
}
