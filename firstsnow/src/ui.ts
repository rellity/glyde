import { box, button, circle, column, fade, heading, image, live, row, Shape, signal, stack, style, swap, text, Transform, when, type Child, type Entity, type Game } from 'glyde'
import { HEARTS, type Hunt } from './hunt'
import { jersey, PAINT, plate, small, SMALL } from './look'
import { Menu } from './menu'
import { DAYS, FULL, settings, type Weapon } from './store'

export const words = style({ font: jersey, size: 22, lineHeight: 1.15, color: PAINT.paper })
export const panel = style([words, { fill: plate.panel, padding: 26, gap: 14 }])
export const choice = style([words, {
  width: 'grow', padding: [10, 18], size: 24, fill: plate.button,
  hover: { color: PAINT.gold }, focus: { fill: plate.lit, color: PAINT.ink }, press: { fill: plate.lit, color: '#8a5a1a' },
  disabled: { color: '#ffffff50' },
}])
const WEAPONS: Record<Weapon, readonly [name: string, ammo: string]> = { bow: ['Bow', 'arrows'], rifle: ['Rifle', 'cartridges'], shotgun: ['Shotgun', 'shells'] }
const tag = style([words, { fill: plate.panel, padding: [8, 14] }])

export const Screen = (hunt: Hunt): Child => {
  const phone = live(() => hunt.small)
  /** On a phone there is only room for the numbers. */
  const brief = (long: string, short: string) => (phone.value ? short : long)
  const arms = () => { const w = hunt.weapon.value, [name, ammo] = WEAPONS[w]; const n = (w === 'bow' ? hunt.arrows : w === 'rifle' ? hunt.cartridges : hunt.shells).value; return brief(`${name}, ${n} ${ammo}`, `${name} ${n}`) }
  return stack({ width: 'grow', height: 'grow' }, [
    // Red at the edge, while somebody is hurt.
    when(() => hunt.hearts.value < HEARTS && !hunt.ended.value, () => box(() => ({ width: 'grow', height: 'grow', border: hunt.hearts.value > 1 ? { width: 5, color: '#e0634c70' } : { width: 10, color: '#e0634cc0' } }))),
    row({ width: 'grow', padding: 10, justify: 'between', align: 'start', gap: 8 }, [
      column(() => [tag, { gap: 4, size: phone.value ? 18 : 22 }], [
        text(() => brief(`Day ${hunt.day.value} of ${DAYS}, ${hunt.part.value}`, `Day ${hunt.day.value}, ${hunt.part.value.replace('early ', '')}`), { color: PAINT.gold }),
        text(() => brief(`Smokehouse ${hunt.hung.value} of ${FULL}`, `Hung ${hunt.hung.value} of ${FULL}`)),
        row({ gap: 14 }, [text(arms, { color: PAINT.dim }), text(() => brief(`Bag ${hunt.meat.value} of ${hunt.finds.value.includes('bag') ? 18 : 12}`, `Bag ${hunt.meat.value}`), { color: PAINT.dim })]),
      ]),
      row({ gap: 8 }, [
        when(() => !phone.value && hunt.tracks.following.value, () => Trail(hunt)),
        row([tag, { gap: 4, align: 'center', padding: [4, 12] }], [text('Wind', { color: PAINT.dim }), image(small, { width: 40, height: 40 }, () => SMALL.arrow + hunt.blows.value)]).role('img').label('The way the wind blows'),
        button([tag, { hover: { fill: plate.lit, color: PAINT.ink }, focus: { fill: plate.lit, color: PAINT.ink } }], () => hunt.pause(true), 'Pause'),
      ]),
    ]),
    when(() => hunt.message.value && !hunt.ended.value, () => column({ place: 'top', padding: [phone.value ? 124 : 76, 14, 0, 14], align: 'center' }, text(() => hunt.message.value, [tag, { textAlign: 'center', maxWidth: 440 }]).role('status'))),
    when(() => phone.value && hunt.tracks.following.value && !hunt.ended.value, () => column({ place: 'top-right', padding: [64, 10] }, Trail(hunt))),
    when(() => hunt.use.value && !phone.value && !hunt.ended.value, () => column({ place: 'bottom', padding: 34, align: 'center' }, text(() => `E  ${hunt.use.value?.label ?? ''}`, [tag, { color: PAINT.gold }]))),
    when(() => hunt.work.value >= 0 && !hunt.ended.value, () => column({ place: 'bottom', padding: phone.value ? 150 : 34, align: 'center' }, column([tag, { gap: 6, align: 'center' }], [
      text('Butchering', { color: PAINT.gold }),
      row({ width: 160, height: 10, fill: PAINT.ink }, box(() => ({ width: Math.max(1, hunt.work.value * 160), height: 10, fill: PAINT.gold }))),
    ]))),
    when(() => phone.value && !hunt.ended.value, () => Touch(hunt)),
    when(() => hunt.paused.value, () => Over(Pause(hunt))),
    when(() => hunt.ended.value, () => Over(End(hunt))),
  ])
}
/** What they follow, how old its tracks are here, and where those lead. */
const Trail = (hunt: Hunt): Child => row([tag, { gap: 4, align: 'center', padding: [4, 12] }], [
          text(() => { const f = hunt.tracks.following.value; return f ? `${f.kind[0].toUpperCase()}${f.kind.slice(1)}, ${f.text}` : '' }, { color: PAINT.gold }),
          when(() => (hunt.tracks.following.value?.way ?? -1) >= 0, () => image(small, { width: 40, height: 40 }, () => SMALL.arrow + (hunt.tracks.following.value?.way ?? 0))),
        ]).role('status').label('The tracks you follow')
