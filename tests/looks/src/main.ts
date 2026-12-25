// Things whose look has to be right to the pixel, for tests/looks.mjs. Nothing moves.
import { Backdrop, box, circle, fade, iris, lens, line, polygon, rect, Scene, Sheet, Trail, Transform, transition, wipe, shader, type Game, type Window } from 'glyde'
import tilePng from './tile.png'

const tile = new Sheet(tilePng)
export class Looks extends Scene {
  background = '#000' as const
  assets = [tile]
  enter() {
    const { world } = this
    // Clear, so that anything that is drawn twice shows.
    world.spawn(Transform.with({ x: -300, y: -150 }), line([0, 0, 60, 0, 90, 50, 150, 50, 150, 100, 60, 100], '#ffffff80', { width: 14 }))
    world.spawn(Transform.with({ x: -110, y: -150 }), line([0, 0, 80, 10, 60, 90], '#ff000080', { width: 14, closed: true }))
    world.spawn(Transform.with({ x: 40, y: -100 }), line(Array.from({ length: 80 }, (_, i) => (i % 2 ? Math.sin(i / 12) * 40 : i * 1.5)), '#40ff4080', { width: 9 }))
    const points = Array.from({ length: 60 }, (_, i) => [[200 + i * 1.5, -100 + Math.sin(i / 8) * 40, i / 60]]).flat(2)
    world.spawn(Transform.with({ x: 290, y: -100 + Math.sin(60 / 8) * 40 }), Trail.with({ seconds: 1, time: 1, width: 24, color: 0xffffffff, colorTo: 0xff0000ff, points }))
    // Red, green and blue light on each other make white.
    world.spawn(Transform.with({ x: -250, y: 60 }), circle(40, '#ff0000', { glow: true }))
    world.spawn(Transform.with({ x: -210, y: 60 }), circle(40, '#00ff00', { glow: true }))
    world.spawn(Transform.with({ x: -230, y: 90 }), circle(40, '#0000ff', { glow: true }))
    // 25 parts of light on top of a grey that hides what is below it.
    world.spawn(Transform.with({ x: -100, y: 60 }), rect(60, 60, '#404040'))
    world.spawn(Transform.with({ x: -100, y: 60 }), rect(30, 30, '#80808080', { glow: true }))
    // Copies side by side, at a scale that does not end on whole pixels.
    world.spawn(Transform.with({ y: 172, scale: 1.37 }), Backdrop.with({ sheet: tile, repeat: 'x' }))
  }
}
/** Black on the left and white on the right, with a red box of the interface over the edge. */
class Edge extends Scene {
  background = '#000' as const
  lens = lens()
  enter() { this.world.spawn(Transform.with({ x: 500 }), rect(1000, 1000, '#ffffff')); this.world.spawn(Transform.with({ x: -200, y: 100 }), rect(40, 40, '#ff8000')) }
  ui() { return box({ place: 'center', width: 20, height: 20, fill: '#ff0000' }) }
}
/** Polygons: halfway clear, so that a seam that is drawn twice or not at all would show. */
class Cut extends Scene {
  background = '#000' as const
  enter() {
    const star = Array.from({ length: 10 }, (_, i) => { const a = i / 5 * Math.PI, r = i % 2 ? 40 : 100; return [Math.sin(a) * r, -Math.cos(a) * r] }).flat()
    this.world.spawn(Transform.with({ x: -220, rotation: 0.3 }), polygon(star, '#ffffff80'))
    this.world.spawn(Transform.with({ x: 0 }), polygon([-80, -60, 80, -60, 80, 60, 40, 60, 40, -20, -40, -20, -40, 60, -80, 60].reverse(), '#ff000080', { to: '#0000ff80' }))
    this.world.spawn(Transform.with({ x: 120, y: -40 }), polygon(Array.from({ length: 41 }, (_, i) => [i * 5, Math.sin(i / 4) * 20]).flat(), '#00ff0080', { deep: 100 }))
  }
}
class Second extends Scene { background = '#208040' as const }

const blinds = shader(({ x, color, value }) => (x * 8 % 1 < value ? color : '#00000000'))
Object.assign(globalThis, { ways: {
  fade: fade({ seconds: 2 }), wipe: wipe(0, { seconds: 2, color: '#ff0000' }), iris: iris({ seconds: 2, at: { x: -200, y: 0 } }),
  own: transition(blinds, 2, '#0000ff'),
}, Second, Looks, Edge, Cut })

export default class Main implements Window {
  title = 'Looks'
  width = 700
  height = 400
  splash() { return }
  main(game: Game) { game.go(Looks) }
}
