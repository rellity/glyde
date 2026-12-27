import { box, button, column, fade, heading, live, row, signal, stack, style, swap, text, when, type Child, type Game, type SceneSource } from 'glyde'
import { GOODS } from './cargo'
import type { Drive } from './drive'
import { DIM, GOLD, INK, PAPER, RED } from './look'
import { ROADS } from './roads'
import { sound } from './sounds'
import { buy, chosen, clock, money, PARTS, settings, truck, type Part } from './store'

export const panel = style({ fill: PAPER, color: INK, radius: 14, padding: 22, gap: 14, shadow: { x: 0, y: 10, blur: 30, color: '#2b233866' } })
export const choice = style({
  width: 'grow', padding: [12, 16], radius: 8, weight: 700, size: 17, color: INK, fill: '#efdfc2', transition: 0.1,
  hover: { fill: GOLD }, focus: { fill: GOLD }, press: { fill: '#ff9d3c' },
})
export const strong = style({ fill: RED, color: PAPER, hover: { color: INK }, focus: { color: INK }, press: { color: INK } })
const tag = style({ fill: '#2b2338cc', color: PAPER, radius: 8, padding: [7, 12], size: 17, weight: 700 })
export const small = style({ size: 15, lineHeight: 1.45, color: DIM })

/** Three stars, of which some are full. */
export const Stars = (full: number, size = 20): Child => row({ gap: 3 }, [0, 1, 2].map((i) => text('★', { size, lineHeight: 1, color: i < full ? '#f0a020' : '#2b233826' })))

export const Screen = (game: Drive): Child => {
  const tiny = live(() => game.small), time = live(() => clock(game.time))
  const { cargo, count } = game.road
  return stack({ width: 'grow', height: 'grow' }, [
    column({ width: 'grow', padding: 14, gap: 10 }, [
      row({ width: 'grow', gap: 8, justify: 'between' }, [
        row({ gap: 8 }, [
          text(() => `${game.aboard.value} of ${count} ${count === 1 ? GOODS[cargo].one : GOODS[cargo].many}`, tag),
          text(() => time.value, tag),
        ]),
        button([tag, { hover: { fill: RED }, focus: { fill: RED } }], () => game.pause(true), 'Pause'),
      ]),
      box({ width: 'grow', height: 6, radius: 3, fill: '#2b233866' }, box(() => ({ width: `${game.progress.value * 100}%`, height: 6, radius: 3, fill: GOLD }))),
    ]),
    when(() => game.hint.value, () => column({ place: 'top', padding: [84, 16], align: 'center', gap: 8 }, [
      text(game.road.about, [tag, { textAlign: 'center', size: 18 }]),
      text(() => (tiny.value ? 'Hold the right pedal for gas, the left one to brake.' : 'Right arrow for gas, left arrow to brake and go back. R starts over.'), [tag, { textAlign: 'center', weight: 400, size: 15 }]),
    ])),
    when(() => tiny.value && !game.result.value && game.state.value !== 'failed', () => Pedals(game)),
    when(() => game.paused.value, () => Over(Pause(game))),
    when(() => game.state.value === 'failed', () => Over(Failed(game))),
    when(() => game.result.value !== null, () => Over(Arrived(game))),
  ])
}
export const Over = (child: Child): Child => column({ width: 'grow', height: 'grow', fill: '#2b233888', scroll: true, padding: 16, align: 'center', justify: 'center' }, child)

const Pedals = (game: Drive): Child => {
  const pedal = style({ width: 104, height: 92, radius: 16, fill: '#2b233899', color: PAPER, size: 18, weight: 700, border: { width: 2, color: '#fdf3e066' }, press: { fill: RED } })
  const hold = (name: string, code: 'gas' | 'brake') => button(pedal, () => {}, name).held((on) => (on ? game.input.press(code) : game.input.release(code)))
  return row({ place: 'bottom', width: 'grow', padding: [22, 16], justify: 'between' }, [hold('Brake', 'brake'), hold('Gas', 'gas')])
}

/** The menu puts itself here. It is a road too, so this file cannot import it. */
export const home: { menu: SceneSource | null } = { menu: null }
const toMenu = (game: Drive) => { if (home.menu) void game.game?.go(home.menu, fade({ color: INK, seconds: 0.5 })) }

const Pause = (game: Drive): Child => {
  const page = signal<'main' | 'options'>('main')
  return swap(() => page.value, (p) => column([panel, { width: 'grow', maxWidth: 380 }], p === 'options' ? Options(game.game, () => { page.value = 'main' }) : [
    heading(1, 'Paused', { size: 30, weight: 800 }),
    column({ width: 'grow', gap: 8 }, [
      button(choice, () => game.pause(false), 'Go on').autoFocus(),
      button(choice, () => game.again(), 'Start this road over'),
      button(choice, () => { page.value = 'options' }, 'Options'),
      button(choice, () => toMenu(game), 'Back to the menu'),
    ]).role('navigation').label('Pause menu').arrows(),
  ]))
}

