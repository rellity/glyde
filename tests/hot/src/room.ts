import { button, column, type Pen, Rect, Scene, type Script, text } from 'glyde'
import level from './level.json'
import { label, LOOK, Pet, score, visit, walk, Walker } from './things'

function paint(g: Pen) { g.rect(-10, -10, LOOK.size, LOOK.size, LOOK.color) }

export class Room extends Scene {
  background = '#102030' as const
  jump = 5
  pet = new Pet()
  walls = Array.from({ length: level.walls }, (_, i) => this.add(new Rect(20, 20, '#fff', { x: i * 40, y: 80 })))
  walker = this.add(new Walker((g) => paint(g)))
  told: string[] = []
  enter() { visit(); this.play(this.talk()) }
  *talk(): Script { for (;;) { this.told.push(this.pet.say()); yield 0.1 } }
  step(dt: number) { walk(this.walker, dt); this.pet.steps++ }
  ui() {
    return column({ padding: 20, gap: 8, color: '#fff' }, [
      text(() => `${label()}: ${score.value}`),
      button({ padding: 8, fill: '#345' }, () => { score.value += this.jump }, 'Add'),
      column({ height: 60, scroll: true }, Array.from({ length: 12 }, (_, i) => text(`Line ${i}`))),
    ])
  }
}
