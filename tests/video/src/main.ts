import { Scene, Sprite, Transform, Video, type Game, type Window } from 'glyde'
import mp4 from './rgb.mp4'
import webm from './rgb.webm'

/** A second of red, one of green and one of blue, with a tone. */
export class Cinema extends Scene {
  // A browser without the usual codecs, such as the one for tests, only knows the other one.
  film = new Video(typeof document !== 'undefined' && !document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"') ? webm : mp4)
  override assets = [this.film]
  override background = '#ffffff' as const
  override enter() { this.world.spawn(Transform, Sprite.with({ sheet: this.film })) }
}
export default class implements Window {
  title = 'Video'
  main(game: Game) { game.go(Cinema) }
}
