import { button, checkbox, column, dialog, dropdown, heading, row, Scene, signal, slider, swap, tabs, text, type Game, type Pointer, type Window } from 'glyde'

const sizes = [[720, '1280 × 720'], [1080, '1920 × 1080'], [1440, '2560 × 1440'], [2160, '3840 × 2160']] as const

class Widgets extends Scene {
  background = '#171a21' as const
  volume = signal(0.5)
  music = signal(true)
  page = signal<'sound' | 'picture' | 'keys'>('sound')
  size = signal<number>(1080)
  asks = signal(false)
  log: string[] = []
  override ui() {
    const line = { width: 'grow', justify: 'between', align: 'center', gap: 20 } as const
    return column({ width: 460, padding: 30, gap: 16, color: '#e8eaf0', size: 17 }, [
      heading(1, 'Options', { size: 30, weight: 700 }),
      tabs(this.page, { sound: 'Sound', picture: 'Picture', keys: 'Keys' }).label('Part'),
      swap(() => this.page.value, (page) => text(`The page: ${page}`)),
      row(line, [text('Volume'), slider(this.volume, {}, { step: 0.05, say: (v) => `${Math.round(v * 100)} percent` }).label('Volume')]),
      checkbox(this.music, 'Music'),
      checkbox(signal(false), 'Rain'),
      row(line, [text('Size'), dropdown(this.size, sizes, { width: 200 }).label('Size')]),
      button({ width: 200, padding: 10, radius: 6, fill: '#ffffff20' }, () => { this.asks.value = true }, 'Leave'),
      dialog(this.asks, {}, () => [
        heading(2, 'Leave the game?', { size: 24, weight: 700 }),
        text('What you did since the last lamp is lost.'),
        row({ gap: 10 }, [
          button({ padding: [10, 18], radius: 6, fill: '#4a90ff' }, () => { this.asks.value = false }, 'Stay'),
          button({ padding: [10, 18], radius: 6, fill: '#ffffff20' }, () => { this.log.push('left') }, 'Leave'),
        ]),
      ]),
    ]).arrows()
  }
  override pointerDown(p: Pointer) { this.log.push(`down ${Math.round(p.screenX)}`) }
  override keyDown(code: string) { this.log.push(code) }
}
export default class implements Window {
  splash() { return false }
  main(game: Game) { game.go(Widgets) }
}
