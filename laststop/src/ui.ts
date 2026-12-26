import { box, button, column, each, heading, image, row, stack, style, text, type Child, type Game, type Signal, type StyleValue } from 'glyde'
import type { Encounter } from './crime'
import { icons, frameOf } from './icons'
import { illegal, ITEMS, nameOf, QUALITY, type ItemId, type Quality } from './items'
import { AMBER, DARK, DIM, GREEN, INK, LINE, PANEL, PAPER, RAISED, RED } from './look'
import { change, settings } from './store'

export const panel = style({ fill: PANEL, color: PAPER, radius: 10, padding: 18, gap: 12, border: { width: 2, color: INK } })
export const title = style({ size: 24, weight: 800, lineHeight: 1.15 })
export const small = style({ size: 14.5, lineHeight: 1.4, color: DIM })
export const plain = style({ size: 16, lineHeight: 1.4 })
export const choice = style({
  width: 'grow', padding: [11, 14], radius: 7, weight: 700, size: 16.5, color: PAPER, fill: RAISED, border: { width: 2, color: LINE }, transition: 0.1, lineHeight: 1.25,
  hover: { fill: '#54443a', border: { width: 2, color: AMBER } }, focus: { fill: '#54443a', border: { width: 2, color: AMBER } }, press: { fill: AMBER, color: INK }, disabled: { opacity: 0.45, border: { width: 2, color: LINE }, fill: RAISED },
})
export const strong = style({ fill: '#b8741d', border: { width: 2, color: AMBER }, color: '#fff6e0', hover: { fill: '#d98d29' }, focus: { fill: '#d98d29', border: { width: 2, color: '#fff3c4' } } })
export const tight = style({ width: 'fit', padding: [8, 11], size: 15 })
export const chip = style({ fill: DARK, color: PAPER, radius: 6, padding: [5, 9], size: 14.5, weight: 700, lineHeight: 1.2 })

export const picture = (id: ItemId, size: number): Child => image(icons, { width: size, height: size }, frameOf(id))
export const gap = (height: number): Child => box({ height, width: 1 })
export const section = (name: string): Child => heading(2, name, { size: 13.5, weight: 800, color: AMBER, letterSpacing: 0.8, lineHeight: 1.3 })

