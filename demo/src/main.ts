import type { Game, Window } from 'glyde'
import { Sandbox } from './sandbox'

export default class Main implements Window {
  main(game: Game) { game.go(Sandbox) }
}
