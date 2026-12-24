import type { Game, Window } from 'glyde'
import { Docs } from './docs'
import { plainPages } from './plain'

export default class Main implements Window {
  title = 'glyde documentation'
  description = 'glyde is a small 2D game engine for browsers (WebGPU) and Windows (Direct3D 11), with an accessible UI. This documentation is itself made with it.'

  // People come here to read, often to a page they know.
  splash() { return }

  main(game: Game) { game.go(Docs) }

  failed() { plainPages() }
}
