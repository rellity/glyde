// UI elements are long-lived objects, built once by UI functions. Bindings
// change them in place, so nothing is re-created or compared.

import { effect, isReactive, onCleanup, read, scope, signal, type Readable, type Signal, type Value } from '../core/signal'
import { applyStates, layoutDiffers, paintValues, style, type StateName, type Style, type StyleInput, type TextStyle } from './style'
import type { Sheet } from '../gpu/sheet'
import { platform } from '../platform'
import type { FontSpec, Line, Mark } from './text'

export type Child = UINode | string | number | (() => string | number) | Readable<string | number> | false | null | undefined | readonly Child[]
export type StyleValue = StyleInput | Readable<StyleInput> | (() => StyleInput)

export abstract class UINode {
  parent: UINode | null = null
  children: UINode[] = []
  /** Set on the root only. */
  onChange: ((layout: boolean) => void) | null = null

  // Style
  base: Style = {}
  style: Style = {}
  states = new Set<StateName>()

  // Layout results: size, position in the document of the nearest scroll area, both per axis [x, y]
  size: [number, number] = [0, 0]
  pos: [number, number] = [0, 0]
  pref: [number, number] = [0, 0]
  min: [number, number] = [0, 0]
  content = 0
  scrollY = 0
  font!: FontSpec

  // Paint
  paint = paintValues({})
  private from = this.paint
  private to = this.paint
  private elapsed = 0

  // Mirror
  el: HTMLElement | null = null
  ariaLabel = ''
  ariaRole = ''
  readonly ariaMore = new Map<string, string>()
  /** What lies over everything, such as dialogs. Set on the root only, by the layout. */
  layers: Layer[] = []

  /** Called by constructors: applies the style now, and again when it is reactive and changes. */
  protected bindStyle(value: StyleValue, ...defaults: StyleInput[]): void {
    const set = (s: StyleInput) => {
      this.base = style(...defaults, s)
      this.restyle()
    }
    if (isReactive(value)) effect(() => set(read(value as Value<StyleInput>)))
    else set(value as StyleInput)
  }

  setState(name: StateName, on: boolean): void {
    if (this.states.has(name) === on) return
    if (on) this.states.add(name)
    else this.states.delete(name)
    this.restyle()
  }

  private restyle(): void {
    const next = this.states.size ? applyStates(this.base, this.states) : this.base
    const moved = layoutDiffers(this.style, next)
    const first = this.to === this.from && !this.parent
    this.style = next
    this.to = paintValues(next)
    this.elapsed = 0
    // Before it is on screen there is nothing to animate from.
    if (first || !next.transition) this.paint = this.from = this.to
    else {
      this.from = this.paint.slice()
      this.paint = this.from.slice()
      animating.add(this)
    }
    this.changed(moved)
  }

  /** Move a transition forward. Returns false when it is done. */
  animate(dt: number): boolean {
    this.elapsed += dt
    const t = Math.min(1, this.elapsed / (this.style.transition || 1e-6))
    const ease = 1 - (1 - t) ** 3
    for (let i = 0; i < this.paint.length; i++) this.paint[i] = this.from[i] + (this.to[i] - this.from[i]) * ease
    this.changed(false)
    return t < 1
  }

  changed(layout: boolean): void {
    let n: UINode = this
    while (n.parent) n = n.parent
    n.onChange?.(layout)
  }

  protected adopt(children: UINode[]): void {
    this.children = children
    for (const c of children) c.parent = this
  }

  /** Children with `when` and `each` groups opened up. Those that lie over everything belong to the root. */
  items(out: UINode[] = []): UINode[] {
    for (const c of this.children) {
      if (c instanceof Group) c.items(out)
      else if (!(c instanceof Layer)) out.push(c)
    }
    out.push(...this.layers)
    return out
  }

  /** Where its corner is on screen. */
  onScreen(): [x: number, y: number] {
    let [x, y] = this.pos
    for (let p = this instanceof Layer ? null : this.parent; p; p = p instanceof Layer ? null : p.parent) if (p.style.scroll) { x += p.pos[0]; y += p.pos[1] - p.scrollY }
    return [x, y]
  }
  /** After the layout has given it a size and a place. For what styles cannot say. */
  arrange(): void {}
  /** A key while it has the focus, also from a gamepad. Returns true if it was for this. */
  takes(_key: string): boolean { return false }

  /** What assistive technology calls this element. */
  label(text: Value<string>): this {
    if (isReactive(text)) effect(() => { this.ariaLabel = read(text); this.changed(true) })
    else this.ariaLabel = text as string
    return this
  }
  role(role: string): this { this.ariaRole = role; return this }
  /** What else assistive technology should know: `aria('expanded', () => open.value)`. */
  aria(name: string, value: Value<string | number | boolean>): this {
    const set = (v: string | number | boolean) => { this.ariaMore.set(name, String(v)); this.changed(true) }
    if (isReactive(value)) effect(() => set(read(value)))
    else set(value as string | number | boolean)
    return this
  }
}

