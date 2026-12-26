import { ease, Label, Rect, Scene, tween, type Script } from 'glyde'

export class Story extends Scene {
  private box = this.add(new Rect(46, 46, '#ffffff', { x: -110, y: 70, radius: 6 }))
  private words = this.add(new Label('', { y: -100, size: 20 }))

  enter() { this.play(this.run()) }

  private *run(): Script {
    const { box, words } = this
    for (;;) {
      words.text = 'First it slides,'
      yield* tween(box, { x: 0 }, 0.8, ease.out)
      yield 0.3
      words.text = 'then it jumps'
      yield* tween(box, { y: -20 }, 0.3, ease.out)
      yield* tween(box, { y: 70 }, 0.3, ease.in)
      yield 0.3
      words.text = 'and does three things at once.'
      yield [
        tween(box, { x: 110, rotation: Math.PI }, 1),
        tween(box, { fill: '#ffd60a' }, 1),
        tween(box, { width: 80, height: 80 }, 1, ease.inOut),
      ]
      yield 1
      Object.assign(box, { x: -110, rotation: 0, fill: '#ffffff', width: 46, height: 46 })
    }
  }
}
