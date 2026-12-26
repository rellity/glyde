import { Backdrop, Circle, Line, Rect, Scene, Sheet, Trail } from 'glyde'
import starsPng from './stars.png'

const stars = new Sheet(starsPng)
const paints = ['#ff7a1a', '#4a7dff', '#ffd60a'] as const

export class Comets extends Scene {
  assets = [stars]
  private comets: Circle[] = []

  enter() {
    this.add(new Rect(4000, 4000, '#070b1f', { z: -200 }))
    this.add(new Backdrop(stars, { scale: 2, follow: 0.1, repeat: 'both', driftX: -4, tint: '#ffffff80' }))
    this.add(new Backdrop(stars, { scale: 4, follow: 0.4, repeat: 'both', driftX: -14 }))
    const orbit = Array.from({ length: 24 }, (_, i) => i / 24 * Math.PI * 2).flatMap((a) => [Math.cos(a) * 130, Math.sin(a) * 70])
    this.add(new Line(orbit, '#ffffff30', { width: 2, closed: true }))
    for (const paint of paints) {
      // Where they meet, their light adds up.
      const comet = this.add(new Circle(16, paint, { glow: true }))
      comet.add(new Trail({ seconds: 0.9, width: 26, color: paint, colorTo: 0, glow: true }))
      this.comets.push(comet)
    }
  }

  step() {
    this.comets.forEach((comet, i) => {
      const turn = this.steps / 60 * (1 + i * 0.13) + i * 2.1
      comet.x = Math.cos(turn) * 130
      comet.y = Math.sin(turn) * 70
    })
  }

  frame() { this.camera.x = Math.sin(this.steps / 200) * 30 }
}
