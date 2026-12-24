import { Scene } from './scene'
import { box, button, column, heading, row, text, type Child } from './ui/node'
import { style } from './ui/style'

const choice = style({
  padding: [10, 16], radius: 6, weight: 700, color: '#1b1420', fill: '#ffffff', hover: { fill: '#ffe08a' }, focus: { fill: '#ffe08a' },
})

/** What the player sees after a mistake in the game, instead of a picture that stands still. */
export class Crash extends Scene {
  background = '#3a1d3f' as const
  constructor(private error: unknown, private again: () => void, private details: boolean) { super() }

  ui(): Child {
    const { error } = this
    const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    // The first line of a stack is often the message again.
    const stack = this.details && error instanceof Error ? (error.stack ?? '').split('\n').filter((l) => !message.includes(l.trim())).slice(0, 14).join('\n') : ''
    return column({ width: 'grow', height: 'grow', scroll: true, padding: 24, align: 'center', justify: 'center', color: '#ffffff' },
      column({ width: 'grow', maxWidth: 720, gap: 16 }, [
        heading(1, 'The game stopped', { size: 34, weight: 800 }),
        text('A mistake in the game ended it. What was saved before is still there.', { size: 17, lineHeight: 1.45 }),
        box({ width: 'grow', fill: '#00000040', radius: 6, padding: 14 },
          text(stack ? `${message}\n\n${stack}` : message, { size: 14, lineHeight: 1.5, font: 'Consolas, monospace' }).selectable()),
        row({ gap: 10 }, [
          button(choice, this.again, 'Start again').autoFocus(),
          this.game?.canQuit && button(choice, () => this.game?.quit(), 'Quit'),
        ]).arrows(),
      ]))
  }
}
