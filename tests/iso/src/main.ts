// A piece of land with a house, for tests/iso.mjs.
import { Body, facing, hash, isometric, Light, noise, Physics, Scene, Seen, Sprite, Transform, type Game, type Pointer } from 'glyde'
import deer from '../../../firstsnow/art/deer.aseprite'
import hunter from '../../../firstsnow/art/hunter.aseprite'
import { hide, house } from '../../../firstsnow/src/build'
import { landSheets, makeLand } from '../../../firstsnow/src/look'

export class Place extends Scene {
  assets = [...landSheets, hunter.sheet, deer.sheet]
  background = '#1b2330' as const
  view = isometric({ tile: 32, width: 64, height: 32, level: 48 })
  land = makeLand({ columns: 40, rows: 40, levels: 3 })
  systems = [new Physics({ gravity: { x: 0, y: 0 } })]
  hero = this.world.spawn(Transform.with({ x: 20.5 * 32, y: 24 * 32 }), Body.with({ radius: 8 }), Sprite.with({ sheet: hunter.sheet, anchorY: 46 / 60 }))
  angle = 0.9
  want = { x: 0, y: 0 }
  time = 0
  mouse: Pointer | null = null
  enter() {
    const { land } = this
    for (let r = 0; r < 40; r++) for (let c = 0; c < 40; c++) {
      land.ground(c, r, r > 33 && r < 37 ? 'water' : c === 20 && r > 21 ? 'path' : noise(c / 5, r / 5) > 0.6 ? 'dry' : 'grass')
      if (Math.hypot(c - 20, r - 20) > 9 && r < 32 && hash(c, r) < 0.3) land.put(c, r, hash(c, r + 50) < 0.7 ? 'pine' : 'birch')
      else if (Math.hypot(c - 20, r - 20) > 6 && r !== 34 && hash(c, r) < 0.4) land.put(c, r, hash(c, r) < 0.33 ? 'bush' : hash(c, r) < 0.36 ? 'tall' : 'flowers')
    }
    land.ground(20, 34, 'bridge').ground(20, 35, 'bridge').ground(20, 36, 'bridge')
    house(land, { column: 17, row: 15, width: 6, depth: 6, floors: 2, doors: [[3, 5, 'south']], windows: [[1, 5, 'south'], [5, 2, 'east'], [5, 4, 'east'], [4, 5, 'south', 1], [1, 5, 'south', 1], [5, 3, 'east', 1]] })
    land.setOpen(20, 20, 'south', true)
    land.wall(20, 15, 'west', 'logs').wall(20, 16, 'west', 'door').wall(20, 17, 'west', 'logs').wall(17, 18, 'north', 'logs').wall(18, 18, 'north', 'logs').wall(19, 18, 'north', 'logs')
    land.stairs(17, 20, 'north', 'stairs').put(21, 15, 'cupboard', { way: 'south' }).put(22, 17, 'table').put(18, 15, 'stove').put(22, 20, 'chest', { way: 'west' })
    land.put(18, 15, 'bed', { level: 1 })
    hide(land, 26, 24)
    land.put(24, 18, 'smokehouse').put(15, 22, 'woodpile').put(14, 19, 'well')
    for (const [x, y] of [[25, 26], [27, 28], [16, 27]]) this.world.spawn(Transform.with({ x: x * 32, y: y * 32 }), Body.with({ radius: 9 }), Seen, Sprite.with({ sheet: deer.sheet, frame: deer.clips['idle-1'].frames[0], anchorY: 58 / 76 }))
    land.follow = this.hero
    this.camera.follow(this.hero, { smooth: 0.1 })
    this.camera.zoom = 1
  }
  pointerMove(p: Pointer) { this.mouse = p }
  step(dt: number) {
    const b = this.hero.get(Body), { want } = this
    b.vx = want.x * 90; b.vy = want.y * 90
    this.time += dt
    if (want.x || want.y) this.angle = Math.atan2(want.y, want.x)
    const clip = hunter.clips[`${want.x || want.y ? 'walk' : 'idle'}-${facing(this.angle)}`]
    this.hero.get(Sprite).frame = clip.frames[Math.floor(this.time * 10) % clip.frames.length]
    if (this.land.sight) this.land.sight.looks = this.angle
  }
  /** Evening, with a lamp and only what the hunter sees. */
  dark() {
    this.land.sky = '#5a6cab'
    this.hero.add(Light.with({ radius: 190, color: 0xff7ac0ff }))
    this.world.spawn(Transform.with({ x: 18.5 * 32, y: 16.4 * 32 }), Light.with({ radius: 150, color: 0xff3c8cff }))
    this.land.sight = { from: this.hero, looks: this.angle }
  }
}
export default class Test { title = "Land"; splash() { return } main(game: Game) { Object.assign(globalThis, { game }); void game.go(Place) } }
