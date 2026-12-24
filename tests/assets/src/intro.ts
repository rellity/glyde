import { column, Font, image, Scene, Sheet, slice, span, text, type Script } from 'glyde'
import { web } from 'glyde/web'
import face from './face.aseprite'
import jersey from './jersey.ttf'
import panelPng from './panel.png'

export const title = new Font(jersey)
export const panel = new Sheet(panelPng)

/** The same interface before the game, in the page, and in the game. */
export const board = () => column({ width: '100%', height: '100%', align: 'center', justify: 'center', gap: 16 }, [
  text('Night Shift', { font: title, size: 64, weight: 900, color: '#ffd60a' }),
  column({ fill: slice(panel, 4, { scale: 3 }), padding: [18, 24], gap: 6, width: 340, color: '#fff' }, [
    text(['Usual, ', span('own', { font: title, size: 26 }), ' and usual again'], { size: 16, weight: 700 }),
    text('This one wraps around because it is longer than the panel', { font: title, size: 22 }),
  ]),
  image(face.sheet, { width: 64, height: 64 }),
])

export class Intro extends Scene {
  background = '#1d2737' as const
  assets = [title, panel, face.sheet]
  done?: () => void
  @web ui() { return board() }
  enter() { this.play(this.run()) }
  private *run(): Script { yield 0.5 }
}
