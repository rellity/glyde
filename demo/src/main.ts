import type { Game, Window } from 'glyde'
import { Sandbox } from './sandbox'

export default class Main implements Window {
  title = 'glyde sandbox'

  main(game: Game) { game.go(Sandbox) }
}
