import { rect, Scene, Shape, synth, Transform, tween, type Pointer } from 'glyde'

// One second of a string being plucked.
const string = synth(1, (t) => (Math.sin(t * 1382) + Math.sin(t * 2764) * 0.4) * Math.exp(-t * 5) * 0.5)
const steps = [0, 2, 4, 7, 9, 12]

export class Piano extends Scene {
  assets = [string]
  private keys = steps.map((_, i) =>
    this.world.spawn(Transform.with({ x: (i - 2.5) * 58 }), rect(50, 170, '#ffffff', { radius: 8 })))

  private strike(i: number) {
    this.audio.play(string, { rate: 2 ** (steps[i] / 12), pan: (i - 2.5) / 4 })
    const look = this.keys[i].get(Shape)
    look.fill = 0xff0ad6ff
    this.play(tween(look, { fill: '#ffffff' }, 0.5))
  }

  step() { steps.forEach((_, i) => { if (this.input.pressed(`Digit${i + 1}`)) this.strike(i) }) }
  pointerDown(p: Pointer) {
    const i = this.keys.findIndex((k) => Math.abs(k.get(Transform).x - p.x) < 27)
    if (i >= 0 && Math.abs(p.y) < 85) this.strike(i)
  }
}
