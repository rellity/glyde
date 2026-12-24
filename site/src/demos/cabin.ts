import { Body, facing, isometric, Land, Light, noise, Physics, Scene, Sheet, Sprite, Transform, type LandPoint } from 'glyde'
import groundPng from '../../../firstsnow/art/ground.png'
import hunter from '../../../firstsnow/art/hunter.aseprite'
import roofsPng from '../../../firstsnow/art/roofs.png'
import treesPng from '../../../firstsnow/art/trees.png'
import wallsPng from '../../../firstsnow/art/walls.png'

const ground = new Sheet(groundPng, { frameWidth: 64, frameHeight: 34 })
const walls = new Sheet(wallsPng, { frameWidth: 64, frameHeight: 96 })
const roofs = new Sheet(roofsPng, { frameWidth: 96, frameHeight: 128 })
const trees = new Sheet(treesPng, { frameWidth: 96, frameHeight: 160 })

const logs = { sheet: walls, cut: [2, 3], post: [10, 11] } as const
const kinds = {
  grass: { ground: [0, 1, 2, 3, 4, 5], patchy: 0.4 }, plank: { ground: [16, 17] },
  logs: { ...logs, wall: [0, 1] }, window: { ...logs, wall: [4, 5], clear: true },
  door: { ...logs, wall: [6, 7], open: [8, 9], cut: [14, 15], cutOpen: [16, 17] },
  back: { sheet: roofs, object: 0 }, backHigh: { sheet: roofs, object: 1 }, front: { sheet: roofs, object: 3 }, frontHigh: { sheet: roofs, object: 4 },
  pine: { sheet: trees, object: [0, 1, 2, 3], solid: 0.5 },
} as const

export class Cabin extends Scene {
  assets = [ground, walls, roofs, trees, hunter.sheet]
  view = isometric({ tile: 32, width: 64, height: 32, level: 48 })
  land = new Land({ kinds, sheet: ground, columns: 24, rows: 24 })
  systems = [new Physics({ gravity: { x: 0, y: 0 } })]
  private hero = this.world.spawn(Transform.with({ x: 400, y: 530 }), Body.with({ radius: 8 }), Sprite.with({ sheet: hunter.sheet, anchorY: 58 / 72 }), Light.with({ radius: 170, color: 0xff8ac8ff }))
  private way: LandPoint[] = []
  private looks = Math.PI / 4
  private time = 0

  enter() {
    const { land } = this
    for (let r = 0; r < 24; r++) for (let c = 0; c < 24; c++) {
      land.ground(c, r, 'grass')
      if (Math.hypot(c - 12, r - 13) > 6 + noise(c, r) * 3) land.put(c, r, 'pine')
    }
    for (let i = 0; i < 4; i++) {
      for (let r = 9; r < 13; r++) land.ground(10 + i, r, 'plank')
      land.wall(10 + i, 9, 'north', 'logs').wall(10 + i, 12, 'south', i === 2 ? 'door' : 'logs')
      land.wall(10, 9 + i, 'west', 'logs').wall(13, 9 + i, 'east', i === 1 ? 'window' : 'logs')
      land.put(10 + i, 9, 'back', { level: 1 }).put(10 + i, 10, 'backHigh', { level: 1 }).put(10 + i, 11, 'frontHigh', { level: 1 }).put(10 + i, 12, 'front', { level: 1 })
    }
    land.setOpen(12, 12, 'south', true)
    land.follow = this.hero                 // the house opens when the hunter walks in
    land.sky = '#6a78b8'
    this.world.spawn(Transform.with({ x: 350, y: 320 }), Light.with({ radius: 150, color: 0xff4a9cff }))
  }

  pointerDown(p: { x: number; y: number }) { this.way = this.land.path(this.hero.get(Transform), p, { size: 18 }) ?? [] }

  step(dt: number) {
    const at = this.hero.get(Transform), body = this.hero.get(Body), next = this.way[0]
    const x = next ? next.x - at.x : 0, y = next ? next.y - at.y : 0, far = Math.hypot(x, y)
    if (next && far < 3) this.way.shift()
    const speed = far >= 3 ? 80 / far : 0
    body.vx = x * speed
    body.vy = y * speed
    if (speed) this.looks = Math.atan2(y, x)
    this.time += dt
    const { frames } = hunter.clips[`${speed ? 'walk' : 'idle'}-${facing(this.looks)}`]
    this.hero.get(Sprite).frame = frames[Math.floor(this.time * (speed ? 10 : 2)) % frames.length]
  }
}
