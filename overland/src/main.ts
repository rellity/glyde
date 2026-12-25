import type { Game, Window } from 'glyde'
import { Intro } from './intro'
import { Menu } from './menu'

export default class Main implements Window {
  title = 'Overland'
  description = 'A small delivery truck in the mountains. Bring the cargo there, as much of it as you can.'

  splash() { return Intro }
  main(game: Game) { game.go(Menu) }
}
