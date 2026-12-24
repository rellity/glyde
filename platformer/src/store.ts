import { saved, type Actions } from 'glyde'

export const usual = {
  left: ['ArrowLeft', 'KeyA', 'StickLeft', 'PadLeft'],
  right: ['ArrowRight', 'KeyD', 'StickRight', 'PadRight'],
  down: ['ArrowDown', 'KeyS', 'StickDown', 'PadDown'],
  jump: ['Space', 'ArrowUp', 'KeyW', 'PadA'],
  pause: ['Escape', 'KeyP', 'PadStart'],
} satisfies Actions
export type Action = keyof typeof usual

/** What the player chose. The scene follows it, so a change counts right away. */
export const keys = saved<Record<Action, readonly string[]>>('ember/keys', usual)
export const best = saved('ember/best', { time: 0, sparks: 0 })

/** The first keyboard key and the first button of the gamepad can be changed. The rest stays. */
export function choose(action: Action, code: string): void {
  const pad = /^(Pad|Stick)/
  const same = (c: string) => pad.test(c) === pad.test(code)
  const next = Object.fromEntries(Object.entries(keys.peek()).map(([name, codes]) =>
    // One key does one thing.
    [name, name === action ? [code, ...codes.filter((c) => c !== code && !same(c))] : codes.filter((c) => c !== code)])) as unknown as Record<Action, readonly string[]>
  keys.value = next
}
/** `KeyW` is W, `ArrowLeft` is Left arrow. */
export function nameOf(code: string): string {
  const arrow = /^Arrow(.*)/.exec(code)
  if (arrow) return `${arrow[1]} arrow`
  return code.replace(/^(Key|Digit)/, '').replace(/^Pad(.+)/, 'Gamepad $1').replace(/^Stick(\d?)(.+)/, (_, n, way) => `Stick ${n ? `${n} ` : ''}${way.toLowerCase()}`).replace(/([a-z])([A-Z])/g, '$1 $2')
}
export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`
