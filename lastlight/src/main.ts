import type { Game, Window } from 'glyde'
import { Intro } from './intro'
import { Menu } from './menu'

export default class Main implements Window {
  title = 'Last Light'
  description = 'You keep a lighthouse. Turn its beam to burn the shades that come out of the sea, for seven nights.'

  splash() { return Intro }
  main(game: Game) { game.go(Menu) }
}
