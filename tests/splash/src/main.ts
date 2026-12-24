// A splash scene with a bit of everything, for tests/splash.mjs.
import { circle, type Game, Scene, Transform, type Window } from 'glyde'
import { Intro } from './intro'

class Play extends Scene {
  background = '#22aa77' as const
  dot = this.world.spawn(Transform, circle(60, '#ffffff'))
}

export default class Main implements Window {
  title = 'Splash test'
  splash() { return Intro }
  main(game: Game) { game.go(Play) }
}
