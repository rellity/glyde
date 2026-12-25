import { files, join, saved, Scene, type Game, type Pen, type Window } from 'glyde'
import { later, slow, wrong } from './work'

export const starts = saved('threads/starts', 0)
class Main extends Scene {
  time = 0
  tools = { files, slow, wrong, later, starts, join }
  override step(dt: number) { this.time += dt }
  override draw(g: Pen) { g.circle(Math.cos(this.time * 3) * 100, 0, 20, '#ffd23f') }
}
export default class implements Window {
  title = 'Threads'
  internet = true
  main(game: Game) { starts.value++; game.go(Main) }
}
