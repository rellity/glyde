import { button, column, input, Scene, signal, text, type Game, type Pointer, type Window } from 'glyde'

class Bare extends Scene {
  name = signal('Ada')
  presses = signal(0)
  log: string[] = []
  override ui() {
    return column({ padding: 20, gap: 10, width: 300, color: '#fff' }, [
      text('Words that nobody should select'),
      button({ width: 120, height: 40, fill: '#335' }, () => { this.presses.value++ }, () => `Pressed ${this.presses.value}`),
      input(this.name, { width: 200, height: 40, padding: 8, fill: '#223' }),
      column({ width: 200, height: 100, scroll: true, fill: '#112' }, Array.from({ length: 20 }, (_, i) => text(`Line ${i}`))).label('list'),
    ])
  }
  override pointerDown(p: Pointer) { this.log.push(`down ${Math.round(p.screenX)}`) }
  override keyDown(code: string) { this.log.push(code) }
}
export default class implements Window {
  title = 'Bare'
  // Both ways, to compare them.
  mirror = location.search === '?mirror'
  main(game: Game) { game.go(Bare) }
}
