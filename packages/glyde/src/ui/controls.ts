// What the HTML of the mirror does in browsers: clicking, focus, scrolling and typing. For
// Windows, and for pages with `mirror = false`. It knows only UI nodes, so it can be tested anywhere.

import { isSolid, nearest, slideTo, type Focus } from './focus'
import { Box, Button, Input, Layer, type UINode } from './node'

interface Found { node: UINode; x: number; y: number }

export class Controls {
  readonly focus: Focus = { node: null, visible: false, caret: 0 }
  private root: UINode | null = null
  private hovered: UINode | null = null
  private pressed = new Map<number, Button>()
  /** A press that started in the world stays there until it is let go. */
  private inWorld = new Set<number>()
  /** Fingers on something that scrolls. */
  private pulls = new Map<number, { area: UINode; x: number; y: number; from: number; moving: boolean }>()
  /** What lies over the rest, and where the focus was before. */
  private over: { layer: Layer; before: UINode | null }[] = []
  private greeted = new WeakSet<UINode>()

  constructor(private repaint: () => void) {}

  /** Look at the UI again after a layout. */
  sync(root: UINode): void {
    this.root = root
    const all = [...this.walk()].map((f) => f.node)
    const alive = new Set(all)
    if (this.focus.node && (!alive.has(this.focus.node) || !usable(this.focus.node))) this.setFocus(null)
    if (this.hovered && !alive.has(this.hovered)) this.hovered = null
    for (const [id, b] of this.pressed) if (!alive.has(b)) this.pressed.delete(id)
    this.follow(root.layers, alive)
    for (const n of all) {
      if (!(n instanceof Button) || !n.takesFocus || this.greeted.has(n)) continue
      this.greeted.add(n)
      this.setFocus(n, true)
    }
  }

  /** Something opened over the rest, or closed. */
  private follow(layers: readonly Layer[], alive: ReadonlySet<UINode>): void {
    const { visible } = this.focus
    while (this.over.length && !layers.includes(this.over.at(-1)!.layer)) {
      const { before } = this.over.pop()!
      if (before && alive.has(before) && usable(before)) this.setFocus(before, visible)
    }
    for (const layer of layers) {
      if (this.over.some((o) => o.layer === layer)) continue
      this.over.push({ layer, before: this.focus.node })
      // Whatever was being held is out of reach now.
      this.leave()
      this.setFocus(this.stops(layer).find((f) => (f.node as Button).isStop !== false)?.node ?? null, visible)
    }
  }
  /** Close what lies on top. Returns true if there is anything. */
  escape(): boolean {
    const top = this.root?.layers.at(-1)
    top?.close?.()
    return top !== undefined
  }

  /** Every element with its place on screen, in drawing order. Leaves out what is scrolled away. */
  private *walk(n: UINode | null | undefined = this.root, ox = 0, oy = 0): Generator<Found> {
    if (!n) return
    const x = ox + n.pos[0], y = oy + n.pos[1]
    yield { node: n, x, y }
    const [cx, cy] = n.style.scroll ? [x, y - n.scrollY] : [ox, oy]
    for (const c of n.items()) yield* this.walk(c, cx, cy)
  }

  private at(x: number, y: number): UINode | null {
    let hit: UINode | null = null
    const visit = (n: UINode, ox: number, oy: number): void => {
      const left = ox + n.pos[0], top = oy + n.pos[1]
      const inside = x >= left && y >= top && x < left + n.size[0] && y < top + n.size[1]
      if (n.style.opacity === 0 || (n.style.scroll && !inside)) return
      if (inside && isSolid(n)) hit = n
      const [cx, cy] = n.style.scroll ? [left, top - n.scrollY] : [ox, oy]
      for (const c of n.items()) visit(c, cx, cy)
    }
    if (this.root) visit(this.root, 0, 0)
    return hit
  }

