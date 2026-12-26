import { alpha, button, column, heading, live, Scene, signal, stack, swap, text, type Child, type Pen } from 'glyde'
import { icon } from './icons'
import { ALL_ITEMS } from './items'
import { AMBER, dust, INK, PAPER, person, pool, tiles, wood } from './look'
import { LAST_DAY } from './rules'
import { allSounds, playMusic, sound } from './sounds'
import { front, Station } from './station'
import { begin, best, reload, settings, there } from './store'
import { choice, Options, panel, plain, small, strong, title } from './ui'
import { ALL_KINDS } from './people'

/** The booth at night, from outside. */
export class Menu extends Scene {
  background = INK as '#fff'
  assets = allSounds
  private page = signal<'main' | 'sure' | 'help' | 'options'>('main')
  enter() { settings.peek(); playMusic(this.audio, 'below') }
  keyDown(code: string) { if (code === 'Escape' || code === 'PadB') this.page.value = 'main'; else sound(this.audio, 'move') }
  private get tall() { return this.camera.width < 800 }
  frame() {
    const { camera, tall } = this
    camera.x = 0; camera.y = -120
    camera.fit(520, 420, tall ? camera.width : camera.width * 0.6, tall ? camera.height * 0.5 : camera.height * 0.95)
    camera.shiftX = tall ? 0 : 0.19; camera.shiftY = tall ? 0.22 : 0.02
  }
  step() {}
  draw(g: Pen) {
    const time = this.steps / this.stepRate, b = this.camera.bounds, cx = (b.left + b.right) / 2, w = b.right - b.left + 4, on = 0.92 + Math.sin(time * 1.4) * 0.08 - (Math.sin(time * 0.61) > 0.99 ? 0.5 : 0)
    g.rect(cx, -180, w, 460, '#6f8a7e', { shader: tiles, value: 28 })
    g.rect(cx, 24 + b.bottom / 2, w, b.bottom, '#2a2420', { to: '#15110f' }); g.rect(cx, 24, w, 8, '#c9b27a88'); g.rect(cx, -380, w, 60, '#2c211b')
    // The booth
    g.rect(0, -128, 336, 296, INK, { radius: 8 }); g.rect(0, -128, 324, 284, '#6b4a2f', { shader: wood })
    g.rect(0, -160, 268, 160, INK, { radius: 5 }); g.rect(0, -160, 256, 148, '#8a6a42', { to: '#c98f42' })
    for (const y of [-196, -148]) { g.rect(0, y, 252, 6, '#4a3018'); for (let i = 0; i < 8; i++) icon(g, ALL_ITEMS[(i * 11 + (y < -170 ? 3 : 29)) % ALL_ITEMS.length], -108 + i * 31, y - 17, 30) }
    g.mask((g) => g.rect(0, -160, 256, 148, '#fff'), (g) => g.at({ x: 0, y: -84, scale: 0.62 }, (g) => person(g, 'veteran', 23, time, 0.4)))
    g.blend('add', (g) => g.rect(0, -170, 420, 300, alpha('#ffb85a', 0.42 * on), { shader: pool }))
    g.rect(0, -80, 300, 16, INK, { radius: 3 }); g.rect(0, -82, 294, 10, '#a8794c', { radius: 2 })
    for (let i = 0; i < 6; i++) g.rect(-120 + i * 48, -30, 40, 74, '#573a24', { border: '#3a2516', borderWidth: 3 })
    // Awning
    for (let i = 0; i < 9; i++) { const x = -168 + i * 37.4; g.polygon([x, -276, x + 37.4, -276, x + 41 + (i - 4) * 3, -236, x - 4 + (i - 4) * 3, -236], i % 2 ? '#e4d3ac' : '#b0412e') }
    g.rect(0, -276, 344, 8, INK)
    // Two in front of it, who wait
    const who = Math.floor(time / 14)
    for (const [i, x] of [[0, -206], [1, 212]]) { const k = ALL_KINDS[(who + i * 5) % ALL_KINDS.length]; g.at({ x, y: 66, scale: 0.72 }, (g) => { g.rect(0, 40, 96, 130, '#1b1613', { radius: 10 }); person(g, k, 31 + who + i * 17, time, 0.2) }) }
    g.blend('add', (g) => g.rect(0, 60, 560, 220, alpha('#ffb85a', 0.2 * on), { shader: pool }))
    g.rect(cx, -120, w, 520, alpha('#ffe9c0', 0.14), { shader: dust })
    g.rect(cx, (b.top + b.bottom) / 2, w, b.bottom - b.top + 4, '#0a080733')
  }
  private start(fresh: boolean) {
    sound(this.audio, 'bell')
    if (fresh) begin(Math.floor(Math.random() * 1e9)); else reload()
    void this.game?.go(new Station(fresh ? [
      'You sit on a suitcase in the old ticket booth, and it is yours now. The one who ran it before you went up the stairs in spring, and did not come down again.',
      'You are a survivor like the other two hundred down here. You have no trade, 30 chits, and a shelf with a few things on it.',
      `The council gives you this place as long as you pay. And they tell you what the others do not know yet: the water pump will last another ${LAST_DAY} days. It needs a controller, a ceramic filter and a rotor. Nobody has them.`,
    ] : []))
  }
  ui(): Child {
    const narrow = live(() => this.tall), back = () => { this.page.value = 'main' }, old = there()
    const pages = {
      main: (): Child => [
        heading(1, 'Last Stop', { size: 54, weight: 900, lineHeight: 1, color: AMBER, letterSpacing: -1 }),
        text('A shop in a metro station, 23 years after the bombs.', [small, { size: 16 }]),
        column({ width: 'grow', gap: 7 }, [
          old && !(old.over && old.over !== 'won') && button([choice, strong], () => this.start(false), `Go on, day ${old.day}`).autoFocus(),
          old ? button(choice, () => { if (old.over) this.start(true); else this.page.value = 'sure' }, 'New life') : button([choice, strong], () => this.start(true), 'Begin').autoFocus(),
          button(choice, () => { this.page.value = 'help' }, 'How it works'),
          button(choice, () => { this.page.value = 'options' }, 'Options'),
          this.game?.canQuit && button(choice, () => this.game?.quit(), 'Quit'),
        ]).role('navigation').label('Menu').arrows(),
        best.peek().days > 0 && text(best.peek().won ? 'You have saved the station before.' : `Your longest life: ${best.peek().days} days.`, small),
      ],
      sure: (): Child => [heading(1, 'Begin again?', title), text(`The life of day ${old?.day} is then gone.`, plain), column({ width: 'grow', gap: 7 }, [button(choice, () => this.start(true), 'Begin a new life'), button([choice, strong], back, 'Keep it').autoFocus()]).arrows()],
      help: (): Child => [
        heading(1, 'How it works', title),
        ...['Trade goods for goods. What somebody needs is worth much more to them. Chits, the ration stamps, fill the gap.', 'Not everything is what it seems. Things can be worn, stolen or imitations. "Check" helps, and a monocle from the Appraisers helps more.', 'A guild teaches a trade. You wire, solder, forge, sew, distill, weigh and cook with your own hands: how well you do it decides what comes out.', 'Go up to look for things as long as you have air, or pay people who go for you.', 'Every night you eat, drink, and heal. Every fourth night the council takes its fee.', 'Forbidden goods bring much, and the Wardens. Everything has its price down here.'].map((t) => text(t, { size: 15.5, lineHeight: 1.42 })),
        button([choice, strong], back, 'Back').autoFocus(),
      ],
      options: (): Child => Options(this.game, back),
    }
    return stack({ width: 'grow', height: 'grow' }, swap(() => narrow.value, (tall) => column({ width: 'grow', height: 'grow', padding: tall ? 10 : [20, 40], align: tall ? 'center' : 'end', justify: tall ? 'end' : 'center', scroll: true },
      swap(() => this.page.value, (p) => column([panel, { width: 'grow', maxWidth: 400, padding: 22, gap: 14, color: PAPER }], pages[p]())))))
  }
}
front.menu = Menu
