import { box, button, column, row, Scene, signal, style, text } from 'glyde'

const choices = ['start', 'center', 'end', 'between'] as const
const chip = style({
  padding: [6, 10], radius: 7, size: 13, weight: 600, color: '#fff', fill: '#1428b8', transition: 0.12,
  hover: { fill: '#0f1f94' }, focus: { fill: '#0f1f94' },
})

export class Boxes extends Scene {
  private justify = signal<(typeof choices)[number]>('between')

  ui() {
    const tile = (width: number | 'grow', height: number, name: string) =>
      box({ width, height, radius: 8, fill: '#fff', padding: 8, color: '#101a6b' }, text(name, { size: 12, weight: 600 }))
    return column({ place: 'center', width: '88%', maxWidth: 420, gap: 12 }, [
      row({ gap: 6, width: 'grow', justify: 'center' }, choices.map((c) =>
        button([chip, { width: 'fit' }], () => { this.justify.value = c }, c))).arrows(),
      row(() => ({ width: 'grow', padding: 10, gap: 10, radius: 12, fill: '#1428b8', align: 'center' as const, justify: this.justify.value }), [
        tile(60, 40, '60'), tile(60, 70, '60'), tile(60, 54, '60'),
      ]),
      row({ width: 'grow', padding: 10, gap: 10, radius: 12, fill: '#1428b8' }, [tile(60, 40, '60'), tile('grow', 40, 'grow'), tile('grow', 40, 'grow')]),
    ])
  }
}
