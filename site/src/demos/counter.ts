import { button, column, computed, each, row, Scene, signal, style, text, when } from 'glyde'

const plain = style({
  padding: [8, 16], radius: 8, weight: 700, color: '#101a6b', fill: '#fff', transition: 0.12,
  hover: { fill: '#ffd60a' }, focus: { fill: '#ffd60a' }, press: { fill: '#e0b800' },
})

export class Counter extends Scene {
  private count = signal(3)
  private even = computed(() => this.count.value % 2 === 0)

  ui() {
    const { count, even } = this
    return column({ place: 'center', gap: 12, align: 'center', color: '#fff' }, [
      text(() => count.value, { size: 48, weight: 800, lineHeight: 1 }),
      row({ gap: 8 }, [
        button(plain, () => { count.value = Math.max(0, count.value - 1) }, 'Less'),
        button(plain, () => { count.value = Math.min(12, count.value + 1) }, 'More'),
      ]),
      row({ gap: 4, height: 12 }, each(() => Array.from({ length: count.value }, (_, i) => i), (i) => i,
        () => column({ width: 12, height: 12, radius: 6, fill: '#ffd60a' }))),
      when(() => even.value, () => text('An even number'), () => text('An odd number')),
    ])
  }
}
