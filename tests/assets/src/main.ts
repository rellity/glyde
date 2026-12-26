// Own fonts, slices and drawings of Aseprite, for tests/assets.mjs.
import { Label, Scene, Sprite, type Game, type Window } from 'glyde'
import face from './face.aseprite'
import { board, Intro, panel, title } from './intro'

class Assets extends Scene {
  background = '#1d2737' as const
  assets = [title, panel, face.sheet]
  private face = this.add(new Sprite(face.sheet, { x: -300, scale: 6, clip: face.clips.blink }))
  /** For the test. */
  frameNow() { return this.face.frame }
  enter() {
    this.add(new Label('Label', { x: -300, y: 90, font: title, size: 40 }))
  }
  ui() { return board() }
}

export default class Main implements Window {
  title = 'Assets'
  width = 800
  height = 500
  splash() { return Intro }
  main(game: Game) { game.go(Assets) }
}