const Over = (child: Child): Child => column({ width: 'grow', height: 'grow', fill: '#0a0d14b0', scroll: true, padding: 16, align: 'center', justify: 'center' }, child)

/** Holding one of these is the same as holding the key. */
const Touch = (hunt: Hunt): Child => {
  const round = style([words, { width: 86, height: 64, size: 22, fill: plate.button, press: { fill: plate.lit, color: PAINT.ink } }])
  const hold = (name: 'draw' | 'sneak' | 'lantern' | 'swap', label: string | (() => string), size: object = {}) => button([round, size], () => {}, typeof label === 'string' ? label : text(label)).held((on) => (on ? hunt.input.press(name) : hunt.input.release(name)))
  return column({ place: 'bottom-right', padding: [26, 18], gap: 10, align: 'end' }, [
    when(() => hunt.use.value, () => button([round, { width: 182, padding: [0, 10], fill: plate.lit, color: PAINT.ink }], () => hunt.use.peek()?.run(), text(() => hunt.use.value?.label ?? ''))),
    row({ gap: 10 }, [hold('sneak', 'Sneak'), hold('lantern', 'Light')]),
    row({ gap: 10 }, [hold('swap', 'Swap'), hold('draw', () => WEAPONS[hunt.weapon.value][0], { height: 84 })]),
  ])
}

/** Wherever a finger goes down is the middle of a stick. */
export class Stick {
  private finger: { id: number; x: number; y: number } | null = null
  private parts: Entity[] = []
  constructor(private scene: Hunt) {}
  private get input() { return this.scene.input }

  down(p: { id: number; screenX: number; screenY: number }) {
    if (this.finger || this.scene.paused.peek()) return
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
    // All the way out is running.
    const value = far < 8 ? 0 : Math.min(1, far / 36) / Math.max(far, 1)
    for (const [name, v] of [['StickLeft', -x], ['StickRight', x], ['StickUp', -y], ['StickDown', y]] as const) this.input.press(name, Math.max(0, v * value))
    if (far > 74) this.input.press('run'); else this.input.release('run')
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
    for (const name of ['StickLeft', 'StickRight', 'StickUp', 'StickDown', 'run']) this.input.release(name)
  }
}

const Pause = (hunt: Hunt): Child => {
  const page = signal<'main' | 'options' | 'keys'>('main')
  const back = () => { page.value = 'main' }
  return swap(() => page.value, (p) => column([panel, { width: 'grow', maxWidth: 400 }], p === 'options' ? Options(hunt.game, back) : p === 'keys' ? Keys(back) : [
    heading(1, 'Paused', { size: 40, color: PAINT.gold }),
    text('Your game is saved.', { color: PAINT.dim }),
    column({ width: 'grow', gap: 8 }, [
      button(choice, () => hunt.pause(false), 'Go on').autoFocus(),
      button(choice, () => { page.value = 'keys' }, 'How to hunt'),
      button(choice, () => { page.value = 'options' }, 'Options'),
      button(choice, () => { void hunt.game?.go(Menu, fade({ color: PAINT.night })) }, 'Leave the valley'),
    ]).role('navigation').label('Pause menu').arrows(),
  ]))
}

export const Keys = (back: () => void): Child => {
  const line = (what: string, how: string) => row({ width: 'grow', gap: 12, justify: 'between' }, [text(what, { color: PAINT.gold }), text(how, { textAlign: 'right' })])
  return [
    heading(1, 'How to hunt', { size: 40, color: PAINT.gold }),
    column({ width: 'grow', gap: 6 }, [
      line('Walk', 'W A S D, left stick'), line('Run', 'Shift, L2'), line('Sneak', 'C, B'), line('Aim, shoot', 'hold the mouse and let go, R2'), line('Other weapon', 'Q, X'), line('Take, open', 'E, A'), line('Lantern', 'F, Y'),
    ]),
    text('Animals hear quick steps, and smell you when the wind blows from you to them. In a raised hide they notice nothing. Read tracks to find them. A rifle is strong, but the whole valley hears it. Wolves fear your lantern, and a bear warns you once.', { size: 20, color: PAINT.dim }),
    button(choice, back, 'Back').autoFocus(),
  ]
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

const End = (hunt: Hunt): Child => {
  const won = hunt.ended.peek() === 'won', share = hunt.hung.peek() / FULL
  return column([panel, { width: 'grow', maxWidth: 440 }], [
    heading(1, won ? 'Let it snow' : 'The first snow', { size: 40, color: PAINT.gold }),
    text(won ? 'The smokehouse is full, the stove is warm, and the wood is dry. Winter can come.'
      : share > 0.6 ? 'The snow is here. There is enough until February. After that, you will fish.' : share > 0 ? 'The snow is here, and the smokehouse is half empty. It will be a long winter with a lot of soup.' : 'The snow is here, and the smokehouse is empty. You pack your things, and go to stay with your sister.'),
    text(won ? `Filled on day ${hunt.day.peek()} of ${DAYS}.` : `${hunt.hung.peek()} of ${FULL}.`, { color: PAINT.gold }),
    column({ width: 'grow', gap: 8 }, [
      button(choice, () => hunt.again(), 'Another autumn').autoFocus(),
      button(choice, () => { void hunt.game?.go(Menu, fade({ color: PAINT.night })) }, 'To the menu'),
    ]).arrows(),
  ])
}
