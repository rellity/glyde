import { button, column, effect, fade, heading, live, row, signal, stack, swap, text, type Child, type Scene } from 'glyde'
import { Drive } from './drive'
import { DIM, INK, RED } from './look'
import { ROADS } from './roads'
import { playMusic, sound } from './sounds'
import { chosen, clock, open, results, settings } from './store'
import { choice, home, Options, panel, Stars, strong, Workshop } from './ui'

/** Behind the menu, the truck drives over the first road by itself. */
export class Menu extends Drive {
  private page = signal<'main' | 'roads' | 'shop' | 'options'>('main')
  private quiet = () => {}
  constructor() { super(0) }

  enter() {
    this.camera.follow(this.lorry.frame, { smooth: 0.2, ahead: 0.4 })
    this.quiet = effect(() => { settings.value.music; playMusic(this.audio, 'menu') })
  }
  exit() { this.quiet() }
  step(dt: number) {
    this.touch.value = this.lorry.speed < 120 ? 0.6 : 0
    super.step(dt)
    if (this.lorry.x > this.way.goal.x - 200) this.fail()
  }
  // Nobody drives here, so nothing is heard, lost or won.
  protected noise() {}
  protected feel() {}
  protected fail() { void this.game?.go(Menu, fade({ color: INK })) }
  away() {}
  private get tall() { return this.camera.height > this.camera.width }
  override paint(...args: Parameters<Scene['paint']>) {
    // The truck is beside the menu, or above it on a phone.
    this.camera.shiftX = this.tall ? 0 : -0.18
    this.camera.shiftY = this.tall ? 0.24 : -0.05
    return super.paint(...args)
  }
  keyDown(code: string) {
    if (code === 'Escape' || code === 'PadB') this.page.value = 'main'
    else sound(this.audio, 'move')
  }
  private drive(road: number) { chosen.value = road; void this.game?.go(Drive, fade({ color: INK, seconds: 0.6 })) }

  ui(): Child {
    const { page } = this, back = () => { page.value = 'main' }, tall = live(() => this.tall)
    const next = () => { const i = ROADS.findIndex((_, i) => !(results.peek()[i]?.stars > 0)); return i < 0 ? 0 : i }
    const main = (): Child => {
      const road = next(), begun = (results.peek()[0]?.stars ?? 0) > 0
      return [
        heading(1, 'Overland', { size: 56, weight: 900, lineHeight: 1, color: RED }),
        text('A small truck, bad roads, and cargo that would rather stay here.', { color: DIM, lineHeight: 1.4 }),
        column({ width: 'grow', gap: 8 }, [
          button([choice, strong], () => this.drive(road), begun ? `Drive: ${ROADS[road].name}` : 'Drive').autoFocus(),
          button(choice, () => { page.value = 'roads' }, 'Roads'),
          button(choice, () => { page.value = 'shop' }, 'Workshop'),
          button(choice, () => { page.value = 'options' }, 'Options'),
          this.game?.canQuit && button(choice, () => this.game?.quit(), 'Quit'),
        ]).role('navigation').label('Menu').arrows(),
      ]
    }
    const roads = (): Child => [
      heading(1, 'Roads', { size: 30, weight: 800 }),
      column({ width: 'grow', gap: 8 }, [
        ...ROADS.map((road, i) => {
          const best = results.peek()[i], can = open(i)
          const b = button([choice, { justify: 'between', align: 'center', gap: 10 }, can ? {} : { color: '#2b233866' }], () => { if (can) this.drive(i) }, [
            column({ gap: 2, width: 'grow' }, [text(road.name), text(!can ? 'Needs a star on the road before' : best?.stars ? `${best.cargo} of ${road.count} in ${clock(best.time)}` : 'Not driven yet', { size: 14, weight: 400 })]),
            Stars(best?.stars ?? 0),
          ])
          return i === next() ? b.autoFocus() : b
        }),
        button(choice, back, 'Back'),
      ]).arrows(),
    ]
    return stack({ width: 'grow', height: 'grow' }, row(() => ({ width: 'grow', height: 'grow', padding: 20, align: tall.value ? 'end' : 'center', scroll: true }),
      swap(() => page.value, (p) => column([panel, { width: 'grow', maxWidth: 400 }], p === 'main' ? main() : p === 'roads' ? roads() : p === 'shop' ? Workshop(this, back) : Options(this.game, back)))))
  }
}
home.menu = Menu
