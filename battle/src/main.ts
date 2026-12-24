import type { Game, Window } from 'glyde'
import { Arena } from './arena'
import { Intro } from './intro'

export default class Main implements Window {
  title = 'Cinderfall: a glyde battle'

  splash() { return Intro }
  main(game: Game) { game.go(Arena) }
}
