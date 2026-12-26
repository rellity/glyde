// Controls that are made of the others. Whatever they need from the keyboard, from screen readers and from what
// draws the interface is in `node.ts`, so that games can make their own in the same way.

import { computed, effect, read, signal, type Signal, type Value } from '../core/signal'
import { clamp } from '../core/math'
import { Box, Button, Layer, swap, Text, text, toNodes, when, type Child, type Group, type StyleValue, type UINode } from './node'
import type { StyleInput } from './style'

/** What a control reads and changes: a signal, or `{ get value() { … }, set value(v) { … } }` around something else. */
export interface Writable<T> { value: T }

const TRACK = '#8080804d', LIT = '#4a90ff'

// ------------------------------------------------------------------ slider

export interface SlideOptions {
  min?: number
  max?: number
  /** Only values that are this far apart. Keys move by it too, and by a twentieth of the way without it. */
  step?: number
  /** What screen readers say for a value, such as `(v) => `${v} percent``. */
  say?: (value: number) => string
  /** The line, the part of it that is filled, and what is dragged. */
  track?: StyleInput
  bar?: StyleInput
  knob?: StyleInput
}

class Range extends Button {
  private low: number
  private high: number
  private by: number | undefined
  private bar: Box
  private knob: Box
  constructor(private value: Writable<number>, styles: StyleValue, { min = 0, max = 1, step, say, track, bar, knob }: SlideOptions) {
    const parts = [
      new Box(track, null, { width: '100%', height: 6, radius: 3, fill: TRACK, place: 'left' }),
      new Box(bar, null, { width: 0, height: 6, radius: 3, fill: LIT, place: 'left' }),
      new Box(knob, null, { width: 20, height: 20, radius: 10, fill: '#fff', place: 'left', shadow: { y: 1, blur: 4, color: '#0006' } }),
    ]
    super(styles, () => {}, parts, { direction: 'stack', width: 200, height: 24 })
    this.low = min; this.high = max; this.by = step
    ;[, this.bar, this.knob] = parts
    this.range = { min, max, at: () => clamp((value.value - min) / (max - min)), slide: (at) => this.set(min + at * (max - min)) }
    if (say) this.aria('valuetext', () => say(value.value))
    // Only its own parts move, but where they are is part of the layout.
    effect(() => { value.value; this.changed(true) })
  }
  private set(to: number): void {
    const { low, high, by } = this
    // Without the last digits, 0.1 three times is 0.3.
    this.value.value = clamp(+(by ? low + Math.round((to - low) / by) * by : to).toPrecision(12), low, high)
  }
  override arrange(): void {
    const { bar, knob } = this, at = this.range!.at(), left = (this.size[0] - knob.size[0]) * at
    knob.pos[0] = this.pos[0] + left
    bar.size[0] = left + knob.size[0] / 2
  }
  override takes(key: string): boolean {
    const step = this.by ?? (this.high - this.low) / 20, now = this.value.value
    const to = ({ ArrowLeft: now - step, ArrowRight: now + step, PageDown: now - step * 5, PageUp: now + step * 5, Home: this.low, End: this.high } as Record<string, number>)[key]
    if (to === undefined) return false
    this.set(to)
    return true
  }
}
/** Picks a number by dragging, or with the left and right keys. Give it a `label`. */
export const slider = (value: Writable<number>, styles?: StyleValue, options: SlideOptions = {}): Button => new Range(value, styles, options)

// ---------------------------------------------------------------- checkbox

export interface CheckboxOptions {
  /** The square, and what it looks like when it is on. */
  box?: StyleInput
  checked?: StyleInput
  /** What is inside when it is on. */
  mark?: Child
}
/** Turns something on and off. */
export function checkbox(value: Writable<boolean>, label: Child, styles?: StyleValue, { box, checked, mark = '✓' }: CheckboxOptions = {}): Button {
  const square = new Box(() => [box, value.value && [{ fill: LIT }, checked]], when(() => value.value, () => mark), {
    width: 22, height: 22, radius: 5, fill: TRACK, direction: 'stack', size: 15, weight: 700, lineHeight: 1.2, color: '#fff', padding: [2, 0, 0, 4.5],
  })
  // The mark is a picture of what screen readers say anyway.
  square.role('presentation').aria('hidden', true)
  return new Button(styles, () => { value.value = !value.value }, [square, label], { gap: 10, justify: 'start' })
    .role('checkbox').aria('checked', () => value.value)
}

// ------------------------------------------------------- tabs and dropdowns

/** `{ easy: 'Easy', hard: 'Hard' }`, or `[[1, 'One'], [2, 'Two']]` for values that are not strings. It can change. */
export type Choices<T> = Value<readonly (readonly [value: T, name: string])[] | (T extends string ? Readonly<Record<T, string>> : never)>
const listOf = <T>(choices: Choices<T>): readonly (readonly [T, string])[] => {
  const all = read(choices as Value<readonly (readonly [T, string])[] | Record<string, string>>)
  return Array.isArray(all) ? all : Object.entries(all) as unknown as [T, string][]
}

export interface ChoiceOptions {
  /** One of them, and how the chosen one differs. */
  option?: StyleInput
  chosen?: StyleInput
}

