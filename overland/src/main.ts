import type { Game, Window } from 'glyde'
import { Intro } from './intro'
import { Menu } from './menu'

export default class Main implements Window {
  splash() { return Intro }
  main(game: Game) { game.go(Menu) }
}
