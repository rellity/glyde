import { Backdrop, button, Circle, column, effect, heading, iris, live, Rect, row, Scene, signal, Sprite, stack, swap, text, type Child } from 'glyde'
import { floors } from './floors'
import { art, cityFar, cityNear, glow, PAINT, raccoon } from './look'
import { Museum } from './museum'
import { allSounds, playMusic, sound } from './sounds'
import { clock, progress, run, settings } from './store'
import { choice, Options, panel } from './ui'

/** On a roof across the street, above the city. */
export class Menu extends Scene {
  background = '#141b45' as const
  assets = [...art, ...allSounds]
  private page = signal<'main' | 'floors' | 'options'>('main')
  private done = () => {}
  private sitting = this.add(new Sprite(raccoon.sheet, { x: 62, y: 77, anchorY: 0.9, clip: raccoon.clips['idle-side'] }))
  private moon = this.overlay.add(new Circle(17, '#f3f1e6', { x: 70, y: -72, z: -90 }))
  private get tall() { return this.camera.height > this.camera.width }

  enter() {
    this.moon.add(glow(90, '#7fb4ff50', { z: -1 }))
    this.add(new Backdrop(cityFar, { y: 14, follow: 0.2, followY: 0.8, repeat: 'x', driftX: -1.5, z: -80 }))
    this.add(new Backdrop(cityNear, { y: 46, follow: 0.5, followY: 0.9, repeat: 'x', driftX: -4, z: -70 }))
    this.add(new Rect(4000, 800, PAINT.night, { y: 478, z: -60 }))
    this.add(new Rect(4000, 3, '#3d4478', { y: 79, z: -59 }))
    this.done = effect(() => { settings.value.music; playMusic(this.audio, 'calm') })
  }
  exit() { this.done() }

  private start(floor: number) {
    run.floor.value = floor
    run.caught = 0
    void this.game?.go(Museum, iris({ seconds: 0.8, color: PAINT.ink }))
  }

  override paint(...args: Parameters<Scene['paint']>) {
    const { camera } = this
    camera.zoom = Math.max(2, Math.floor(Math.min(camera.width / 260, camera.height / 170)))
    // On a phone the roof is above the menu, not behind it.
    camera.y = this.tall ? 77 + camera.height * 0.17 / camera.zoom : 0
    this.sitting.x = this.tall ? 40 : 62
    this.moon.y = this.tall ? -camera.height * 0.38 / camera.zoom : -72
    return super.paint(...args)
  }
  keyDown(code: string) {
    if (code === 'Escape' || code === 'PadB') this.page.value = 'main'
    else sound(this.audio, 'move')
  }

  ui(): Child {
    const { page } = this
    const tall = live(() => this.tall)
    const main = (): Child => [
      heading(1, 'Night Shift', { size: 60, lineHeight: 0.95, color: PAINT.gold }),
      text('You are a raccoon. The museum is closed. Take what is marked, and get out unseen.', { color: '#b9bdd0' }),
      column({ width: 'grow', gap: 8 }, [
        button(choice, () => this.start(Math.min(floors.length, progress.peek().open) - 1), () => (progress.value.best[0] ? 'Go on' : 'Break in')).autoFocus(),
        button(choice, () => { page.value = 'floors' }, 'Choose a floor'),
        button(choice, () => { page.value = 'options' }, 'Options'),
        this.game?.canQuit && button(choice, () => this.game?.quit(), 'Quit'),
      ]).role('navigation').label('Menu').arrows(),
    ]
    const choose = (): Child => [
      heading(1, 'Floors', { size: 40, color: PAINT.gold }),
      column({ width: 'grow', gap: 8 }, [
        ...floors.map((f, i) => {
          const b = button([choice, { justify: 'between', gap: 12 }], () => this.start(i), [text(`${i + 1}. ${f.name}`), text(() => (progress.value.best[i] ? clock(progress.value.best[i]) : ''), { size: 20 })])
            .disabled(() => i >= progress.value.open)
          return i ? b : b.autoFocus()
        }),
        button(choice, () => { page.value = 'main' }, 'Back'),
      ]).arrows(),
    ]
    return stack({ width: 'grow', height: 'grow' }, row(() => ({ width: 'grow', height: 'grow', padding: 20, align: tall.value ? 'end' : 'center', scroll: true }),
      swap(() => page.value, (p) => column([panel, { width: 'grow', maxWidth: 380 }], p === 'main' ? main() : p === 'floors' ? choose() : Options(this.game, () => { page.value = 'main' })))))
  }
}
