// A splash scene with a bit of everything, for tests/splash.mjs.
import { Circle, type Game, Scene, type Window } from 'glyde'
import { Intro } from './intro'

class Play extends Scene {
  background = '#22aa77' as const
  dot = this.add(new Circle(60, '#ffffff'))
}

export default class Main implements Window {
  title = 'Splash test'
  splash() { return Intro }
  main(game: Game) { game.go(Play) }
}
