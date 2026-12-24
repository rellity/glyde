import { box, button, column, heading, live, row, signal, stack, style, swap, text, when, type Child } from 'glyde'
import type { Quarry } from './quarry'
import { best, choose, clock, keys, nameOf, usual, type Action } from './store'

const INK = '#1d2737', PAPER = '#f6ead2', FIRE = '#e5562f'
const panel = style({ fill: PAPER, color: INK, radius: 10, padding: 22, gap: 14, shadow: { x: 0, y: 10, blur: 30, color: '#00000055' } })
const choice = style({
  width: 'grow', padding: [11, 16], radius: 6, weight: 700, size: 17, color: INK, fill: '#e6d5b3', transition: 0.1,
  hover: { fill: '#ffd84a' }, focus: { fill: '#ffd84a' }, press: { fill: '#ffa62b' },
})
const tag = style({ fill: '#1d2737cc', color: PAPER, radius: 6, padding: [6, 11], size: 17, weight: 700 })
const small = style({ size: 15, lineHeight: 1.45 })

export const Screen = (game: Quarry): Child => {
  const small = live(() => game.small)
  const time = live(() => clock(game.time))
  return stack({ width: 'grow', height: 'grow' }, [
    row({ width: 'grow', padding: 14, gap: 8, justify: 'between' }, [
      row({ gap: 8 }, [
        text(() => `${game.sparks.value} of ${game.total} sparks`, tag),
        text(() => time.value, tag),
      ]),
      button([tag, { hover: { fill: FIRE }, focus: { fill: FIRE } }], () => game.pause(true), 'Pause'),
    ]),
    when(() => game.hint.value, () => Hint(game)),
    when(() => small.value, () => Touch(game)),
    when(() => game.paused.value, () => Over(Pause(game))),
    when(() => game.won.value, () => Over(Won(game))),
  ])
}

const Over = (child: Child): Child => column({ width: 'grow', height: 'grow', fill: '#1d273799', scroll: true, padding: 16, align: 'center', justify: 'center' }, child)

const Hint = (game: Quarry): Child => {
  const first = (a: Action) => nameOf(keys.value[a].find((c) => !/^(Pad|Stick)/.test(c)) ?? keys.value[a][0] ?? '?')
  return column({ place: 'top', padding: [70, 16], align: 'center' },
    text(() => (game.small ? 'Collect the sparks and light the last fire.' : `${first('left')} and ${first('right')} to run, ${first('jump')} to jump. A gamepad works too.`), [tag, { textAlign: 'center' }]))
}

/** Holding one of these is the same as holding a key. */
const Touch = (game: Quarry): Child => {
  const pad = style({ width: 68, height: 68, radius: 34, fill: '#1d273780', color: PAPER, size: 26, weight: 700, border: { width: 2, color: '#f6ead266' }, press: { fill: FIRE } })
  const key = (sign: string, name: string, action: Action) => button(pad, () => {}, sign).label(name).held((on) => (on ? game.input.press(action) : game.input.release(action)))
  return row({ place: 'bottom', width: 'grow', padding: [26, 18], justify: 'between', align: 'end' }, [
    row({ gap: 12 }, [key('<', 'Run left', 'left'), key('>', 'Run right', 'right')]),
    key('^', 'Jump', 'jump'),
  ])
}

const Pause = (game: Quarry): Child => {
  const page = signal<'main' | 'keys'>('main')
  return swap(() => page.value, (p) => column([panel, { width: 'grow', maxWidth: 400 }], p === 'keys' ? Keys(() => { page.value = 'main' }) : [
    heading(1, 'Paused', { size: 30, weight: 800 }),
    column({ width: 'grow', gap: 8 }, [
      button(choice, () => game.pause(false), 'Go on').autoFocus(),
      button(choice, () => { page.value = 'keys' }, 'Change the keys'),
      button(choice, () => game.restart(), 'Start over'),
      game.game?.canQuit && button(choice, () => game.game?.quit(), 'Quit'),
    ]).role('navigation').label('Pause menu').arrows(),
  ]))
}

const names: Record<Action, string> = { left: 'Run left', right: 'Run right', down: 'Drop down', jump: 'Jump', pause: 'Pause' }
/** What the next key is for. The scene asks this before anything else. */
const waiting = signal<Action | null>(null)
const Keys = (back: () => void): Child => {
  let last: Action = 'left'
  return swap(() => waiting.value, (action) => {
    if (action) {
      last = action
      // Nothing here has the focus, so that Enter and the buttons of a gamepad can be chosen too.
      return [
        heading(1, names[action], { size: 30, weight: 800 }),
        text('Press the new key, or a button of the gamepad. Escape leaves it as it is.', small).role('status'),
        button(choice, () => { waiting.value = null }, 'Leave it'),
      ]
    }
    return [
      heading(1, 'Keys', { size: 30, weight: 800 }),
      column({ width: 'grow', gap: 6 }, [
        ...(Object.keys(names) as Action[]).map((action) => {
          const b = button([choice, { justify: 'between', gap: 12 }], () => { waiting.value = action }, [
            text(names[action]),
            text(() => keys.value[action].slice(0, 2).map(nameOf).join(', ') || 'none', { weight: 400, size: 15 }),
          ])
          return action === last ? b.autoFocus() : b
        }),
        box({ height: 4 }),
        button(choice, () => { keys.value = usual }, 'Back to the usual keys'),
        button(choice, back, 'Done'),
      ]).arrows(),
    ]
  })
}
export function take(code: string): boolean {
  const action = waiting.peek()
  if (!action) return false
  waiting.value = null
  if (code !== 'Escape') choose(action, code)
  return true
}

const Won = (game: Quarry): Child => column([panel, { width: 'grow', maxWidth: 400 }], [
  heading(1, 'The quarry is warm again', { size: 28, weight: 800, lineHeight: 1.15 }),
  text(`${game.sparks.peek()} of ${game.total} sparks in ${clock(game.time)}, with ${game.falls.peek()} ${game.falls.peek() === 1 ? 'fall' : 'falls'}.`, small),
  text(game.record ? 'Your best so far.' : `Your best: ${best.peek().sparks} sparks in ${clock(best.peek().time)}.`, small),
  button(choice, () => game.restart(), 'Play again').autoFocus(),
])
