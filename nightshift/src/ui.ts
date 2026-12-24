import { box, button, circle, column, fade, heading, image, live, row, Shape, signal, stack, style, swap, text, Transform, when, type Child, type Entity, type Game } from 'glyde'
import { floors } from './floors'
import { jersey, PAINT, pieces, plate } from './look'
import { Menu } from './menu'
import type { Museum } from './museum'
import { clock, progress, run, settings } from './store'

export const words = style({ font: jersey, size: 22, lineHeight: 1.15, color: PAINT.paper })
export const panel = style([words, { fill: plate.panel, padding: 26, gap: 14 }])
export const choice = style([words, {
  width: 'grow', padding: [10, 18], size: 24, fill: plate.button,
  hover: { color: PAINT.gold }, focus: { fill: plate.lit, color: PAINT.ink }, press: { fill: plate.lit, color: '#8a5a1a' },
  disabled: { color: '#ffffff50' },
}])
const tag = style([words, { fill: plate.panel, padding: [8, 14] }])

export const Screen = (game: Museum): Child => {
  const small = live(() => game.small)
  return stack({ width: 'grow', height: 'grow' }, [
    row({ width: 'grow', padding: 12, justify: 'between', align: 'start' }, [
      row([tag, { gap: 8 }], game.floor.pieces.map((p) =>
        image(pieces, () => ({ width: 32, height: 32, opacity: game.taken.value.includes(p) ? 1 : 0.25 }), p))).role('img')
        .label(() => `${game.taken.value.length} of ${game.floor.pieces.length} pieces`),
      button([tag, { hover: { fill: plate.lit, color: PAINT.ink }, focus: { fill: plate.lit, color: PAINT.ink } }], () => game.pause(true), 'Pause'),
    ]),
    when(() => !game.moved.value, () => Opening(game)),
    when(() => game.ready.value && !game.won.value, () => column({ place: 'top', padding: [76, 16] }, text('Now get out through the open door.', [tag, { textAlign: 'center' }]).role('status'))),
    when(() => small.value && !game.won.value, () => Touch(game)),
    when(() => game.paused.value, () => Over(Pause(game))),
    when(() => game.won.value, () => Over(Won(game))),
  ])
}
const Over = (child: Child): Child => column({ width: 'grow', height: 'grow', fill: '#0b0e22b0', scroll: true, padding: 16, align: 'center', justify: 'center' }, child)

const Opening = (game: Museum): Child => column({ place: 'top', padding: [76, 16], align: 'center' },
  column([tag, { gap: 4, align: 'center', maxWidth: 420, textAlign: 'center' }], [
    heading(1, `Floor ${run.floor.peek() + 1}: ${game.floor.name}`, { size: 32, color: PAINT.gold }),
    text(run.caught ? 'They got you. Stay out of the light.' : game.floor.lasers ? 'Three pieces, and mind the red beams.' : 'Take the three pieces, and stay out of their light.'),
    text(() => (game.small ? 'Slide a finger to sneak. Dash is fast, but they hear it.' : 'Arrows or W A S D to sneak. Space to dash, but they hear it.'), { size: 18, color: '#b9bdd0' }),
  ]))

/** Holding this is the same as holding the key. */
const Touch = (game: Museum): Child => row({ place: 'bottom-right', padding: [30, 24] },
  button([words, { width: 92, height: 92, size: 26, fill: plate.button, press: { fill: plate.lit, color: PAINT.ink } }], () => {}, 'Dash')
    .held((on) => (on ? game.input.press('dash') : game.input.release('dash'))))

/** Wherever a finger goes down is the middle of a stick. */
export class Stick {
  private finger: { id: number; x: number; y: number } | null = null
  private parts: Entity[] = []
  constructor(private scene: Museum) {}
  private get input() { return this.scene.input }

