import { button, column, Drawn, type Pen, Scene, type Script, rect, text, Transform } from 'glyde'
import level from './level.json'
import { label, LOOK, Pet, score, visit, walk, Walker } from './things'

function paint(g: Pen) { g.rect(-10, -10, LOOK.size, LOOK.size, LOOK.color) }

export class Room extends Scene {
  background = '#102030' as const
  jump = 5
  systems = [walk]
  pet = new Pet()
  walls = Array.from({ length: level.walls }, (_, i) => this.world.spawn(Transform.with({ x: i * 40, y: 80 }), rect(20, 20, '#fff')))
  walker = this.world.spawn(Transform, Walker, Drawn.with({ draw: (g) => paint(g) }))
  told: string[] = []
  enter() { visit(); this.play(this.talk()) }
  *talk(): Script { for (;;) { this.told.push(this.pet.say()); yield 0.1 } }
  step() { this.pet.steps++ }
  ui() {
    return column({ padding: 20, gap: 8, color: '#fff' }, [
      text(() => `${label()}: ${score.value}`),
      button({ padding: 8, fill: '#345' }, () => { score.value += this.jump }, 'Add'),
      column({ height: 60, scroll: true }, Array.from({ length: 12 }, (_, i) => text(`Line ${i}`))),
    ])
  }
}