/** Elements whose transition is still running. */
export const animating = new Set<UINode>()

export class Box extends UINode {
  constructor(value: StyleValue, children: Child, ...defaults: StyleInput[]) {
    super()
    this.bindStyle(value, ...defaults)
    this.adopt(toNodes(children))
  }
  hasArrows = false
  /** Let the arrow keys move between the buttons and inputs inside. */
  arrows(): this { this.hasArrows = true; return this }
}

/** One frame of an image. Give it a label unless it is only decoration. */
export class Picture extends UINode {
  frame = 0
  constructor(readonly sheet: Sheet, styles: StyleValue, frame: Value<number>) {
    super()
    this.bindStyle(styles, { width: sheet.frameWidth, height: sheet.frameHeight })
    const set = (f: number) => { this.frame = f; this.changed(false) }
    if (isReactive(frame)) effect(() => set(read(frame)))
    else set(frame as number)
  }
}

export type TextTag = 'p' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6'

/** Part of a text with its own look. */
export interface Span extends Omit<TextStyle, 'lineHeight'> { text: string }
export type TextContent = string | number | readonly (string | Span)[]

export class Text extends UINode {
  text = ''
  spans: readonly (string | Span)[] | null = null
  marks: Mark[] | null = null
  lines: Line[] = []
  isSelectable = false
  constructor(value: Value<TextContent>, styles: StyleValue, public tag: TextTag = 'p') {
    super()
    this.bindStyle(styles)
    const set = (v: TextContent) => {
      const spans = typeof v === 'object' ? v : null
      const next = spans ? spans.map((p) => (typeof p === 'string' ? p : p.text)).join('') : String(v)
      if (next === this.text && !spans && !this.spans) return
      this.spans = spans
      this.marks = null
      this.text = next
      this.changed(true)
    }
    if (isReactive(value)) effect(() => set(read(value)))
    else set(value as TextContent)
  }
  /** Let people select this text. It then receives pointer events instead of the world behind it. */
  selectable(): this { this.isSelectable = true; return this }
}

export class Button extends Box {
  isDisabled = false
  takesFocus = false
  /** Does Tab stop here? */
  isStop = true
  /** For what is dragged: how far it is, from 0 to 1, and a way to change that. */
  range: { min: number; max: number; at(): number; slide(at: number): void } | null = null
  private onHeld: ((on: boolean) => void) | null = null
  private onActive: ((on: boolean) => void) | null = null
  constructor(styles: StyleValue, public onPress: () => void, children: Child, ...defaults: StyleInput[]) {
    super(styles, children, { direction: 'row', align: 'center', justify: 'center' }, ...defaults)
  }
  /** Focus this button when it appears. */
  autoFocus(): this { this.takesFocus = true; return this }
  /** Of several that belong together, Tab stops only at one, and arrow keys reach the others. */
  stop(value: Value<boolean>): this {
    effect(() => { this.isStop = read(value); this.changed(true) })
    return this
  }
  /** Called when the button is pointed at or focused, and when that ends. */
  active(fn: (on: boolean) => void): this { this.onActive = fn; return this }
  /** Called when a finger or the mouse goes down on the button, and when it lets go. For controls on a touch screen. */
  held(fn: (on: boolean) => void): this { this.onHeld = fn; return this }
  override setState(name: StateName, on: boolean): void {
    if (name === 'press' && this.states.has('press') !== on) this.onHeld?.(on)
    const isActive = () => this.states.has('hover') || this.states.has('focus')
    const before = isActive()
    super.setState(name, on)
    if (isActive() !== before) this.onActive?.(!before)
  }
  disabled(value: Value<boolean>): this {
    effect(() => {
      this.isDisabled = read(value)
      this.setState('disabled', this.isDisabled)
      this.changed(true)
    })
    return this
  }
}

/** Leads to another page. In browsers it is a real link, with everything that belongs to one. */
export class Link extends Button {
  isCurrent = false
  constructor(styles: StyleValue, public href: string, children: Child) {
    super(styles, () => platform().openLink(href), children)
  }
  /** Is this the page being shown? */
  current(value: Value<boolean>): this {
    effect(() => { this.isCurrent = read(value); this.changed(true) })
    return this
  }
}

export class Input extends UINode {
  hint = ''
  constructor(public value: Signal<string>, styles: StyleValue) {
    super()
    this.bindStyle(styles)
    effect(() => { value.value; this.changed(true) })
  }
  placeholder(text: string): this { this.hint = text; return this }
}

