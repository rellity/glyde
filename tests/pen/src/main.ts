import { Canvas, Circle, Drawing, grid, Mesh, Scene, Sheet, shader, Sprite, type Game, type Pen, type Window } from 'glyde'

/** Four pixels: red and green over blue and white. */
const four = Sheet.empty(2, 2)
four.setPixel(0, 0, '#ff0000'); four.setPixel(1, 0, '#00ff00'); four.setPixel(0, 1, '#0000ff'); four.setPixel(1, 1, '#ffffff')
const stripes = shader(({ px, color }) => (px % 8 < 4 ? color : '#000'))

/** Everything that a pen can do, at places that the test knows. */
export class Pens extends Scene {
  background = '#202020' as const
  floor = new Canvas(100, 100, { smooth: false })
  live = Sheet.empty(1, 1)
  words = new Canvas(120, 40)
  override enter() {
    const { floor } = this
    this.live.setPixel(0, 0, '#ff00ff')
    this.add(new Sprite(this.live, { x: -300, y: 130, width: 40, height: 40 }))
    // On a canvas: paint, a hole in it, and something that shows only through the hole.
    floor.clear('#004080')
    floor.draw((g) => {
      g.rect(50, 50, 60, 60, '#ff8000')
      g.blend('erase', () => g.circle(50, 50, 20, '#fff'))
    })
    this.add(new Circle(12, '#00ff00', { x: -200, y: 130, z: -1 }))
    this.add(new Sprite(floor, { x: -200, y: 130 }))
    this.words.draw((g) => { g.rect(60, 20, 120, 40, '#fff'); g.text('Hello', 60, 20, { color: '#000', size: 28 }) })
    this.add(new Sprite(this.words, { x: -60, y: 130 }))
    // Something behind, a Drawing, and something in front.
    this.add(new Circle(30, '#ff0000', { x: 60, y: 130 }))
    this.add(new Drawing((g) => g.rect(0, 0, 20, 10, '#00ff00'), { x: 60, y: 130, scale: 2, z: 1 }))
    this.add(new Circle(4, '#0000ff', { x: 60, y: 130, z: 2 }))
    // A bent picture, and colors alone.
    this.add(new Mesh(four, grid(8, 8, (u, v) => [u * 80 + v * 20, v * 80]), { x: 130, y: 90 }))
    this.add(new Mesh(null, { points: [0, 0, 80, 0, 80, 80, 0, 80], colors: ['#000', '#f00', '#ff0', '#0f0'] }, { x: 260, y: 90 }))
  }
  override draw(g: Pen) {
    // Blending over a square of grey.
    const under = (x: number) => g.rect(x, -150, 60, 60, '#808080')
    under(-300); g.blend('multiply', () => g.rect(-300, -150, 30, 30, '#ff8000'))
    under(-230); g.blend('screen', () => g.rect(-230, -150, 30, 30, '#ff8000'))
    under(-160); g.blend('add', () => g.rect(-160, -150, 30, 30, '#402000'))
    under(-90); g.blend('multiply', () => g.rect(-90, -150, 30, 30, '#00000080'))
    // Masks: inside, outside, one in another, and with pieces, lines and pictures.
    g.mask((m) => m.circle(0, -150, 20, '#fff'), () => g.rect(0, -150, 60, 60, '#ffff00'))
    g.mask((m) => m.circle(70, -150, 20, '#fff'), () => g.rect(70, -150, 60, 60, '#ffff00'), { outside: true })
    g.mask((m) => m.rect(130, -150, 30, 60, '#fff'), () => g.mask((m) => m.rect(145, -135, 60, 30, '#fff'), () => g.rect(145, -150, 60, 60, '#ffff00')))
    g.mask((m) => m.rect(230, -150, 30, 60, '#fff'), () => {
      g.polygon([200, -180, 260, -180, 260, -120, 200, -120], '#00ffff')
      g.mesh({ points: [215, -160, 260, -160, 260, -140, 215, -140] }, four)
    })
    g.mask((m) => m.rect(310, -150, 40, 40, '#ffffff80'), () => g.rect(310, -150, 60, 60, '#fff'))
    // Places in places.
    g.at({ x: -300, y: -30, scale: 2 }, () => g.at({ x: 10, rotation: Math.PI / 2 }, () => { g.rect(0, 0, 20, 4, '#ff0000'); g.image(four, 10, 0, { scale: 5 }) }))
    g.line([-220, -60, -160, -60, -160, 0], '#80ff80', { width: 10 })
    g.rect(-90, -30, 60, 60, '#ffffff', { shader: stripes, border: '#ff0000', borderWidth: 4 })
    g.rect(0, -30, 60, 60, '#000000', { to: '#ffffff', radius: 10 })
    g.text('8', 80, -30, { size: 60 })
    g.polygon([140, -60, 200, -60, 170, 0], '#ff00ff', { to: '#0000ff' })
    // Four corners, but round, with a border. And an oval that lies on its side.
    g.curve([320, -55, 340, -35, 320, -15, 300, -35], '#00ff00', { border: '#ff0000', borderWidth: 4 })
    g.oval(320, 20, 40, 12, '#ffff00', { rotation: Math.PI / 2 })
    // A hundred of them, to see that masks and blends do not leak out.
    g.rect(260, -30, 60, 60, '#8080ff')
  }
}

export default class Main implements Window {
  splash() { return false }
  main(game: Game) { game.go(Pens) }
}
