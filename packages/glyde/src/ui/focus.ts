import { Box, Button, type Input, Layer, Picture, Text, type UINode } from './node'

/** What has the keyboard, for hosts where the engine draws it. */
export interface Focus {
  node: UINode | null
  /** Show it. Not after a click, as in browsers. */
  visible: boolean
  /** Position in the text of an input. */
  caret: number
}

/** In browsers, inputs show their own text and only need its color. */
export type InkInput = (input: Input, css: string) => void

/** Does this element matter on its own, and not only through its children? */
export const isElement = (n: UINode): boolean =>
  !(n instanceof Box || n instanceof Picture) || n instanceof Button || n instanceof Layer || n.style.scroll === true || n.style.fill !== undefined ||
  Boolean(n.ariaLabel || n.ariaRole) || (n instanceof Box && n.hasArrows)

/** Does it catch the pointer, so that the world behind it does not get it? */
export const isSolid = (n: UINode): boolean => isElement(n) && (!(n instanceof Text) || n.isSelectable)

/** How far along a slider a place on the screen is. The knob is the last of its parts, and its middle follows. */
export function slideTo(n: Button, x: number): number {
  const knob = n.children.at(-1)?.size[0] ?? 0
  return Math.max(0, Math.min(1, (x - n.onScreen()[0] - knob / 2) / Math.max(1, n.size[0] - knob)))
}

/** The nearest of some places in the direction of an arrow key. */
export function nearest<T>(key: string, from: readonly [x: number, y: number], places: readonly { item: T; x: number; y: number }[]): T | null {
  const way = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[key]
  if (!way) return null
  let best: T | null = null
  let least = Infinity
  for (const { item, x, y } of places) {
    const along = (x - from[0]) * way[0] + (y - from[1]) * way[1]
    const aside = Math.abs((x - from[0]) * way[1]) + Math.abs((y - from[1]) * way[0])
    if (along < 1 || along + aside * 3 >= least) continue
    least = along + aside * 3
    best = item
  }
  return best
}