/** Holds children that come and go. Layout looks straight through it. */
export class Group extends UINode {
  replace(children: UINode[]): void {
    for (const c of this.children) c.parent = null
    this.adopt(children)
    this.changed(true)
  }
}

/**
 * Lies over everything else and covers the whole screen, wherever it is in the tree. While there is one, only what
 * is inside it can be used.
 */
export class Layer extends Box {
  /** Its content was given a size and a place, for the first time or again. */
  placed: ((first: boolean) => void) | null = null
  private fresh = true
  /** `close` is for Escape, and for a press next to its content. */
  constructor(styles: StyleValue, children: Child, readonly close: (() => void) | null = null) { super(styles, children, { direction: 'stack' }) }
  override arrange(): void { this.placed?.(this.fresh); this.fresh = false }
}

export function toNodes(child: Child, out: UINode[] = []): UINode[] {
  if (child === false || child === null || child === undefined) return out
  if (Array.isArray(child)) for (const c of child) toNodes(c, out)
  else if (child instanceof UINode) out.push(child)
  else out.push(new Text(child as Value<string | number>, null))
  return out
}

// ------------------------------------------------------- functions to use

export const box = (styles: StyleValue, children?: Child): Box => new Box(styles, children)
export const row = (styles: StyleValue, children?: Child): Box => new Box(styles, children, { direction: 'row' })
export const column = (styles: StyleValue, children?: Child): Box => new Box(styles, children, { direction: 'column' })
/** Children lie on top of each other. Each one picks its spot with `place`. */
export const stack = (styles: StyleValue, children?: Child): Box => new Box(styles, children, { direction: 'stack' })
export const text = (value: Value<TextContent>, styles?: StyleValue): Text => new Text(value, styles)
/** Part of a text with its own font, weight or color: `text(['Press ', span('Enter', { weight: 700 })])`. */
export const span = (text: string, look: Omit<Span, 'text'>): Span => ({ ...look, text })
export const heading = (level: 1 | 2 | 3 | 4 | 5 | 6, value: Value<TextContent>, styles?: StyleValue): Text =>
  new Text(value, styles, `h${level}`)
export const button = (styles: StyleValue, onPress: () => void, children: Child): Button => new Button(styles, onPress, children)
export const link = (styles: StyleValue, href: string, children: Child): Link => new Link(styles, href, children)
export const input = (value: Signal<string>, styles?: StyleValue): Input => new Input(value, styles)

/** A frame of an image. `styles` can set another size than the frame's own. */
export const image = (sheet: Sheet, styles?: StyleValue, frame: Value<number> = 0): Picture => new Picture(sheet, styles, frame)

/** Shows one thing or another. What is hidden is thrown away, and built again when it returns. */
export function when(condition: () => unknown, then: () => Child, otherwise?: () => Child): Group {
  const group = new Group()
  let shown: boolean | null = null
  let dispose = () => {}
  effect(() => {
    const on = Boolean(condition())
    if (on === shown) return
    shown = on
    dispose()
    // Detached from this effect, or it would be thrown away whenever the condition re-runs.
    const made = detached(() => toNodes(on ? then() : otherwise?.()))
    dispose = made.dispose
    group.replace(made.value)
  })
  onCleanup(() => dispose())
  return group
}

/** Builds its content again whenever the value changes. For keeping parts of it, use bindings, `when` or `each`. */
export function swap<T>(value: () => T, render: (value: T) => Child): Group {
  const group = new Group()
  let dispose = () => {}
  let shown: { value: T } | null = null
  effect(() => {
    const next = value()
    if (shown && Object.is(shown.value, next)) return
    shown = { value: next }
    dispose()
    const made = detached(() => toNodes(render(next)))
    dispose = made.dispose
    group.replace(made.value)
  })
  onCleanup(() => dispose())
  return group
}

/** One element per item. Items keep their element while their key stays in the list. */
export function each<T>(items: () => readonly T[], key: (item: T) => string | number, render: (item: Readable<T>) => Child): Group {
  const group = new Group()
  let rows = new Map<string | number, { item: Signal<T>; nodes: UINode[]; dispose: () => void }>()
  effect(() => {
    const next: typeof rows = new Map()
    for (const value of items()) {
      const k = key(value)
      if (next.has(k)) throw new Error(`each: two items have the key ${k}`)
      const old = rows.get(k)
      if (old) old.item.value = value
      next.set(k, old ?? (() => {
        const item = signal(value)
        const made = detached(() => toNodes(render(item)))
        return { item, nodes: made.value, dispose: made.dispose }
      })())
    }
    for (const [k, r] of rows) if (!next.has(k)) r.dispose()
    rows = next
    group.replace([...rows.values()].flatMap((r) => r.nodes))
  })
  onCleanup(() => { for (const r of rows.values()) r.dispose() })
  return group
}

const detached = scope
