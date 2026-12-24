import { ease, Label, rect, Scene, Shape, Transform, tween, type Script } from 'glyde'

export class Story extends Scene {
  private box = this.world.spawn(Transform.with({ x: -110, y: 70 }), rect(46, 46, '#ffffff', { radius: 6 }))
  private words = this.world.spawn(Transform.with({ y: -100 }), Label.with({ size: 20 }))

  enter() { this.play(this.run()) }

  private *run(): Script {
    const at = this.box.get(Transform)
    const look = this.box.get(Shape)
    const say = (text: string) => { this.words.get(Label).text = text }
    for (;;) {
      say('First it slides,')
      yield* tween(at, { x: 0 }, 0.8, ease.out)
      yield 0.3
      say('then it jumps')
      yield* tween(at, { y: -20 }, 0.3, ease.out)
      yield* tween(at, { y: 70 }, 0.3, ease.in)
      yield 0.3
      say('and does three things at once.')
      yield [
        tween(at, { x: 110, rotation: Math.PI }, 1),
        tween(look, { fill: '#ffd60a' }, 1),
        tween(look, { width: 80, height: 80 }, 1, ease.inOut),
      ]
      yield 1
      Object.assign(look, { fill: 0xffffffff, width: 46, height: 46 })
      Object.assign(at, { x: -110, rotation: 0 })
    }
  }
}