  /**
   * Returns true if the UI took it, and the world should not see it. Every finger has a number of its own, and
   * can hold another button. Only a mouse `hovers`.
   */
  pointer(kind: 'down' | 'move' | 'up', x: number, y: number, button = 0, id = 1, hovers = true): boolean {
    if (this.inWorld.has(id)) {
      if (kind === 'up') this.inWorld.delete(id)
      return false
    }
    const pull = this.pulls.get(id)
    if (pull && kind !== 'down') {
      if (kind === 'up') this.pulls.delete(id)
      if (!pull.moving && this.pressed.get(id)?.range && Math.abs(x - pull.x) > SLOP) this.pulls.delete(id)
      else if (pull.moving || Math.abs(y - pull.y) > SLOP) {
        // It scrolls, so it was never meant for the button.
        if (!pull.moving) this.letGo(id)
        pull.moving = true
        this.scroll(pull.area, pull.from + pull.y - y)
        return true
      }
    }
    const slides = this.pressed.get(id)
    // A finger may still turn out to scroll.
    if (slides?.range && kind !== 'down' && (kind === 'up' || !this.pulls.has(id))) this.slide(slides, x)
    if (slides?.range && kind === 'move') return true
    const hit = this.at(x, y)
    const target = around(hit, (n) => n instanceof Button || n instanceof Input)
    if (hovers && target !== this.hovered) {
      this.hovered?.setState('hover', false)
      this.hovered = target
      if (target && usable(target)) target.setState('hover', true)
    }
    if (kind === 'down') {
      if (!hit) this.inWorld.add(id)
      if (button !== 0) return hit !== null
      this.setFocus(target && usable(target) ? target : null)
      if (target instanceof Button && usable(target)) {
        this.pressed.set(id, target)
        target.setState('press', true)
        if (hovers) this.slide(target, x)
      }
      if (hit instanceof Layer) hit.close?.()
      const area = hovers ? null : around(hit, (n) => n.style.scroll === true)
      if (area) this.pulls.set(id, { area, x, y, from: area.scrollY, moving: false })
    } else if (kind === 'up' && button === 0) {
      const b = this.pressed.get(id)
      if (b) {
        this.letGo(id)
        // Letting go somewhere else takes it back.
        if (b === target && usable(b)) b.onPress()
      }
    }
    return hit !== null
  }
  private slide(b: Button, x: number): void {
    b.range?.slide(slideTo(b, x))
  }
  private letGo(id: number): void {
    const b = this.pressed.get(id)
    this.pressed.delete(id)
    if (b && ![...this.pressed.values()].includes(b)) b.setState('press', false)
  }
  /** The system took this finger away, for example for a gesture of its own. */
  cancel(id: number): void { this.letGo(id); this.inWorld.delete(id); this.pulls.delete(id) }

  /** Returns true if there is something of the UI. */
  wheel(x: number, y: number, pixels: number): boolean {
    const hit = this.at(x, y), area = around(hit, (n) => n.style.scroll === true)
    if (area) this.scroll(area, area.scrollY + pixels)
    return hit !== null
  }

  private scroll(area: UINode, to: number): void {
    const next = Math.max(0, Math.min(to, area.content - area.size[1]))
    if (next === area.scrollY) return
    area.scrollY = next
    this.repaint()
  }

  /** Do keys write into an input now? */
  get typing(): boolean { return this.focus.node instanceof Input }

  /** Returns true if the key was for typing, and the game should not see it. */
  key(code: string, shift = false): boolean {
    const { node } = this.focus
    if (code === 'Tab') { this.step(shift ? -1 : 1); return false }
    if (code === 'Escape' && this.escape()) return false
    if (node instanceof Input) {
      const { value } = node.value
      const { caret } = this.focus
      const put = (text: string, at: number) => { node.value.value = text; this.setCaret(at) }
      if (code === 'Backspace' && caret) put(value.slice(0, before(value, caret)) + value.slice(caret), before(value, caret))
      else if (code === 'Delete') put(value.slice(0, caret) + value.slice(after(value, caret)), caret)
      else if (code === 'ArrowLeft') this.setCaret(before(value, caret))
      else if (code === 'ArrowRight') this.setCaret(after(value, caret))
      else if (code === 'Home') this.setCaret(0)
      else if (code === 'End') this.setCaret(value.length)
      else if (code === 'Escape') this.setFocus(null)
      else if (code === 'ArrowUp' || code === 'ArrowDown') this.arrow(code)
      return true
    }
    if (node?.takes(code)) return false
    if (node instanceof Button && (code === 'Enter' || code === 'NumpadEnter' || code === 'Space')) node.onPress()
    else if (code.startsWith('Arrow')) this.arrow(code)
    else if (code === 'PageDown' || code === 'PageUp') {
      const area = [...this.walk()].find((f) => f.node.style.scroll)?.node
      if (area) this.scroll(area, area.scrollY + area.size[1] * (code === 'PageDown' ? 0.9 : -0.9))
    }
    return false
  }

