import type { Game, Window } from 'glyde'
import { Intro } from './intro'
import { Menu } from './menu'
import { settings } from './store'

export default class Main implements Window {
  splash() { return Intro }
  main(game: Game) {
    if (settings.peek().fps) game.showFps.value = true
    game.go(Menu)
  }
}