export interface Tile { key: string; id: ItemId; n: number; q?: Quality; hot?: boolean; fake?: boolean; lit?: boolean; note?: string }
const EDGE = ['#7a5a44', LINE, '#e0bb5a'] as const
/** One kind of thing, to be pressed. */
export function tile(t: Signal<Tile>, press: (t: Tile) => void, size = 78): Child {
  const { id } = t.peek()
  return button(() => ({
    width: size, padding: [4, 3, 5, 3], radius: 7, fill: t.value.lit ? '#5a4326' : DARK, border: { width: 2, color: t.value.lit ? AMBER : t.value.hot || t.value.fake ? RED : illegal(id) ? '#b8ee4a' : EDGE[t.value.q ?? 1] },
    hover: { fill: '#4a3b32' }, focus: { fill: '#4a3b32', border: { width: 2, color: '#fff3c4' } }, press: { fill: '#6a5344' }, transition: 0.1,
  }), () => press(t.peek()), stack({ width: 'grow' }, [
    column({ width: 'grow', align: 'center', gap: 1 }, [
      picture(id, size - 34),
      text(nameOf(id).replace('Freeze-dried', 'Dried'), { size: 12, lineHeight: 1.12, textAlign: 'center', color: PAPER, width: 'grow', height: 27, weight: 600 }),
      t.peek().note !== undefined && text(() => t.value.note ?? '', { size: 12, weight: 800, color: AMBER, textAlign: 'center', width: 'grow', lineHeight: 1.1 }),
    ]),
    text(() => (t.value.n > 1 ? `${t.value.n}` : ''), { place: 'top-right', size: 14, weight: 800, color: '#fff', lineHeight: 1, padding: [2, 3] }),
    text(() => (t.value.fake ? 'fake' : t.value.hot ? 'hot' : t.value.q === 2 ? '★' : ''), { place: 'top-left', size: 12, weight: 800, color: t.peek().hot || t.peek().fake ? '#ff8a70' : AMBER, lineHeight: 1, padding: [3, 3] }),
  ])).label(() => { const { q = 1, hot, n } = t.value; return `${n > 1 ? `${n} ` : ''}${nameOf(id, n)}${q === 1 || ITEMS[id].value < 9 ? '' : `, ${QUALITY[q]}`}${hot ? ', stolen' : ''}${t.value.fake ? ', fake' : ''}` })
}
/** Rows of them, as many next to each other as fit. */
export function tiles(list: () => readonly Tile[], press: (t: Tile) => void, across: () => number, empty = 'Nothing.', size = 78): Child {
  // The interface has no rows that break, so they are cut here.
  const rows = () => { const all = list(), n = Math.max(1, across()); return Array.from({ length: Math.ceil(all.length / n) }, (_, i) => ({ i, tiles: all.slice(i * n, i * n + n) })) }
  return column({ width: 'grow', gap: 5 }, [
    each(rows, (r) => r.i, (r) => row({ gap: 5 }, each(() => r.value.tiles, (t) => t.key, (t) => tile(t as Signal<Tile>, press, size)))),
    text(() => (list().length ? '' : empty), () => (list().length ? { size: 1, lineHeight: 0.01 } : small)),
  ])
}
/** A line with a name, words under it, and something at its end. */
export const entry = (name: string, about: string | null, end: Child, press: () => void, more: StyleValue = null, lead: Child = null) =>
  button([choice, { align: 'center', gap: 11 }, more as null], press, [lead, column({ width: 'grow', gap: 2 }, [text(name, { lineHeight: 1.2 }), about ? text(about, { size: 14, weight: 400, lineHeight: 1.32, opacity: 0.82 }) : null]), end])
export const bar = (part: () => number, color: () => string, width: number | 'grow' = 'grow', height = 8): Child =>
  box({ width, height, radius: height / 2, fill: INK }, box(() => ({ width: `${Math.max(0, Math.min(100, part() * 100))}%`, height, radius: height / 2, fill: color() as '#fff' })))

/** Somebody says something, and you choose what to do. Then you read what comes of it. */
export function talk(e: Encounter, said: { value: string; peek(): string }, done: () => void, chosen: (text: string) => void): Child {
  return column({ width: 'grow', gap: 12 }, [
    text(e.who, title),
    text(() => said.value || e.text, { size: 18, lineHeight: 1.45 }),
    said.peek()
      ? button([choice, strong], done, 'Go on').autoFocus()
      : column({ width: 'grow', gap: 7 }, e.choices.map((c, i) => {
        const b = entry(c.label, c.note ?? null, null, () => { if (c.can !== false) chosen(c.do()) }).disabled(c.can === false)
        return i === e.choices.findIndex((c) => c.can !== false) ? b.autoFocus() : b
      })).arrows(),
  ])
}

export const Options = (game: Game | null, back: () => void): Child => {
  const level = (name: string, key: 'sound' | 'music') => button([choice, { justify: 'between' }], () => change({ [key]: settings.peek()[key] > 0.95 ? 0 : Math.round(settings.peek()[key] * 5 + 1) / 5 }), [text(name), text(() => `${Math.round(settings.value[key] * 100)} percent`)])
  return [
    heading(1, 'Options', title),
    column({ width: 'grow', gap: 7 }, [
      level('Sound', 'sound').autoFocus(),
      level('Music', 'music'),
      entry('Easier handiwork', 'For less steady hands. The rest stays the same.', text(() => (settings.value.easy ? 'yes' : 'no')), () => change({ easy: !settings.peek().easy })),
      button(choice, back, 'Done'),
    ]).arrows(),
  ]
}
export const colorOf = (part: number): string => (part > 0.55 ? GREEN : part > 0.28 ? AMBER : RED)