  /** From a gamepad: an arrow or Enter. Returns true if there was something to move or press. */
  navigate(key: string): boolean {
    const { node } = this.focus
    if (key === 'Enter') {
      if (!(node instanceof Button)) return false
      node.onPress()
      return true
    }
    if (key === 'Escape') return this.escape()
    if (node?.takes(key)) return true
    if (node) return this.arrow(key) || node instanceof Button
    const first = this.stops().find((f) => (f.node as Button).isStop !== false && around(f.node, (n) => n instanceof Box && n.hasArrows))
    if (first) this.setFocus(first.node, true)
    return first !== undefined
  }

  /** Typed characters, or pasted ones. Returns false if no input has the focus. */
  type(text: string): boolean {
    const { node, caret } = this.focus
    if (!(node instanceof Input)) return false
    // One line, without what only controls something.
    text = text.replace(/[\x00-\x1f\x7f]+/g, '')
    if (!text) return true
    const { value } = node.value
    node.value.value = value.slice(0, caret) + text + value.slice(caret)
    this.setCaret(caret + text.length)
    return true
  }

  private setCaret(at: number): void {
    this.focus.caret = at
    this.repaint()
  }

  /** Something else edits the text of the input, such as the keyboard of a phone. */
  caretTo(at: number): void { if (this.typing && at !== this.focus.caret) this.setCaret(at) }
  /** Is there anything that Tab could go to? */
  get hasStops(): boolean { return this.stops().length > 0 }

  setFocus(n: UINode | null, visible = false): void {
    const old = this.focus.node
    this.focus.visible = visible
    if (old !== n) {
      this.focus.node = n
      old?.setState('focus', false)
      if (n instanceof Input) this.focus.caret = n.value.peek().length
      n?.setState('focus', true)
      if (n) this.reveal(n)
    }
    this.repaint()
  }

  /** What can have the focus. While something lies over the rest, only what is in it. */
  private stops(inside: UINode | null = null): Found[] {
    return [...this.walk(this.root?.layers.at(-1))].filter(({ node }) =>
      (node instanceof Button || node instanceof Input) && usable(node) && (!inside || around(node, (n) => n === inside)))
  }

  private step(by: number): void {
    const all = this.stops().filter(({ node }) => node === this.focus.node || (node as Button).isStop !== false)
    if (!all.length) return
    const at = all.findIndex((f) => f.node === this.focus.node)
    this.setFocus(all[at < 0 ? (by > 0 ? 0 : all.length - 1) : (at + by + all.length) % all.length].node, true)
  }

  private arrow(code: string): boolean {
    const { node } = this.focus
    const holds = (n: UINode) => n instanceof Box && n.hasArrows
    // If there is nothing more in that direction, what is around it may have something.
    for (let area = around(node, holds); area; area = area instanceof Layer ? null : around(area.parent, holds)) {
      const places = this.stops(area).filter((f) => f.node === node || (f.node as Button).isStop !== false || around(f.node, holds) === area)
        .map(({ node, x, y }) => ({ item: node, x: x + node.size[0] / 2, y: y + node.size[1] / 2 }))
      const from = places.find((p) => p.item === node)
      const next = from && nearest(code, [from.x, from.y], places.filter((p) => p !== from))
      if (next) { this.setFocus(next, true); return true }
    }
    return false
  }

  /** Scroll until it can be seen. */
  private reveal(n: UINode): void {
    const area = around(n.parent, (p) => p.style.scroll === true)
    if (!area) return
    if (n.pos[1] < area.scrollY) this.scroll(area, n.pos[1])
    else if (n.pos[1] + n.size[1] > area.scrollY + area.size[1]) this.scroll(area, n.pos[1] + n.size[1] - area.size[1])
  }

  get overButton(): boolean { return this.hovered instanceof Button && usable(this.hovered) }
  /** The pointer left the window, or another window took over. */
  leave(): void {
    this.hovered?.setState('hover', false)
    this.hovered = null
    for (const id of [...this.pressed.keys()]) this.letGo(id)
    this.inWorld.clear()
    this.pulls.clear()
  }
}

/** How far a finger can move and still press, in CSS pixels. */
const SLOP = 8

const usable = (n: UINode): boolean => !(n instanceof Button && n.isDisabled)
function around(n: UINode | null, test: (n: UINode) => boolean): UINode | null {
  for (; n; n = n instanceof Layer ? null : n.parent) if (test(n)) return n
  return null
}
// Whole characters, also those that take two places.
const before = (s: string, at: number): number => at - (at > 1 && /[\udc00-\udfff]/.test(s[at - 1]) ? 2 : at > 0 ? 1 : 0)
const after = (s: string, at: number): number => at + (at < s.length ? (/[\ud800-\udbff]/.test(s[at]) ? 2 : 1) : 0)
