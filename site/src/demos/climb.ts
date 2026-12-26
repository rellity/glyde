import { Mover, Physics, Rect, Scene, Sheet, TileMap, Tiles } from 'glyde'
import tilesPng from '../../../platformer/art/tiles.png'

const sheet = new Sheet(tilesPng, { frameWidth: 16, frameHeight: 16 })

const level = TileMap.fromText([
  '................',
  '................',
  '..........===...',
  '................',
  '.....===........',
  '................',
  '...........##...',
  '.@.....#...%%...',
  '################',
  '%%%%%%%%%%%%%%%%',
], {
  '#': { tile: 1, kind: 'solid' },
  '%': { tile: 5, kind: 'solid' },
  '=': { tile: 9, kind: 'one-way' },
}, { tileWidth: 24, sheet })

export class Climb extends Scene {
  assets = [sheet]
  actions = {
    left: ['ArrowLeft', 'KeyA', 'StickLeft'], right: ['ArrowRight', 'KeyD', 'StickRight'],
    down: ['ArrowDown', 'KeyS', 'StickDown'], jump: ['Space', 'ArrowUp', 'KeyW', 'PadA'],
  }
  private physics = new Physics()
  private map = this.physics.tiles(this.add(new Tiles(level, { x: -192, y: -120 })))
  private hero = this.add(new Rect(16, 20, '#ffd60a', { x: level.find('@')[0].x - 192, y: 40, radius: 4 }))
  private mover = new Mover(this.physics.add(this.hero, { width: 16, height: 20, mass: 0 }))
  private touch = 0

  step(dt: number) {
    const { input, mover, hero, map } = this
    mover.vx = (input.axis('left', 'right') || this.touch) * 130
    mover.vy += 1000 * dt
    // Forgiving: a little too early or too late still counts.
    if (input.pressed('jump', 0.1) && mover.air < 0.08) { mover.vy = -400; mover.air = 1 }
    mover.drop = input.down('down')
    mover.move(dt)
    hero.x = Math.max(map.x + 8, Math.min(map.x + level.width - 8, hero.x))
  }

  // Without a keyboard: hold on one side to run there, and each touch jumps.
  pointerDown(p: { x: number }) { this.touch = Math.sign(p.x - this.hero.x); this.input.press('jump') }
  pointerUp() { this.touch = 0; this.input.release('jump') }
}
