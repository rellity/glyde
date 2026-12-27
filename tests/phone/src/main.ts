// For trying a phone by hand: fingers, back, the keyboard, saving, the gallery, sound, and coming back. It says everything in the log as well.
import {
  button, column, heading, input, row, saved, Scene, signal, synth, text, type Game, type Pen, type Pointer, type Window,
} from 'glyde'

const starts = saved('phone-starts', 0)
const beep = synth(0.2, (t) => Math.sin(t * 2 * Math.PI * 440) * Math.exp(-t * 12) * 0.4)

class Phone extends Scene {
  assets = [beep]
  background = '#171a21' as const
  fingers = new Map<number, { x: number; y: number }>()
  told = signal<string[]>([])
  name = signal('')
  frames = 0
  tell(what: string): void { console.log(`phone: ${what}`); this.told.value = [...this.told.value.slice(-6), what] }
  override enter(): void { starts.value++; this.tell(`start number ${starts.value}`) }
  override ui() {
    const look = { padding: 14, radius: 8, fill: '#4a90ff', color: '#ffffff' } as const
    return column({ width: 'grow', padding: 20, gap: 14, color: '#e8eaf0', size: 17 }, [
      heading(1, 'Phone 📱', { size: 30, weight: 800 }),
      input(this.name, { width: 'grow', padding: 12, radius: 8, fill: '#ffffff18' }).label('Name'),
      text(() => `Hello, ${this.name.value || 'nobody'}. 你好 😀 مرحبا`),
      row({ gap: 10 }, [
        button(look, () => { this.game.audio.play(beep); this.tell('beep') }, 'Beep'),
        button(look, () => { void this.game.picture().then((p) => p.save('phone')).then((at) => this.tell(`saved: ${at}`), (e: Error) => this.tell(`not saved: ${e.message}`)) }, 'Picture'),
      ]),
      text(() => this.told.value.join('\n'), { size: 14, font: 'monospace' }),
    ])
  }
  override step(): void { if (++this.frames % 120 === 0) console.log(`phone: ${this.frames} steps`) }
  override draw(g: Pen): void { for (const [id, { x, y }] of this.fingers) { g.circle(x, y, 45, '#ffcc33'); g.text(String(id), x, y - 60, { color: '#ffffff' }) } }
  override pointerDown(p: Pointer): void { this.fingers.set(p.id, p); this.tell(`finger ${p.id} down, ${this.fingers.size} now`) }
  override pointerMove(p: Pointer): void { if (this.fingers.has(p.id)) this.fingers.set(p.id, p) }
  override pointerUp(p: Pointer): void { this.fingers.delete(p.id); this.tell(`finger ${p.id} up`) }
  override keyDown(code: string): void { this.tell(`key ${code}`) }
  override away(): void { this.tell('away') }
  override back(): void { this.tell('back again') }
}
export default class implements Window {
  splash() { return false }
  main(game: Game) { game.go(Phone) }
}
