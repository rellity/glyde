// The accessible side of the UI: real DOM elements, invisible but exactly on
// top of what the GPU draws. Find in page, focus, screen readers, clicks,
// scrolling and typing are the browser's own, so none of it is reimplemented.

import { isElement, nearest, slideTo } from '../ui/focus'
import { Box, Button, Input, Layer, Link, Picture, Text, type UINode } from '../ui/node'
import { edges } from '../ui/style'
import { cssFont } from '../ui/text'

const CSS = `
.glyde, .glyde * { box-sizing: border-box; margin: 0; }
.glyde { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
/* Transparent color, not opacity: opacity would hide the find highlight too. */
.glyde * { position: absolute; padding: 0; border: 0; background: none; color: transparent; text-align: inherit;
  text-rendering: geometricPrecision; font-kerning: normal; text-size-adjust: none; -webkit-text-size-adjust: none; }
.glyde span, .glyde br { position: static; white-space: pre; }
/* The lines keep their height, whatever font a part of them has. */
.glyde span span { line-height: 0 !important; }
.glyde .on { pointer-events: auto; }
/* A long press on a phone would open a menu for what is meant to be a button. */
.glyde :not(.pick) { -webkit-touch-callout: none; }
/* And a finger that stays on a word would select it. Only there, because some browsers do not search in such texts. */
@media (pointer: coarse) { .glyde :not(.pick, .pick *, input) { -webkit-user-select: none; user-select: none; } }
.glyde button, .glyde a { cursor: pointer; border-radius: inherit; text-decoration: none; }
.glyde button:disabled { cursor: default; }
.glyde .scroll { overflow: hidden auto; overscroll-behavior: contain; }
/* Sideways it slides, up and down it scrolls what it is in. */
.glyde input[type=range] { appearance: none; -webkit-appearance: none; touch-action: pan-y; cursor: pointer; border-radius: inherit; }
.glyde input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 0; height: 0; }
.glyde input[type=range]::-moz-range-thumb { width: 0; height: 0; border: 0; background: none; }
.glyde input[type=range]::-moz-range-track { background: none; }
.glyde input::placeholder { color: inherit; opacity: .5; }
.glyde :focus-visible:not(.own-focus) { outline: 2px solid Highlight; outline-offset: 2px; }
.glyde .own-focus { outline: none; }
`

export class Mirror {
  readonly root = document.createElement('div')
  private focusNext: HTMLElement | null = null
  private sheet = document.createElement('style')

  constructor(private snap: () => number, private onScroll: () => void) {
    this.root.className = 'glyde'
    this.sheet.textContent = CSS
    document.head.append(this.sheet)
  }

  /** Update the DOM after a layout. */
  sync(root: UINode): void {
    const items = root.items()
    // What had the focus before something opened over it. A browser takes it away from there at once.
    const had = document.activeElement
    this.fill(this.root, items, 0, 0)
    const top = root.layers.at(-1)
    for (const el of this.root.children) (el as HTMLElement).inert = top !== undefined && el !== top.el
    while (this.over.length && !root.layers.includes(this.over.at(-1)!.layer)) {
      const { before } = this.over.pop()!
      if (before instanceof HTMLElement && this.root.contains(before) && !this.focusNext) this.focusNext = before
    }
    for (const layer of root.layers) {
      if (this.over.some((o) => o.layer === layer)) continue
      this.over.push({ layer, before: had })
      this.focusNext ??= layer.el!.querySelector<HTMLElement>(CAN)
    }
    // Only now is it in the document.
    this.focusNext?.focus({ preventScroll: true })
    this.focusNext = null
    for (const [el, y] of this.scrollNext.splice(0)) el.scrollTop = y
  }

  /** What lies over the rest, and where the focus was before. */
  private over: { layer: Layer; before: Element | null }[] = []
  /** Close what lies on top. Returns true if there is anything. */
  escape(): boolean {
    const top = this.over.at(-1)
    top?.layer.close?.()
    return top !== undefined
  }

