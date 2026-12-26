import { Circle, Particles, Physics, Scene, type Pointer } from 'glyde'

export class Sparks extends Scene {
  private sparks = this.add(new Particles({
    life: [0.4, 0.9], speed: [60, 320], size: [4, 8], sizeTo: 0, drag: 2.5, gravity: { x: 0, y: 500 },
    colors: ['#ffffff', '#ffd60a', '#ff7a1a', '#ff7a1a00'], z: 1,
  }))
  private smoke = this.add(new Particles({
    life: [0.6, 1.2], speed: [4, 20], size: [4, 8], sizeTo: 22, gravity: { x: 0, y: -40 },
    colors: ['#ffffff44', '#ffffff00'], z: -1,
  }))
  private comet = this.add(new Circle(9, '#ffd60a', { x: -120, y: -60 }))
  private physics = new Physics({ gravity: { x: 0, y: 260 }, bounds: { left: -180, top: -130, right: 180, bottom: 130 } })

  enter() { this.physics.add(this.comet, { radius: 9, vx: 190, bounce: 1 }) }

  step(dt: number) {
    this.physics.step(dt)
    const { x, y } = this.comet
    this.smoke.stream(x, y, 70, dt)
    this.sparks.stream(x, y, 25, dt, { speed: [5, 50] })
  }

  pointerDown(p: Pointer) {
    this.sparks.burst(p.x, p.y, 90)
    this.camera.shake(9, 0.4)
  }
}
