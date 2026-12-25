import { button, column, effect, heading, signal, text, type Child, type Scene } from 'glyde'
import { ARENAS, HEIGHT, WIDTH } from './arenas'
import { Floor } from './floor'
import { TEAMS } from './look'
import { Play } from './play'
import { playMusic, sound } from './sounds'
import { best, settings } from './store'
import { choice, MenuPages, scenes, small, start, strong, type Page } from './ui'

/** Behind the menu, four bots play. */
export class Menu extends Floor {
  private page = signal<Page>('main')
  private quiet = () => {}
  constructor() { super(ARENAS[0], ['hard', 'hard', 'hard', 'hard']) }
  override enter() {
    super.enter()
    this.quiet = effect(() => { settings.value.music; playMusic(this.audio, 'menu') })
  }
  override exit() { this.quiet() }
  protected override noise() {}
  override step(dt: number) { super.step(dt); this.advance(dt) }
  override keyDown(code: string) {
    if (code === 'Escape' || code === 'PadB') this.page.value = 'main'
    else sound(this.audio, 'move')
  }
  override paint(...args: Parameters<Scene['paint']>) {
    const { camera } = this, { width, height } = camera, tall = height > width
    // The menu covers a part of the floor, so its middle is beside that, or above it on a phone.
    camera.zoom = tall ? height * 0.55 / HEIGHT : Math.max(width / WIDTH, height / HEIGHT) * 0.95
    camera.shiftX = tall ? 0 : -0.12
    camera.shiftY = tall ? 0.24 : 0
    return super.paint(...args)
  }

  override ui(): Child {
    const { page, game } = this
    return MenuPages(this, page, () => [
      heading(1, 'Spill', { size: 68, weight: 900, lineHeight: 0.95, color: TEAMS[0].color }),
      text('Roll, leave paint, and have more of the floor than the others. One to four players.', small),
      column({ width: 'grow', gap: 8 }, [
        button([choice, strong], () => start(game), 'Play').autoFocus(),
        button(choice, () => { page.value = 'seats' }, 'Who plays?'),
        button([choice, { justify: 'between' }], () => { settings.value = { ...settings.peek(), rounds: settings.peek().rounds >= 5 ? 1 : settings.peek().rounds + 2 } }, [text('Rounds'), text(() => `${settings.value.rounds}`)]),
        button(choice, () => { page.value = 'options' }, 'Options'),
        game.canQuit && button(choice, () => game.quit(), 'Quit'),
      ]).role('navigation').label('Menu').arrows(),
      best.peek().share > 0 && text(`Most ever: ${Math.round(best.peek().share * 100)} percent of a floor. Games won: ${best.peek().won}.`, small),
    ])
  }
}
scenes.menu = Menu
scenes.play = Play
