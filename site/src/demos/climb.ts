import { Body, Mover, rect, Scene, Sheet, TileMap, Tiles, Transform } from 'glyde'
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
  private map = this.world.spawn(Transform.with({ x: -192, y: -120 }), Tiles.with({ map: level }))
  private hero = this.world.spawn(
    Transform.with({ x: level.find('@')[0].x - 192, y: 40 }),
    Body.with({ width: 16, height: 20, mass: 0 }),
    rect(16, 20, '#ffd60a', { radius: 4, z: 1 }),
  )
  private mover = new Mover(this.hero)
  private touch = 0

  step(dt: number) {
    const { input, mover } = this
    mover.vx = (input.axis('left', 'right') || this.touch) * 130
    mover.vy += 1000 * dt
    // Forgiving: a little too early or too late still counts.
    if (input.pressed('jump', 0.1) && mover.air < 0.08) { mover.vy = -400; mover.air = 1 }
    mover.drop = input.down('down')
    mover.move(dt)
    const at = this.hero.get(Transform), { x } = this.map.get(Transform)
    at.x = Math.max(x + 8, Math.min(x + level.width - 8, at.x))
  }

  // Without a keyboard: hold on one side to run there, and each touch jumps.
  pointerDown(p: { x: number }) { this.touch = Math.sign(p.x - this.hero.get(Transform).x); this.input.press('jump') }
  pointerUp() { this.touch = 0; this.input.release('jump') }
}
