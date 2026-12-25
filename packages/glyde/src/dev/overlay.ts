// What the page says about an edit, over the game.

let box: HTMLElement | null = null
let note: HTMLElement | null = null
let timer = 0

/** A mistake. The game goes on behind it with the code from before. */
export function show(problem: string): void {
  hide()
  box = document.createElement('div')
  box.id = 'glyde-problem'
  box.style.cssText = 'position:fixed;inset:auto 0 0 0;max-height:60%;overflow:auto;z-index:2147483000;box-sizing:border-box;padding:16px 20px;background:#2a0f1c;color:#ffd9e2;border-top:3px solid #ff5a7a;font:13px/1.5 ui-monospace,Consolas,monospace;white-space:pre-wrap;user-select:text'
  box.textContent = `${problem}\n\nFix it, and the game goes on.`
  // Keys and clicks here are not for the game.
  for (const type of ['pointerdown', 'wheel']) box.addEventListener(type, (e) => e.stopPropagation())
  document.body.append(box)
}
export function hide(): void { box?.remove(); box = null }

/** A short message that leaves by itself. */
export function say(text: string): void {
  if (!note) {
    note = document.createElement('div')
    note.id = 'glyde-note'
    note.setAttribute('aria-hidden', 'true')
    note.style.cssText = 'position:fixed;right:10px;bottom:10px;z-index:2147483000;padding:6px 10px;border-radius:6px;background:#0b1020e0;color:#fff;font:12px/1.4 system-ui,sans-serif;pointer-events:none;transition:opacity .3s'
    document.body.append(note)
  }
  note.textContent = text
  note.style.opacity = '1'
  clearTimeout(timer)
  timer = window.setTimeout(() => { note!.style.opacity = '0' }, 1600)
}

/** F1 puts the tools next to the game. */
export function dock(): void {
  let frame: HTMLIFrameElement | null = null
  const toggle = () => {
    const { style } = document.body
    if (frame) { frame.remove(); frame = null; style.cssText = ''; sessionStorage.removeItem('glydeTools'); return }
    sessionStorage.setItem('glydeTools', '1')
    const wide = innerWidth >= 720
    frame = document.createElement('iframe')
    frame.src = '/glyde-tools?docked'
    frame.title = 'Tools'
    frame.style.cssText = `position:fixed;z-index:2147482000;border:0;${wide ? 'inset:0 0 0 auto;width:380px;height:100%' : 'inset:auto 0 0 0;width:100%;height:50%'}`
    // What is fixed in the page is then placed inside of the body, and the game fills what is left.
    style.cssText = `position:absolute;margin:0;inset:0;transform:translate(0);overflow:hidden;${wide ? 'right:380px' : 'bottom:50%'}`
    document.documentElement.append(frame)
  }
  window.addEventListener('keydown', (e) => { if (e.key === 'F1') { e.preventDefault(); toggle() } })
  window.addEventListener('message', (e) => { if (e.origin === location.origin && e.data === 'glyde-tools') toggle() })
  if (sessionStorage.getItem('glydeTools')) toggle()
}