  /** From a gamepad: an arrow, Enter or Escape. Returns true if there was something to move, press or close. */
  navigate(key: string): boolean {
    const at = document.activeElement
    const inside = at instanceof HTMLElement && at !== this.root && this.root.contains(at)
    if (key === 'Escape') return this.escape()
    if (inside && this.nodes.get(at)?.takes(key)) return true
    if (key === 'Enter') {
      if (!inside || (at.localName !== 'button' && at.localName !== 'a')) return false
      at.click()
      return true
    }
    if (inside) {
      for (let area: HTMLElement | null = at; area && area !== this.root; area = area.parentElement) if (this.areas.has(area) && this.moveFocus(area, key)) return true
      return at.localName === 'button' || this.nodes.has(at)
    }
    const first = [...this.root.querySelectorAll<HTMLElement>(CAN)].find((el) => { if (isText(el) || el.closest('[inert]')) return false; for (let p = el.parentElement; p; p = p.parentElement) if (this.areas.has(p)) return true; return false })
    first?.focus()
    return first !== undefined
  }
  /** New elements cannot scroll before they are in the document. */
  private scrollNext: [HTMLElement, number][] = []
  /** Where arrow keys move the focus. */
  private areas = new WeakSet<Element>()
  /** What is pressed or dragged. */
  private nodes = new WeakMap<Element, Button>()

