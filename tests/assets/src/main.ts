// Own fonts, slices and drawings of Aseprite, for tests/assets.mjs.
import { animate, Animated, Label, Scene, Sprite, Transform, type Game, type Window } from 'glyde'
import face from './face.aseprite'
import { board, Intro, panel, title } from './intro'

class Assets extends Scene {
  background = '#1d2737' as const
  assets = [title, panel, face.sheet]
  systems = [animate]
  private face = this.world.spawn(Transform.with({ x: -300, y: 0, scale: 6 }), Sprite.with({ sheet: face.sheet }), Animated.with({ clip: face.clips.blink }))
  /** For the test. */
  frameNow() { return this.face.get(Sprite).frame }
  enter() {
    this.world.spawn(Transform.with({ x: -300, y: 90 }), Label.with({ text: 'Label', font: title, size: 40 }))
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
