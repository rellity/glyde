import { box, button, column, fade, heading, image, live, row, signal, stack, style, swap, text, when, type Child, type Game, type Scene, type SceneSource } from 'glyde'
import type { End } from './end'
import { DIM, INK, map, PAPER, TEAMS } from './look'
import type { Play } from './play'
import { match, newMatch, nextSeat, SEATS, seats, settings } from './store'

const PINK = TEAMS[0].color, YELLOW = TEAMS[2].color
export const panel = style({ fill: PAPER, color: INK, radius: 18, padding: 22, gap: 14, shadow: { x: 0, y: 10, blur: 30, color: '#120a2480' } })
export const choice = style({
  width: 'grow', padding: [12, 16], radius: 10, weight: 700, size: 17, color: INK, fill: '#ece4f4', transition: 0.1,
  hover: { fill: YELLOW }, focus: { fill: YELLOW }, press: { fill: '#ffb52e' },
})
export const strong = style({ fill: INK, color: PAPER, hover: { color: INK }, focus: { color: INK }, press: { color: INK } })
export const small = style({ size: 15, lineHeight: 1.45, color: DIM })
const percent = (share: number) => `${Math.round(share * 100)}%`

/** The scenes put themselves here, because they need this file. */
export const scenes: { menu: SceneSource | null; play: SceneSource | null } = { menu: null, play: null }
const go = (game: Game, to: SceneSource | null) => { if (to) void game.go(to, fade({ color: INK, seconds: 0.5 })) }
export const start = (game: Game) => { newMatch(); go(game, scenes.play) }

const Over = (child: Child): Child => column({ width: 'grow', height: 'grow', fill: '#1a103088', scroll: true, padding: 16, align: 'center', justify: 'center' }, child)

export const Screen = (game: Play): Child => {
  const tiny = live(() => game.small), tall = live(() => game.tall), ids = game.court.rollers.map((r) => r.id)
  return stack({ width: 'grow', height: 'grow' }, [
    row({ width: 'grow', height: 62, padding: [8, 12], gap: 8, align: 'center' }, [
      text(() => `${game.clock.value}`, { size: 28, weight: 900, color: '#ffffff', width: 44, textAlign: 'center' }).label('Seconds left'),
      row({ width: 'grow', gap: 6 }, ids.map((id) => {
        const { name, color, ink } = TEAMS[id]
        return row({ width: 'grow', height: 38, radius: 10, fill: color, padding: [0, 10], align: 'center', justify: 'between' }, [
          when(() => !tiny.value, () => text(name, { color: ink, size: 16, weight: 700 })),
          text(() => percent(game.shares.value[id]), { color: ink, size: 18, weight: 900 }).label(`${name} has`),
        ])
      })),
      button({ padding: [10, 14], radius: 10, fill: '#ffffff26', color: '#ffffff', weight: 700, hover: { fill: PINK }, focus: { fill: PINK } }, () => game.pause(true), 'Pause'),
    ]),
    when(() => game.call.value, () => column({ place: 'center', width: 'grow', align: 'center', padding: 16 }, column({ fill: '#241a3ae8', radius: 16, padding: [12, 22], gap: 5, align: 'center', maxWidth: 440 }, [
      text(() => game.call.value, { size: 84, weight: 900, lineHeight: 1.05, color: YELLOW }),
      when(() => game.state.value === 'ready', () => column({ gap: 5, align: 'center' }, [
        text(game.arena.name, { size: 22, weight: 800, color: '#ffffff', textAlign: 'center' }),
        text(game.arena.about, { size: 16, color: '#ffffff', textAlign: 'center', lineHeight: 1.35 }),
        match.round === 0 && text(() => `${tiny.value ? 'Slide a finger to roll.' : 'Cover the most floor.'} Your own paint is fast, that of others slow. Dash into them${tiny.value ? '' : ' with Space, Enter or A'}.`, { size: 15, color: '#d9cff0', textAlign: 'center', lineHeight: 1.35 }),
      ])),
    ]))),
    when(() => tiny.value && !game.paused.value && game.state.value !== 'done', () => row({ place: 'bottom', width: 'grow', padding: 20, justify: 'between', align: 'end' }, [
      // Where the rest of the floor is.
      when(() => tall.value && !game.arena.dark, () => box({ width: 168, height: 101, radius: 8, fill: PAPER, border: { width: 2, color: '#ffffff' }, padding: 2 }, image(map, { width: 164, height: 97, radius: 6 })), () => box({ width: 1, height: 1 })),
      button({ width: 104, height: 104, radius: 52, fill: '#ffffff30', border: { width: 3, color: '#ffffffb0' }, color: '#ffffff', size: 20, weight: 800, align: 'center', justify: 'center', press: { fill: PINK } }, () => {}, 'Dash').held((on) => { if (on) game.dash() }),
    ])),
    when(() => game.paused.value, () => Over(Pause(game))),
    when(() => game.state.value === 'done', () => Over(Result(game))),
  ])
}

const Pause = (game: Play): Child => {
  const page = signal<'main' | 'options'>('main'), lost = live(() => game.lost)
  return swap(() => page.value, (p) => column([panel, { width: 'grow', maxWidth: 380 }], p === 'options' ? Options(() => { page.value = 'main' }) : [
    heading(1, 'Paused', { size: 30, weight: 900 }),
    when(() => lost.value, () => text(() => `${lost.value} is not connected. Press a button on it, or change who plays in the menu.`, [small, { color: INK }]).role('alert')),
    column({ width: 'grow', gap: 8 }, [
      button(choice, () => game.pause(false), 'Go on').autoFocus(),
      button(choice, () => { page.value = 'options' }, 'Options'),
      button(choice, () => go(game.game, scenes.menu), 'Back to the menu'),
    ]).role('navigation').label('Pause menu').arrows(),
  ]))
}

