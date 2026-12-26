// Where they fight. It is painted once, and only the stars go on.

import { alpha, Canvas, Drawing, hash, Sprite, type Pen } from 'glyde'
import { glow, sky } from './fills'

const WIDTH = 900, HEIGHT = 420, FINE = 2.8
const paint = (g: Pen): void => g.rect(WIDTH * FINE / 2, HEIGHT * FINE / 2, WIDTH * FINE, HEIGHT * FINE, '#ffffff', { shader: sky })
const picture = new Canvas(WIDTH * FINE, HEIGHT * FINE, { restore: paint })
picture.draw(paint)

export class Backdrop extends Sprite {
  private time = 0
  constructor() {
    super(picture, { y: -20, width: WIDTH, height: HEIGHT, z: -1000 })
    this.add(new Drawing((g) => {
      for (let i = 0; i < 90; i++) {
        // Fewer where the sky is bright
        const high = hash(i, 2) ** 1.6, shine = (0.6 + 0.4 * Math.sin(this.time * 2 + i * 2.4)) * (1 - high * 0.85)
        g.circle((hash(i, 1) - 0.5) * this.width, high * 130 - HEIGHT / 2, 1.4 + hash(i, 3) * 1.8, alpha('#fff4e4', shine), { shader: glow })
      }
    }, { z: 1 }))
  }
  live(dt: number): void { this.time += dt }
}