class Tab extends Button {
  // Arrows go from one to the next, and what they reach is chosen at once.
  override setState(name: Parameters<Button['setState']>[0], on: boolean): void {
    const fresh = name === 'focus' && on && !this.states.has('focus')
    super.setState(name, on)
    if (fresh && !this.states.has('press')) this.onPress()
  }
}
/** A row of names, of which one is chosen. Show what belongs to it with `swap(() => value.value, …)`. */
export function tabs<T>(value: Writable<T>, choices: Choices<T>, styles?: StyleValue, { option, chosen }: ChoiceOptions = {}): Box {
  return new Box(styles, swap(() => listOf(choices), (all) => all.map(([v, name]) => {
    const on = () => value.value === v
    return new Tab(() => [{ padding: [7, 14], radius: 6, hover: { fill: TRACK } }, option, on() && [{ fill: LIT, color: '#fff', hover: { fill: LIT } }, chosen]], () => { value.value = v }, name)
      .role('tab').aria('selected', on).stop(on)
  })), { direction: 'row', gap: 4 }).arrows().role('tablist')
}

export interface DropdownOptions extends ChoiceOptions {
  /** What opens. */
  list?: StyleInput
}

class Dropdown extends Button {
  constructor(value: Writable<unknown>, choices: Choices<unknown>, styles: StyleValue, { option, chosen, list }: DropdownOptions, open: Signal<boolean>) {
    const name = computed(() => listOf(choices).find(([v]) => v === value.value)?.[1] ?? '')
    super(styles, () => { open.value = true }, [text(() => name.value), text('▾', { lineHeight: 1 })], { padding: [8, 14], radius: 6, gap: 10, justify: 'between', fill: TRACK })
    this.role('combobox').aria('haspopup', 'listbox').aria('expanded', () => open.value)
    const close = () => { open.value = false }
    this.adopt([...this.children, when(() => open.value, () => {
      const all = listOf(choices)
      const items = all.map(([v, name]) => {
        const on = v === value.value
        const item = new Button([{ padding: [8, 14], radius: 4, justify: 'start', align: 'center', hover: { fill: TRACK }, focus: { fill: TRACK } }, option, on && [{ fill: LIT, color: '#fff', hover: { fill: LIT }, focus: { fill: LIT } }, chosen]],
          () => { value.value = v; close() }, name).role('option').aria('selected', on)
        return on ? item.autoFocus() : item
      })
      const box = new Box(list, items, {
        direction: 'column', align: 'stretch', scroll: true, minWidth: this.size[0], maxHeight: 320, padding: 4, radius: 8, fill: '#23262f', color: '#fff',
        shadow: { y: 6, blur: 24, color: '#0008' },
      }).arrows().role('listbox')
      const layer = new Layer({ padding: 8 }, box, close)
      layer.placed = (first) => below(this, box, first ? items.find((i) => i.takesFocus) : undefined)
      return layer
    })])
  }
}
/** Under what it belongs to, or above if there is more room. */
function below(anchor: UINode, list: Box, seen: UINode | undefined): void {
  const [x, y] = anchor.onScreen(), layer = list.parent!, gap = 4
  const under = y + anchor.size[1] + gap, room = layer.size[1] - 8
  const up = under + list.size[1] > room && y > layer.size[1] - under
  list.pos[0] = clamp(x, 8, Math.max(8, layer.size[0] - 8 - list.size[0]))
  list.pos[1] = clamp(up ? y - gap - list.size[1] : under, 8, Math.max(8, room - list.size[1]))
  if (seen) list.scrollY = clamp(seen.pos[1] + seen.size[1] / 2 - list.size[1] / 2, 0, Math.max(0, list.content - list.size[1]))
}

/** Shows what is chosen, and all the others when it is pressed. Give it a `label`. */
export const dropdown = <T>(value: Writable<T>, choices: Choices<T>, styles?: StyleValue, options: DropdownOptions = {}): Button =>
  new Dropdown(value as Writable<unknown>, choices as Choices<unknown>, styles, options, signal(false))

// ------------------------------------------------------------------ dialog

export interface DialogOptions {
  /** What lies over everything else while it is open. */
  behind?: StyleInput
  /** What it is called. Without this, its first heading. */
  label?: Value<string>
  /** Only a button of yours closes it, and not Escape or a press next to it. */
  stays?: boolean
}
/**
 * A box over everything else, for as long as `open` is true. Nothing else can be pressed or gets keys, and when it
 * closes, the focus goes back to where it was.
 */
export function dialog(open: Signal<boolean>, styles: StyleValue, children: () => Child, { behind, label, stays = false }: DialogOptions = {}): Group {
  return when(() => open.value, () => {
    const inside = toNodes(children())
    const box = new Box(styles, inside, {
      direction: 'column', gap: 16, padding: 24, radius: 12, maxWidth: 440, scroll: true, place: 'center', fill: '#23262f', color: '#fff',
      shadow: { y: 12, blur: 48, color: '#000a' },
    }).arrows().role('dialog').aria('modal', true)
    const name = label ?? titleOf(inside)
    if (name !== undefined) box.label(name)
    return new Layer([{ fill: '#000000a0', padding: 16 }, behind], box, stays ? null : () => { open.value = false })
  })
}
function titleOf(nodes: readonly UINode[]): string | undefined {
  for (const n of nodes) {
    const found = n instanceof Text && n.tag !== 'p' ? n.text : titleOf(n.items())
    if (found) return found
  }
}