const Failed = (game: Drive): Child => column([panel, { width: 'grow', maxWidth: 380 }], [
  heading(1, game.why.peek(), { size: 26, weight: 800, lineHeight: 1.2 }),
  text(`${Math.round(game.progress.peek() * 100)} percent of the way.`, small),
  column({ width: 'grow', gap: 8 }, [
    button([choice, strong], () => game.again(), 'Try again').autoFocus(),
    button(choice, () => toMenu(game), 'Back to the menu'),
  ]).arrows(),
])

const Arrived = (game: Drive): Child => {
  const { cargo, stars, pay, time, record } = game.result.peek()!, { count, cargo: kind, par } = game.road
  const page = signal<'result' | 'shop'>('result'), next = game.number + 1
  return swap(() => page.value, (p) => column([panel, { width: 'grow', maxWidth: 420 }], p === 'shop' ? Workshop(game, () => { page.value = 'result' }) : [
    row({ width: 'grow', justify: 'between', align: 'center' }, [heading(1, stars ? 'Delivered' : 'Too little', { size: 30, weight: 800 }), Stars(stars, 32)]),
    text(`${cargo} of ${count} ${count === 1 ? GOODS[kind].one : GOODS[kind].many} in ${clock(time)}.${record ? ' Your best so far.' : ''}`, [small, { color: INK, size: 17 }]),
    text(stars === 0 ? 'At least half of it has to arrive.' : stars < 3 ? `Three stars: all of it, within ${clock(par)}.` : 'It does not get better than this.', small),
    text(`You earn ${pay}. That makes ${money.peek()}.`, { weight: 700 }),
    column({ width: 'grow', gap: 8 }, [
      stars > 0 && next < ROADS.length && button([choice, strong], () => { chosen.value = next; void game.game?.go(game.constructor as typeof Drive, fade({ color: INK, seconds: 0.5 })) }, `Next: ${ROADS[next].name}`).autoFocus(),
      stars > 0 && next < ROADS.length ? button(choice, () => game.again(), 'Drive again') : button([choice, strong], () => game.again(), 'Drive again').autoFocus(),
      button(choice, () => { page.value = 'shop' }, 'Workshop'),
      button(choice, () => toMenu(game), 'Back to the menu'),
    ]).arrows(),
  ]))
}

interface Owner { audio: Parameters<typeof sound>[0] }
export const Workshop = (scene: Owner, back: () => void): Child => [
  row({ width: 'grow', justify: 'between', align: 'center' }, [heading(1, 'Workshop', { size: 30, weight: 800 }), text(() => `${money.value}`, [tag, { fill: GOLD, color: INK }]).label('Money')]),
  column({ width: 'grow', gap: 8 }, [
    ...(Object.keys(PARTS) as Part[]).map((part, i) => {
      const { name, about, prices } = PARTS[part]
      const b = button([choice, { justify: 'between', align: 'center', gap: 12 }], () => { if (buy(part)) sound(scene.audio, 'pay') }, [
        column({ gap: 2, width: 'grow' }, [text(name), text(about, { size: 14, weight: 400, lineHeight: 1.3 })]),
        column({ gap: 4, align: 'end' }, [
          text(() => { const price = prices[truck.value[part]]; return price === undefined ? 'Best' : `${price}` }, () => ({ color: (prices[truck.value[part]] ?? 0) > money.value ? '#2b233870' : INK })),
          row({ gap: 3 }, prices.map((_, k) => box(() => ({ width: 14, height: 6, radius: 2, fill: truck.value[part] > k ? RED : '#2b233826' })))),
        ]),
      ])
      return i ? b : b.autoFocus()
    }),
    button(choice, back, 'Back'),
  ]).arrows(),
]

export const Options = (game: Game | null, back: () => void): Child => {
  const level = (name: string, key: 'sound' | 'music') => button([choice, { justify: 'between' }], () => { settings.value = { ...settings.peek(), [key]: settings.peek()[key] > 0.95 ? 0 : Math.round(settings.peek()[key] * 5 + 1) / 5 } }, [text(name), text(() => `${Math.round(settings.value[key] * 100)} percent`)])
  return [
    heading(1, 'Options', { size: 30, weight: 800 }),
    column({ width: 'grow', gap: 8 }, [
      level('Sound', 'sound').autoFocus(),
      level('Music', 'music'),
      button([choice, { justify: 'between' }], () => { settings.value = { ...settings.peek(), rumble: !settings.peek().rumble } }, [text('Gamepad shakes'), text(() => (settings.value.rumble ? 'yes' : 'no'))]),
      button([choice, { justify: 'between' }], () => {
        const fps = !game?.showFps.peek()
        settings.value = { ...settings.peek(), fps }
        if (game) game.showFps.value = fps
      }, [text('Frames per second'), text(() => (game?.showFps.value ? 'shown' : 'hidden'))]),
      button(choice, back, 'Done'),
    ]).arrows(),
  ]
}