  down(p: { id: number; screenX: number; screenY: number }) {
    if (this.finger || !this.scene.small || this.scene.paused.peek()) return
    this.finger = { id: p.id, x: p.screenX, y: p.screenY }
    const { overlay } = this.scene
    this.parts = [overlay.spawn(Transform, circle(1, '#ffffff18', { border: '#ffffff50', z: 20 })), overlay.spawn(Transform, circle(1, '#ffffff70', { z: 21 }))]
    this.move(p)
  }
  move(p: { id: number; screenX: number; screenY: number }) {
    const { finger } = this
    if (finger?.id !== p.id) return
    const x = p.screenX - finger.x, y = p.screenY - finger.y, far = Math.hypot(x, y)
    const reach = 46, k = far > reach ? reach / far : 1
    const value = far < 8 ? 0 : Math.min(1, far / 36) / Math.max(far, 1)
    for (const [name, v] of [['StickLeft', -x], ['StickRight', x], ['StickUp', -y], ['StickDown', y]] as const) this.input.press(name, Math.max(0, v * value))
    const { width, height, zoom } = this.scene.camera
    this.parts.forEach((part, i) => {
      Object.assign(part.get(Transform), { x: (finger.x + (i ? x * k : 0) - width / 2) / zoom, y: (finger.y + (i ? y * k : 0) - height / 2) / zoom })
      const size = (i ? 44 : 112) / zoom
      Object.assign(part.get(Shape), { width: size, height: size, radius: size / 2, borderWidth: i ? 0 : 2 / zoom })
    })
  }
  up(p: { id: number }) {
    if (this.finger?.id !== p.id) return
    this.finger = null
    for (const part of this.parts.splice(0)) part.destroy()
    for (const name of ['StickLeft', 'StickRight', 'StickUp', 'StickDown']) this.input.release(name)
  }
}

const Pause = (game: Museum): Child => {
  const page = signal<'main' | 'options'>('main')
  return swap(() => page.value, (p) => column([panel, { width: 'grow', maxWidth: 380 }], p === 'options' ? Options(game.game, () => { page.value = 'main' }) : [
    heading(1, 'Paused', { size: 40, color: PAINT.gold }),
    column({ width: 'grow', gap: 8 }, [
      button(choice, () => game.pause(false), 'Go on').autoFocus(),
      button(choice, () => game.restart(), 'Start this floor again'),
      button(choice, () => { page.value = 'options' }, 'Options'),
      button(choice, () => { void game.game?.go(Menu, fade()) }, 'Leave the museum'),
    ]).role('navigation').label('Pause menu').arrows(),
  ]))
}

const steps = [0, 0.3, 0.6, 1]
const loud = (v: number) => (v === 0 ? 'off' : v < 0.5 ? 'low' : v < 0.9 ? 'middle' : 'loud')
export function Options(game: Game | null, back: () => void): Child {
  const line = (name: string, value: () => string, press: () => void) =>
    button([choice, { justify: 'between', gap: 12 }], press, [text(name), text(value, { size: 20 })])
  const volume = (key: 'sound' | 'music') => () => {
    const now = settings.peek()[key]
    settings.value = { ...settings.peek(), [key]: steps.find((s) => s > now + 0.05) ?? 0 }
  }
  return [
    heading(1, 'Options', { size: 40, color: PAINT.gold }),
    column({ width: 'grow', gap: 8 }, [
      line('Sounds', () => loud(settings.value.sound), volume('sound')).autoFocus(),
      line('Music', () => loud(settings.value.music), volume('music')),
      line('Rumble', () => (settings.value.rumble ? 'on' : 'off'), () => { settings.value = { ...settings.peek(), rumble: !settings.peek().rumble } }),
      game?.canFullscreen && line('Full screen', () => (game.fullscreen.value ? 'on' : 'off'), () => { game.fullscreen.value = !game.fullscreen.value }),
      box({ height: 4 }),
      button(choice, back, 'Done'),
    ]).arrows(),
  ]
}

const Won = (game: Museum): Child => {
  const last = run.floor.peek() === floors.length - 1
  const quiet = game.sightings === 0
  return column([panel, { width: 'grow', maxWidth: 420 }], [
    heading(1, last ? 'The museum is empty' : 'Out, and up', { size: 40, color: PAINT.gold }),
    text(last ? 'Nine pieces, one full bag. By the time they count, you are asleep in a tree.' : `${game.floor.name} have three pieces less.`),
    text(() => `${clock(game.time)}${game.record ? ', your best so far.' : `. Your best is ${clock(progress.value.best[run.floor.peek()])}.`}`),
    text(quiet ? 'Nobody saw you.' : game.sightings === 1 ? 'They saw you once.' : `They saw you ${game.sightings} times.`, { color: quiet ? PAINT.gold : PAINT.wary }),
    column({ width: 'grow', gap: 8 }, [
      last ? button(choice, () => { void game.game?.go(Menu, fade()) }, 'Go home').autoFocus() : button(choice, () => game.next(), 'Next floor').autoFocus(),
      button(choice, () => game.restart(), 'This floor again'),
    ]).arrows(),
  ])
}
