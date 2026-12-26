import { effect, type Game, type Window } from 'glyde'
import { Intro } from './intro'
import { Menu } from './menu'
import { settings } from './store'

export default class Main implements Window {
  splash() { return Intro }
  main(game: Game) {
    // The choice from last time, and a new one whenever the player makes it.
    game.fullscreen.value = settings.peek().full
    effect(() => { const full = game.fullscreen.value; if (full !== settings.peek().full) settings.value = { ...settings.peek(), full } })
    void game.go(Menu)
  }
}
