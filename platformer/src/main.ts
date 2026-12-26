import type { Game, Window } from 'glyde'
import { Intro } from './intro'
import { Quarry } from './quarry'

export default class Main implements Window {
  splash() { return Intro }
  main(game: Game) { game.go(Quarry) }
}
