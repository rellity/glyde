// The first thing a player sees: a circle rolls to the left, leaves the word
// behind, and becomes a square. Browsers play it from the HTML page, before any
// script has loaded. Native games draw it. Both take their numbers from here.

import { blue, green, red, type ColorInput } from './core/color'

/** What the game needs to know about it. */
export interface Splash {
  /** Resolves when it was seen, or skipped. */
  played(): Promise<void>
  /** Somebody pressed a key while the page showed a scene that has not started yet. */
  readonly skipped?: Promise<void>
  /** Fade out: the game is ready underneath. */
  leave(): void
}

export const WORD = 'glyde'
export const GROUND = '#2340ff'
/** Seconds. The circle becomes a square while it still rolls, so that the last turn can be seen. */
export const TIME = { still: 0.3, roll: 0.85, square: { from: 0.8, for: 0.35 }, rest: 0.3, fade: 0.35 }
export const PLAYED = TIME.still + TIME.roll + TIME.rest
/** In parts of the font size, and the dot in parts of the mark. The ring keeps the letters apart from the mark while they come out from under it. */
export const SIZE = { font: 64, mark: 0.72, gap: 0.26, corner: 0.2, spacing: -0.02, weight: 800, dot: 0.17, dotAt: 0.27, ring: 0.09 }

/** White, or nearly black on a light ground. */
export const inkOn = (ground: ColorInput): `#${string}` =>
  red(ground) * 0.299 + green(ground) * 0.587 + blue(ground) * 0.114 > 160 ? '#14161f' : '#ffffff'

export const HEX = /^#([\da-f]{3}|[\da-f]{6})$/i
/** The color behind it, or null for none. Takes what `splash()` of the Window returned. */
export const groundOf = (choice: unknown): `#${string}` | null => {
  if (choice === true) return GROUND
  // A scene draws itself.
  if (choice === undefined || choice === false || typeof choice === 'function') return null
  if (typeof choice === 'string' && HEX.test(choice)) return choice as `#${string}`
  throw new Error(`\`splash()\` has to return a color such as '#101a6b', a scene class, or nothing, not ${JSON.stringify(choice)}`)
}
