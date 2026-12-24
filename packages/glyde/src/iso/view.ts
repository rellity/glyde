// A world that is flat, and seen at an angle from above. The game counts in the
// world as always, and only pictures and pointers go through here.

import type { Scene } from '../scene'
import type { Atlas } from '../gpu/atlas'
import type { Quads } from '../gpu/quads'
import type { WorldView } from '../view'
import { Painter } from './paint'

export interface IsometricOptions {
  /** Side of a tile in the world. */
  tile?: number
  /** Size of a tile in the picture. It is a diamond, usually twice as wide as high. */
  width?: number
  height?: number
  /** How far a floor is above the one below it, in the picture. Walls should be as high. */
  level?: number
}

/** The `view` of a scene that is seen at an angle. +x goes down to the right, and +y down to the left. */
export class Isometric implements WorldView {
  readonly tile: number
  readonly width: number
  readonly height: number
  readonly level: number
  private painter = new Painter(this)
  constructor({ tile = 32, width = 64, height = width / 2, level = 48 }: IsometricOptions = {}) {
    this.tile = tile; this.width = width; this.height = height; this.level = level
  }

  /** Where a place in the world is in the flat picture. */
  project(x: number, y: number, level = 0, up = 0): { x: number; y: number } {
    const { tile } = this
    return { x: (x - y) / tile * this.width / 2, y: (x + y) / tile * this.height / 2 - level * this.level - up }
  }
  /** The place on a floor that is seen at a point of the picture. */
  unproject(x: number, y: number, level = 0): { x: number; y: number } {
    const across = x / this.width * this.tile, down = (y + level * this.level) / this.height * this.tile
    return { x: down + across, y: down - across }
  }

  side(x: number, y: number): number { return (x - y) * Math.SQRT1_2 }

  /** The scene calls this to draw itself. */
  paint(scene: Scene, quads: Quads, blend: number, atlas: Atlas | null, dpr: number): boolean { return this.painter.paint(scene, quads, blend, atlas, dpr) }
}

/** For `view` in a scene: the world is seen at an angle, as if it had depth. */
export const isometric = (options?: IsometricOptions): Isometric => new Isometric(options)

/**
 * Which of `count` pictures shows someone who looks at `angle`. Number 0 looks
 * along +x, and each next one is turned a bit further, as angles are.
 */
export const facing = (angle: number, count = 8): number => {
  const part = Math.PI * 2 / count
  return ((Math.round(angle / part) % count) + count) % count
}