/** One color in a list: its place, a bar for its part of the floor, and points. */
const Line = (place: number, id: number, share: number, points: string): Child => {
  const word = style({ weight: 800, size: 16, fill: PAPER, radius: 5, padding: [2, 7] })
  return row({ width: 'grow', gap: 10, align: 'center' }, [
    text(`${place + 1}`, { width: 18, weight: 900, size: 18 }),
    stack({ width: 'grow', height: 34, radius: 8, fill: '#ece4f4' }, [
      box({ width: `${Math.max(3, Math.min(100, share * 200))}%`, height: 34, radius: 8, fill: TEAMS[id].color }),
      row({ width: 'grow', height: 34, padding: [0, 6], align: 'center', justify: 'between' }, [text(TEAMS[id].name, word), text(percent(share), word)]),
    ]),
    text(points, { width: 34, weight: 900, size: 18, textAlign: 'right' }),
  ])
}

const Result = (game: Play): Child => {
  const order = game.order.peek(), shares = game.shares.peek(), last = match.round >= settings.peek().rounds
  return column([panel, { width: 'grow', maxWidth: 440 }], [
    heading(1, `${TEAMS[order[0]].name} wins the round`, { size: 28, weight: 900, lineHeight: 1.15 }),
    text(`Round ${match.round} of ${settings.peek().rounds}`, small),
    column({ width: 'grow', gap: 8 }, order.map((id, place) => Line(place, id, shares[id], `+${3 - place}`))),
    text(`Points so far: ${order.map((id) => `${TEAMS[id].name} ${match.points[id]}`).join(', ')}`, small),
    button([choice, strong], () => game.next(), last ? 'To the winners' : 'Next round').autoFocus(),
  ])
}

/** Beside the picture, or below it on a phone. */
const Side = (scene: Scene, child: Child): Child => {
  const tall = live(() => scene.camera.width < scene.camera.height)
  return stack({ width: 'grow', height: 'grow' }, row(() => ({ width: 'grow', height: 'grow', padding: 20, align: tall.value ? 'end' : 'center', scroll: true }), child))
}

export const Final = (scene: End): Child => Side(scene, column([panel, { width: 'grow', maxWidth: 380 }], [
  heading(1, `${TEAMS[scene.order[0]].name} wins`, { size: 38, weight: 900, lineHeight: 1.1 }),
  column({ width: 'grow', gap: 8 }, scene.order.map((id, place) => { const { points, share } = scene.row(id); return Line(place, id, share, `${points}`) })),
  text('Points, and the part of all floors.', small),
  column({ width: 'grow', gap: 8 }, [
    button([choice, strong], () => start(scene.game), 'Again').autoFocus(),
    button(choice, () => go(scene.game, scenes.menu), 'Back to the menu'),
  ]).arrows(),
]))

const Seats = (scene: Scene, back: () => void): Child => [
  heading(1, 'Who plays?', { size: 30, weight: 900 }),
  text('Choose a color to change who plays it. Browsers see a gamepad after a button was pressed on it.', small),
  column({ width: 'grow', gap: 8 }, [
    ...TEAMS.map(({ name, color }, i) => {
      const b = button([choice, { justify: 'between', align: 'center', gap: 10 }], () => { seats.value = nextSeat(seats.peek(), i, scene.input.players.map((p) => p.number)) }, [
        row({ gap: 10, align: 'center' }, [box({ width: 20, height: 20, radius: 10, fill: color, border: { width: 2, color: '#ffffff' } }), text(name)]),
        text(() => SEATS[seats.value[i]], { size: 15, weight: 400 }),
      ])
      return i ? b : b.autoFocus()
    }),
    button(choice, back, 'Done'),
  ]).arrows(),
]

const Options = (back: () => void): Child => {
  const level = (name: string, key: 'sound' | 'music') => button([choice, { justify: 'between' }], () => { settings.value = { ...settings.peek(), [key]: settings.peek()[key] > 0.95 ? 0 : Math.round(settings.peek()[key] * 5 + 1) / 5 } }, [text(name), text(() => `${Math.round(settings.value[key] * 100)} percent`)])
  return [
    heading(1, 'Options', { size: 30, weight: 900 }),
    column({ width: 'grow', gap: 8 }, [
      level('Sound', 'sound').autoFocus(),
      level('Music', 'music'),
      button([choice, { justify: 'between' }], () => { settings.value = { ...settings.peek(), rumble: !settings.peek().rumble } }, [text('Gamepads shake'), text(() => (settings.value.rumble ? 'yes' : 'no'))]),
      button(choice, back, 'Done'),
    ]).arrows(),
  ]
}

export type Page = 'main' | 'seats' | 'options'
export const MenuPages = (scene: Scene, page: { value: Page }, main: () => Child): Child => {
  const back = () => { page.value = 'main' }
  return Side(scene, swap(() => page.value, (p) => column([panel, { width: 'grow', maxWidth: 380 }], p === 'main' ? main() : p === 'seats' ? Seats(scene, back) : Options(back))))
}