  /** Focus the nearest control in the direction of an arrow key. */
  private moveFocus(area: HTMLElement, key: string): boolean {
    const from = document.activeElement
    if (!from || (isText(from) && (key === 'ArrowLeft' || key === 'ArrowRight'))) return false
    const middle = (el: Element) => { const b = el.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] as const }
    const around = (el: Element) => { let p: Element | null = el.parentElement; while (p && !this.areas.has(p)) p = p.parentElement; return p }
    // Those where Tab does not stop belong only to the arrows of what they are in.
    const places = [...area.querySelectorAll<HTMLElement>('button:not(:disabled), a, input:not(:disabled)')].filter((el) => el !== from && (el.tabIndex >= 0 || around(el) === area)).map((item) => {
      const [x, y] = middle(item)
      return { item, x, y }
    })
    const best = nearest(key, middle(from), places)
    best?.focus()
    return best !== null
  }

  dispose(): void {
    this.root.remove()
    this.sheet.remove()
  }

  /** Make `parent` contain the elements for `nodes`. `ox`, `oy` is where it starts in its document. */
  private fill(parent: HTMLElement, nodes: UINode[], ox: number, oy: number): void {
    const wanted: HTMLElement[] = []
    const visit = (n: UINode) => {
      const el = this.element(n)
      if (!el) { for (const c of n.items()) visit(c); return }
      wanted.push(el)
      this.place(n, el, ox, oy)
      if (!(n instanceof Box) || (n instanceof Button && n.range)) return
      if (n.style.scroll) {
        // Tab stops here only if there is something to scroll.
        el.tabIndex = n.content > n.size[1] + 0.5 ? 0 : -1
        const inner = el.firstElementChild as HTMLElement
        set(inner, 'height', n.content + 'px')
        this.fill(inner, n.items(), 0, 0)
        if (el.scrollTop !== n.scrollY) { if (el.isConnected) el.scrollTop = n.scrollY; else this.scrollNext.push([el, n.scrollY]) }
      } else this.fill(el, n.items(), n.pos[0], n.pos[1])
    }
    for (const n of nodes) visit(n)
    // Remove first: moving an element would take focus away from it.
    const keep = new Set<Element>(wanted)
    for (const c of [...parent.children]) if (!keep.has(c)) c.remove()
    let next = parent.firstElementChild
    for (const el of wanted) {
      if (el === next) next = next.nextElementSibling
      else parent.insertBefore(el, next)
    }
  }

  /** The element for a node, or null if only its children need one. */
  private element(n: UINode): HTMLElement | null {
    // Anything with a fill covers the world, so it also has to catch the pointer.
    if (!isElement(n)) return (n.el = null)
    const tag = n instanceof Text ? (insideButton(n) ? 'b' : n.tag) : n instanceof Link ? 'a' : n instanceof Button ? (n.range ? 'input' : 'button') : n instanceof Input ? 'input' : 'div'
    const wasScroll = n.el?.classList.contains('scroll') ?? false
    if (n.el && n.el.localName === tag && wasScroll === Boolean(n.style.scroll)) return n.el
    const el = (n.el = document.createElement(tag))
    if (n instanceof Link) this.link(n, el as HTMLAnchorElement)
    else if (n instanceof Button && n.range) this.slider(n, el as HTMLInputElement)
    else if (n instanceof Button) this.button(n, el as HTMLButtonElement)
    else if (n instanceof Input) this.input(n, el as HTMLInputElement)
    else if (n instanceof Picture) n.ariaRole ||= 'img'
    else if (n.style.scroll) {
      el.className = 'scroll'
      el.append(document.createElement('div'))
      el.addEventListener('scroll', () => { n.scrollY = el.scrollTop; this.onScroll() }, { passive: true })
    }
    if (n instanceof Box && n.hasArrows) { this.areas.add(el); el.onkeydown = (e) => { if (!e.defaultPrevented && this.moveFocus(el, e.key)) e.preventDefault() } }
    if (n instanceof Layer) {
      // Both, because a drag that began inside can end here.
      let down = false
      el.onpointerdown = (e) => { down = e.target === el }
      el.onclick = (e) => { if (down && e.target === el) n.close?.() }
    }
    if (n instanceof Button && n.takesFocus) this.focusNext = el
    return el
  }

  private button(n: Button, el: HTMLButtonElement): void {
    el.type = 'button'
    // `click` covers mouse, touch, keyboard and screen readers, once each.
    el.onclick = () => n.onPress()
    this.states(n, el)
  }

  private slider(n: Button, el: HTMLInputElement): void {
    el.type = 'range'
    this.states(n, el)
    // Where the browser thinks the knob is depends on how wide its own is, so it does not get to see the pointer.
    const press = el.onpointerdown!
    el.onpointerdown = (e) => {
      press.call(el, e)
      if (e.button) return
      if (e.pointerType === 'mouse') { e.preventDefault(); el.focus(); n.range!.slide(slideTo(n, this.across(e))) }
      el.setPointerCapture(e.pointerId)
    }
    el.onpointermove = (e) => { if (el.hasPointerCapture(e.pointerId)) n.range!.slide(slideTo(n, this.across(e))) }
    el.onpointerup = (e) => { n.setState('press', false); if (el.hasPointerCapture(e.pointerId)) n.range!.slide(slideTo(n, this.across(e))) }
    // Screen readers move it by themselves.
    el.oninput = () => { const { min, max, slide } = n.range!; slide((+el.value - min) / (max - min)) }
    el.onkeydown = (e) => { if (n.takes(e.key)) e.preventDefault() }
  }
  private across(e: PointerEvent): number { return e.clientX - this.root.getBoundingClientRect().left }

  /** The browser follows it, so that opening it in a new tab, copying it and going back work too. */
  private link(n: Link, el: HTMLAnchorElement): void {
    el.href = n.href
    el.draggable = false
    this.states(n, el)
  }

  private states(n: Button, el: HTMLElement): void {
    this.nodes.set(el, n)
    el.onpointerenter = (e) => { if (e.pointerType === 'mouse') n.setState('hover', true) }
    el.onpointerleave = () => { n.setState('hover', false); n.setState('press', false) }
    el.onpointerdown = () => n.setState('press', true)
    el.onpointerup = el.onpointercancel = () => n.setState('press', false)
    this.focus(n, el)
  }

  private input(n: Input, el: HTMLInputElement): void {
    el.oninput = () => { n.value.value = el.value }
    this.focus(n, el)
  }

  private focus(n: UINode, el: HTMLElement): void {
    el.onfocus = () => n.setState('focus', true)
    el.onblur = () => n.setState('focus', false)
  }

  private pad(n: UINode, el: HTMLElement): void {
    set(el, 'padding', edges(n.style.padding).map((p) => p + 'px').join(' '))
  }

  private place(n: UINode, el: HTMLElement, ox: number, oy: number): void {
    const dpr = this.snap()
    // The same whole device pixels that the canvas uses.
    const at = (v: number, o: number) => (Math.round(v * dpr) - Math.round(o * dpr)) / dpr + 'px'
    set(el, 'left', at(n.pos[0], ox))
    set(el, 'top', at(n.pos[1], oy))
    set(el, 'width', n.size[0] + 'px')
    set(el, 'height', n.size[1] + 'px')
    attr(el, 'aria-label', n.ariaLabel)
    attr(el, 'role', n.ariaRole)
    for (const [name, value] of n.ariaMore) attr(el, `aria-${name}`, value)
    if (n instanceof Text) {
      const f = n.font
      set(el, 'font', `${cssFont(f).replace('px ', `px/${f.line}px `)}`)
      set(el, 'letterSpacing', f.spacing + 'px')
      set(el, 'textAlign', n.style.textAlign ?? 'left')
      this.pad(n, el)
      el.classList.toggle('on', n.isSelectable)
      el.classList.toggle('pick', n.isSelectable)
      const key = n.lines.map((l) => l.text + (l.parts ? JSON.stringify(l.parts.map((p) => [p.text.length, p.font])) : '') + (l.hard ? '\n' : ' ')).join('')
      if (el.dataset.key === key) return
      el.dataset.key = key
      // Each line is a span that cannot wrap. A plain space between them makes the
      // browser break where we did, while a search can still match across lines.
      el.replaceChildren(...n.lines.flatMap((l, i) => {
        const span = document.createElement('span')
        if (l.parts) span.append(...l.parts.map((p) => {
          const part = document.createElement('span')
          part.textContent = p.text
          part.style.font = cssFont(p.font)
          part.style.letterSpacing = p.font.spacing + 'px'
          return part
        }))
        else span.textContent = l.text
        const last = i === n.lines.length - 1
        return last ? [span] : [span, l.hard ? document.createElement('br') : ' ']
      }))
      return
    }
    el.classList.add('on')
    el.classList.toggle('own-focus', n.base.focus !== undefined)
    if (n instanceof Link) attr(el, 'aria-current', n.isCurrent ? 'page' : '')
    else if (n instanceof Button) {
      (el as HTMLButtonElement).disabled = n.isDisabled
      if (el.tabIndex !== (n.isStop ? 0 : -1)) el.tabIndex = n.isStop ? 0 : -1
      if (n.range) {
        const slider = el as HTMLInputElement, { min, max } = n.range, at = String(min + n.range.at() * (max - min))
        for (const [name, value] of [['min', min], ['max', max], ['step', 'any']]) attr(el, name as string, String(value))
        if (slider.value !== at) slider.value = at
      }
    }
    if (n instanceof Input) {
      const input = el as HTMLInputElement
      set(el, 'font', `${cssFont(n.font).replace('px ', `px/${n.font.line}px `)}`)
      this.pad(n, el)
      if (input.value !== n.value.peek()) input.value = n.value.peek()
      if (input.placeholder !== n.hint) input.placeholder = n.hint
    }
  }
}

/** What can have the focus, in the order of the page. */
const CAN = 'button:not(:disabled, [tabindex="-1"]), a, input:not(:disabled)'
const isText = (el: Element) => el instanceof HTMLInputElement && el.type !== 'range'

const written = new WeakMap<HTMLElement, Record<string, string>>()
/** Set a style only if we have not already, because reading it back is slow and may be normalized. */
function set(el: HTMLElement, name: 'left' | 'top' | 'width' | 'height' | 'font' | 'letterSpacing' | 'textAlign' | 'padding', value: string): void {
  let have = written.get(el)
  if (!have) written.set(el, (have = {}))
  if (have[name] === value) return
  have[name] = value
  el.style[name] = value
}
function attr(el: HTMLElement, name: string, value: string): void {
  if (value) { if (el.getAttribute(name) !== value) el.setAttribute(name, value) }
  else if (el.hasAttribute(name)) el.removeAttribute(name)
}
function insideButton(n: UINode): boolean {
  for (let p = n.parent; p; p = p.parent) if (p instanceof Button) return true
  return false
}
