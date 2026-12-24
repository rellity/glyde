import { Backdrop, circle, color, line, rect, Scene, Sheet, Trail, trails, Transform } from 'glyde'
import starsPng from './stars.png'

const stars = new Sheet(starsPng)
const paints = ['#ff7a1a', '#4a7dff', '#ffd60a'] as const

export class Comets extends Scene {
  assets = [stars]
  night = this.world.spawn(Transform, rect(4000, 4000, '#070b1f', { z: -200 }))
  far = this.world.spawn(Transform.with({ scale: 2 }), Backdrop.with({ sheet: stars, follow: 0.1, repeat: 'both', driftX: -4, tint: 0x80ffffff }))
  near = this.world.spawn(Transform.with({ scale: 4 }), Backdrop.with({ sheet: stars, follow: 0.4, repeat: 'both', driftX: -14 }))
  orbit = this.world.spawn(Transform, line(Array.from({ length: 48 }, (_, i) => {
    const a = Math.floor(i / 2) / 24 * Math.PI * 2
    return i % 2 ? Math.sin(a) * 70 : Math.cos(a) * 130
  }), '#ffffff30', { width: 2, closed: true }))
  private comets = paints.map((paint, i) => this.world.spawn(
    Transform,
    // Where they meet, their light adds up.
    circle(16, paint, { glow: true }),
    Trail.with({ seconds: 0.9, width: 26, color: color(paint), colorTo: 0, glow: true }),
  ))
  systems = [trails]

  step() {
    this.comets.forEach((comet, i) => {
      const turn = this.steps / 60 * (1 + i * 0.13) + i * 2.1
      Object.assign(comet.get(Transform), { x: Math.cos(turn) * 130, y: Math.sin(turn) * 70 })
    })
  }

  frame() { this.camera.x = Math.sin(this.steps / 200) * 30 }
}
