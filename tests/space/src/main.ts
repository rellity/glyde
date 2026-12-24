// Things with depth whose place and light can be checked to the pixel, for tests/space.mjs. Nothing moves.
import { Animated, Label, Light, Mesh, Model, perspective, rect, Scene, Transform, type Game, type Window } from 'glyde'

import sign from './sign.glb'

class Depth extends Scene {
  assets = [sign.tall(60)]
  background = '#406080' as const
  view = perspective({ looks: -Math.PI / 2, down: 0.6, away: 300, high: 0, sky: '#406080', sun: { from: 0, high: 0.6, color: '#ffffff', strength: 1 } })
  enter() {
    const { world } = this
    const put = (x: number, y: number, mesh: Mesh, glow = 0) => world.spawn(Transform.with({ x, y }), Model.with({ mesh, glow, shadow: glow === 0 }))
    put(0, 0, Mesh.ground({ left: -900, top: -900, right: 900, bottom: 900, cell: 50, color: '#808080' }))
    // The far one comes first, and then last, so that only the depth can be what hides it.
    put(-80, -60, Mesh.box(30, 10, 60, '#ff0000'), 1); put(-80, 0, Mesh.box(30, 10, 60, '#00ff00'), 1)
    put(80, 0, Mesh.box(30, 10, 60, '#00ff00'), 1); put(80, -60, Mesh.box(30, 10, 60, '#ff0000'), 1)
    // The sun is on the right, so its shadow falls to the left.
    put(0, 60, Mesh.box(20, 20, 30, '#ffffff'))
    world.spawn(Transform.with({ x: 0, y: -220, up: 20 }), Light.with({ radius: 90, color: 0xff0000ff }))
    world.spawn(Transform.with({ x: 0, y: 0, up: 60 }), Label.with({ text: 'word', color: 0xffffffff }))
    // Its picture has red and green above, and blue and nothing below. Half a second in, it is half its height above the ground.
    world.spawn(Transform.with({ x: -100, y: 90, rotation: Math.PI / 2 }), Model.with({ mesh: sign.mesh, glow: 1 }), Animated.with({ clip: sign.clips.Rise, time: 0.5, playing: [{ clip: sign.clips.Rise, time: 0.5, much: 1 }] }))
    this.overlay.spawn(Transform.with({ x: 300, y: -180 }), rect(40, 20, '#ffff00'))
  }
}
export default class Main implements Window {
  title = 'Depth'
  width = 800
  height = 500
  splash() { return }
  main(game: Game) { void game.go(Depth) }
}
