import { column, heading, live, row, signal, stack, swap, text, type Child, type Pointer, type UINode } from 'glyde'
import { Lighthouse } from './lighthouse'
import { Watch } from './watch'
import { sound } from './sounds'
import { best, newRun, run } from './store'
import { NIGHTS } from './rules'
import { AMBER, body, Choice, HowTo, INK, Options, title } from './ui'

type Page = 'main' | 'options' | 'help' | 'sure'

/** The beam points at whatever is chosen in the menu. Left alone, the lamp goes back to its work. */
export class Menu extends Lighthouse {
  page = signal<Page>('main')
  private items: UINode[] = []
  private choice = new Choice(() => { this.idle = 0; sound(this.audio, 'move') })
  private idle = 0
  private next = 1
  private leaving = false

  step(dt: number) {
    this.idle += dt
    if ((this.next -= dt) < 0 && this.shades < 9) {
      this.next = 1.2 + this.world.random() * 1.8
      this.spawnShade(Math.floor(this.world.random() * 4))
    }
    const item = this.items[this.choice.at.peek()]
    if (this.page.peek() === 'main' && this.idle < 4 && item?.size[0]) {
      const to = this.camera.toWorld(item.pos[0] + item.size[0] / 2, item.pos[1] + item.size[1] / 2)
      this.aim = Math.atan2(to.y, to.x)
    } else {
      const shade = this.nearest()
      if (shade) this.aim = Math.atan2(shade.y, shade.x)
      else this.aim += dt * 0.5
    }
    super.step(dt)
  }
  // Playing with the light is allowed.
  pointerMove(p: Pointer) { this.idle = 4; this.aim = Math.atan2(p.y, p.x) }

  keyDown(code: string) { if ((code === 'Escape' || code === 'PadB') && this.page.peek() !== 'main') this.open('main') }

  private open(page: Page) {
    sound(this.audio, 'pick')
    this.idle = 0
    this.items = []
    this.page.value = page
  }
  private start(fresh: boolean) {
    if (this.leaving) return
    this.leaving = true
    sound(this.audio, 'pick')
    if (fresh) run.value = newRun()
    void this.game?.go(Watch)
  }

  private get narrow() { return this.camera.width < 760 }
  protected look() {
    const { camera } = this
    camera.fit(660, 660)
    if (this.narrow) camera.y = camera.height * 0.13 / camera.zoom
    else camera.x = -camera.width * 0.2 / camera.zoom
  }

  ui(): Child {
    const narrow = live(() => this.narrow)
    const short = live(() => this.camera.height < 620)
    return swap(() => this.page.value, (page) => {
      if (page === 'options') return this.middle(Options(() => this.open('main'), () => sound(this.audio, 'burn')))
      if (page === 'help') return this.middle(HowTo(() => this.open('main')))
      const parts = [this.name(() => (narrow.value ? 64 : short.value ? 74 : 112)), page === 'sure' ? this.sure() : this.main()]
      return swap(() => narrow.value, (small) => small
        ? column({ width: 'grow', height: 'grow', padding: [36, 20, 26, 20], justify: 'between', align: 'center' }, parts)
        : column({ width: 'grow', height: 'grow', padding: [0, 64], justify: 'center', gap: 34 }, parts))
    })
  }

  private middle(child: Child): Child {
    // Scrolls if the screen is lower than the panel. With room to spare, the lighthouse stays in view.
    const narrow = live(() => this.narrow)
    const low = live(() => this.camera.height < 560)
    return column(() => ({
      width: 'grow', height: 'grow', scroll: true, padding: narrow.value ? 16 : [16, 64],
      align: narrow.value ? 'center' : 'start', justify: low.value ? 'start' : 'center',
    }), child)
  }

  private name(size: () => number) {
    return heading(1, 'Last Light', () => [title, { size: size(), letterSpacing: -size() / 40, lineHeight: 0.95 }])
  }

  private main(): Child {
    const entries: [string, () => void][] = []
    const old = run.peek()
    if (old) entries.push([`Continue, night ${old.night}`, () => this.start(false)])
    entries.push(['New game', () => { if (old) this.open('sure'); else this.start(true) }])
    entries.push(['How to play', () => this.open('help')], ['Options', () => this.open('options')])
    if (this.game?.canQuit) entries.push(['Quit', () => this.game?.quit()])
    this.choice.at.value = 0
    const items = entries.map(([label, press], i) => this.choice.item(i, label, press, { width: 'grow' }))
    items[0].autoFocus()
    this.items = items
    return column({ gap: 18, width: 270 }, [
      column({ width: 'grow', gap: 6 }, items).role('navigation').label('Main menu').arrows(),
      best.peek().score > 0 && row({ fill: '#04100fcc', radius: 3, padding: [6, 12] }, text(
        best.peek().night > NIGHTS ? `Best: ${best.peek().score}, all ${NIGHTS} nights` : `Best: ${best.peek().score}, night ${best.peek().night}`, { size: 16, color: AMBER })),
    ])
  }

  private sure(): Child {
    this.choice.at.value = 1
    return column({ width: 270, gap: 10 }, [
      column({ width: 'grow', fill: INK, radius: 3, padding: [10, 14] }, text(`This ends the run you left at night ${run.peek()?.night}.`, body)),
      column({ width: 'grow', gap: 6 }, [
        this.choice.item(0, 'Start over', () => this.start(true), { width: 'grow' }),
        this.choice.item(1, 'Keep it', () => this.open('main'), { width: 'grow' }).autoFocus(),
      ]).arrows(),
    ])
  }
}
