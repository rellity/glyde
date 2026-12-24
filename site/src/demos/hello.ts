import { Label, rect, Scene, System, Transform } from 'glyde'

const spin = new System([Transform], (at, { dt }) => { at.rotation += dt })

export class Hello extends Scene {
  systems = [spin]
  enter() {
    this.world.spawn(Transform, rect(120, 120, '#ffd60a', { radius: 14 }))
    this.world.spawn(Transform, Label.with({ text: 'Hello', size: 28, z: 1, color: 0xff40120b }))
  }
}
