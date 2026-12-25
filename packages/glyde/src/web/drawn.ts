import { Input, type UINode } from '../ui/node'
import { Controls } from '../ui/controls'

/** The interface without HTML: a page with `mirror = false`. */
export class Drawn {
  readonly controls: Controls
  /**
   * Only an element of the page can call the keyboard of a phone, and only that knows how to write Japanese. So
   * there is this one, which nobody sees, and it edits the text of whichever input has the focus.
   */
  readonly keyboard = document.createElement('input')
  private writes: Input | null = null

  constructor(repaint: () => void) {
    this.controls = new Controls(repaint)
    const { keyboard } = this
    keyboard.tabIndex = -1
    keyboard.setAttribute('aria-hidden', 'true')
    keyboard.autocomplete = 'off'
    keyboard.setAttribute('autocapitalize', 'off')
    // Below 16 pixels, iPhones zoom in on it.
    keyboard.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:1px;padding:0;border:0;opacity:0;font-size:16px;pointer-events:none'
    keyboard.oninput = () => { if (this.writes) { this.writes.value.value = keyboard.value; this.caret() } }
    keyboard.onblur = () => { if (this.writes && document.hasFocus()) { this.writes = null; this.controls.setFocus(null) } }
  }

  sync(root: UINode): void { this.controls.sync(root); this.follow() }

  /** From a gamepad. */
  navigate(key: string): boolean { const took = this.controls.navigate(key); this.follow(); return took }

  /** True if the interface took it. */
  pointer(e: PointerEvent, kind: 'down' | 'move' | 'up', x: number, y: number): boolean {
    const { controls } = this
    if (e.type === 'pointercancel') { controls.cancel(e.pointerId); return false }
    const took = controls.pointer(kind, x, y, Math.max(0, e.button), e.pointerId, e.pointerType === 'mouse')
    // Again when it is let go, because some browsers show the keyboard only then.
    if (kind !== 'move') this.follow(kind === 'up')
    return took
  }

  listen(element: HTMLElement, signal: AbortSignal): void {
    const { controls, keyboard } = this
    // Otherwise a click would take the focus away from the keyboard again.
    element.addEventListener('mousedown', (e) => e.preventDefault(), { signal })
    element.addEventListener('contextmenu', (e) => e.preventDefault(), { signal })
    element.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') controls.leave() }, { signal })
    window.addEventListener('blur', () => controls.leave(), { signal })
    window.addEventListener('keydown', (e) => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return
      const writing = e.target === keyboard
      if (e.target instanceof HTMLInputElement && !writing) return
      // The browser edits the text. The rest is for leaving it.
      if (writing && !['Tab', 'Escape', 'ArrowUp', 'ArrowDown'].includes(e.code)) return
      if (e.code === 'Tab' && !controls.hasStops) return
      controls.key(e.code, e.shiftKey)
      if (writing || e.code === 'Tab') e.preventDefault()
      this.follow()
    }, { signal })
    document.addEventListener('selectionchange', () => this.caret(), { signal })
    keyboard.addEventListener('selectionchange', () => this.caret(), { signal })
  }

  private caret(): void { if (this.writes) this.controls.caretTo(this.keyboard.selectionEnd ?? this.keyboard.value.length) }

  /** Bring the hidden input to where the focus is. */
  private follow(again = false): void {
    const { node } = this.controls.focus, { keyboard } = this
    if (!(node instanceof Input)) {
      if (this.writes) { this.writes = null; keyboard.blur() }
      return
    }
    const text = node.value.peek()
    if (keyboard.value !== text) { keyboard.value = text; keyboard.setSelectionRange(this.controls.focus.caret, this.controls.focus.caret) }
    if (this.writes === node && !again) return
    this.writes = node
    keyboard.focus({ preventScroll: true })
    if (!again) keyboard.setSelectionRange(this.controls.focus.caret, this.controls.focus.caret)
  }
}
