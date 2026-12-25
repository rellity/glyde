import { button, column, type Pen, Scene, Sprite, text, Transform, Video, live } from 'glyde'
import filmWebm from './film.webm'

const film = new Video(filmWebm)

export class Cinema extends Scene {
  assets = [film]
  private wall = this.world.spawn(Transform.with({ y: -40 }), Sprite.with({ sheet: film }))
  private time = 0

  enter() { film.play(this.audio, { loop: true, volume: 0.6 }) }
  step(dt: number) {
    this.time += dt
    this.wall.get(Transform).rotation = Math.sin(this.time) * 0.05
  }
  // A picture like any other, so it can be cut out and shown twice.
  draw(g: Pen) {
    g.mask((m) => m.circle(0, 120, 50, '#fff'), () => g.at({ x: 0, y: 120, scale: 0.6 }, () => g.image(film, 0, 0)))
  }
  ui() {
    const playing = live(() => film.playing)
    return column({ place: 'bottom', padding: 12, color: '#fff' }, [
      button({ padding: [8, 14], radius: 8, fill: '#0b1470' }, () => { if (film.playing) film.pause(); else film.play(this.audio, { loop: true, volume: 0.6 }) },
        text(() => (playing.value ? 'Stop the film' : 'Go on'))),
    ])
  }
}
