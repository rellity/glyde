import { button, checkbox, column, dialog, dropdown, heading, row, Scene, signal, slider, style, swap, tabs, text } from 'glyde'

const line = { width: 'grow', justify: 'between', align: 'center', gap: 16 } as const
const gold = style({ fill: '#ffd60a', color: '#101a6b', hover: { fill: '#ffe45c' } })
const go = style(gold, { padding: [9, 16], radius: 8, weight: 700 })

export class Options extends Scene {
  private page = signal<'sound' | 'game'>('sound')
  private volume = signal(0.6)
  private music = signal(true)
  private level = signal('fair')
  private asks = signal(false)

  private pages = {
    sound: () => [
      row(line, ['Volume', slider(this.volume, { width: 150 }, { step: 0.05, bar: gold }).label('Volume')]),
      checkbox(this.music, 'Music', {}, { checked: gold }),
    ],
    game: () => [
      row(line, ['Level', dropdown(this.level, { calm: 'Calm', fair: 'Fair', storm: 'Storm' }, { width: 130 }, { chosen: gold }).label('Level')]),
      button(go, () => { this.asks.value = true }, 'Start over'),
    ],
  }
  ui() {
    return column({ place: 'center', width: 270, height: 170, gap: 18, color: '#fff' }, [
      tabs(this.page, { sound: 'Sound', game: 'Game' }, {}, { chosen: gold }).label('Options'),
      swap(() => this.page.value, (page) => this.pages[page]()),
      dialog(this.asks, { fill: '#101a6b' }, () => [
        heading(2, 'Start over?', { size: 22, weight: 700 }),
        text('Everything goes back to how it was.'),
        row({ gap: 10 }, [
          button(go, () => { this.volume.value = 0.6; this.level.value = 'fair'; this.asks.value = false }, 'Yes'),
          button([go, { fill: '#ffffff24', color: '#fff', hover: { fill: '#ffffff40' } }], () => { this.asks.value = false }, 'No'),
        ]),
      ]),
    ]).arrows()
  }
}
