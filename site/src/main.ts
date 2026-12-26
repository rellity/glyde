import type { Game, Window } from 'glyde'
import { Docs } from './docs'
import { plainPages } from './plain'

export default class Main implements Window {
  // People come here to read, often to a page they know.
  splash() { return }

  main(game: Game) { game.go(Docs) }

  failed() { plainPages() }
}
