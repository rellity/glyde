import { button, column, effect, fade, heading, isometric, Light, live, Particles, row, Scene, signal, stack, swap, text, Transform, type Child } from 'glyde'
import { Hunt } from './hunt'
import { art, makeLand, PAINT } from './look'
import { allSounds, playMusic, sound } from './sounds'
import { best, DAYS, game as store, settings } from './store'
import { choice, Keys, Options, panel } from './ui'
import { SIZE, SMOKEHOUSE, STOVE, TILE, valley } from './valley'

/** The cabin on an evening, with light in the windows. In the snow, once the smokehouse was full. */
export class Menu extends Scene {
  background = PAINT.night
  assets = [...art, ...allSounds]
  view = isometric({ tile: TILE, width: 64, height: 32, level: 48 })
  private winter = best.peek().day > 0
  land = makeLand({ columns: SIZE, rows: SIZE, levels: 3, size: 16, near: 2, piece: (land, part) => valley(land, part, this.winter), things: { animal: { make: (world) => world.spawn(Transform), keep: () => null } } })
  private smoke = new Particles({ life: [3, 5], speed: [8, 16], angle: -0.6, spread: 0.6, size: [5, 8], sizeTo: [18, 30], up: 150, rise: [14, 22], colors: ['#c8c8c850', '#c8c8c830', '#c8c8c800'] })
  private flakes = new Particles({ life: 4, speed: [5, 30], size: [1.5, 3], up: [140, 220], rise: [-56, -44], colors: ['#ffffff'], limit: 1200 })
  systems = [this.smoke, this.flakes]
  private page = signal<'main' | 'options' | 'keys'>('main')
  private done = () => {}
  private get tall() { return this.camera.height > this.camera.width }

  enter() {
    this.land.sky = this.winter ? '#6c7cb0' : '#5c659c'
    const lamp = (x: number, y: number, radius: number, color: number) => this.world.spawn(Transform.with({ x: x * TILE, y: y * TILE }), Light.with({ radius, color }))
    lamp(STOVE.column + 0.5, STOVE.row + 1.3, 220, 0xff4a9cff)
    lamp(98.5, 87.9, 190, 0xff6ab8ff)
    lamp(SMOKEHOUSE.column + 1, SMOKEHOUSE.row + 2.4, 80, 0xff3a80ff)
    this.land.setOpen(96, 85, 'south', true)
    this.done = effect(() => { settings.value.music; playMusic(this.audio, 'night') })
  }
  exit() { this.done() }
  step() {
    if (this.steps % 40 === 0) this.smoke.burst((STOVE.column + 0.5) * TILE, (STOVE.row + 0.5) * TILE, 1)
    if (this.winter) for (let i = 0; i < 2; i++) this.flakes.burst(this.camera.x + (Math.random() - 0.5) * 1000, this.camera.y + (Math.random() - 0.5) * 1000, 1)
  }

  override paint(...args: Parameters<Scene['paint']>) {
    const { camera } = this
    camera.zoom = Math.max(1, Math.round(Math.min(camera.width / 520, camera.height / 330) * 2) / 2)
    // The house is beside the menu, or above it on a phone.
    const off = this.view.unproject(this.tall ? 0 : -camera.width * 0.2 / camera.zoom, this.tall ? camera.height * 0.24 / camera.zoom : 0)
    camera.x = 97.5 * TILE + off.x
    camera.y = 83.5 * TILE + off.y
    return super.paint(...args)
  }
  keyDown(code: string) {
    if (code === 'Escape' || code === 'PadB') this.page.value = 'main'
    else sound(this.audio, 'move')
  }
  private start(fresh: boolean) {
    if (fresh) store.value = { now: null }
    void this.game?.go(Hunt, fade({ color: PAINT.night, seconds: 0.8 }))
  }

  ui(): Child {
    const { page } = this, tall = live(() => this.tall), back = () => { page.value = 'main' }
    const main = (): Child => {
      const now = store.peek().now
      return [
        heading(1, 'First Snow', { size: 60, lineHeight: 0.95, color: PAINT.gold }),
        text(this.winter ? `The smokehouse was full on day ${best.peek().day}. Can you do it sooner?` : `The snow comes in ${DAYS} days. By then, the smokehouse has to be full.`, { color: PAINT.dim }),
        column({ width: 'grow', gap: 8 }, [
          now && button(choice, () => this.start(false), `Go on, day ${now.day}`).autoFocus(),
          now ? button(choice, () => this.start(true), 'Start over') : button(choice, () => this.start(true), 'Go hunting').autoFocus(),
          button(choice, () => { page.value = 'keys' }, 'How to hunt'),
          button(choice, () => { page.value = 'options' }, 'Options'),
          this.game?.canQuit && button(choice, () => this.game?.quit(), 'Quit'),
        ]).role('navigation').label('Menu').arrows(),
      ]
    }
    return stack({ width: 'grow', height: 'grow' }, row(() => ({ width: 'grow', height: 'grow', padding: 20, align: tall.value ? 'end' : 'center', scroll: true }),
      swap(() => page.value, (p) => column([panel, { width: 'grow', maxWidth: 400 }], p === 'main' ? main() : p === 'keys' ? Keys(back) : Options(this.game, back)))))
  }
}
