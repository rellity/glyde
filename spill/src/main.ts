import type { Game, Window } from 'glyde'
import { Intro } from './intro'
import { Menu } from './menu'

export default class Main implements Window {
  title = 'Spill'
  description = 'Roll over the floor and leave paint. Whoever covers the most wins. One to four players on one screen.'
  minSize = { width: 640, height: 420 }

  splash() { return Intro }
  main(game: Game) { game.go(Menu) }
}
