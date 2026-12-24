import type { Game, Window } from 'glyde'
import { Intro } from './intro'
import { Quarry } from './quarry'

export default class Main implements Window {
  title = 'Ember'
  description = 'A small platformer. Run and jump through an old quarry, collect the sparks and light the last fire.'

  splash() { return Intro }
  main(game: Game) { game.go(Quarry) }
}
