import { PLAYED, TIME, type Splash } from '../splash'

/** Takes over the splash that is already in the page. Null if the page has none. */
export function pageSplash(): Splash | null {
  const element = document.getElementById('glyde-splash')
  const style = document.getElementById('glyde-splash-style')
  if (!element) { style?.remove(); return null }
  const off = new AbortController()
  const skipped = new Promise<void>((resolve) => {
    for (const type of ['keydown', 'pointerdown'] as const) window.addEventListener(type, () => resolve(), { signal: off.signal })
  })
  const fade = (seconds: number) => {
    off.abort()
    element.style.pointerEvents = 'none'
    element.style.transition = `opacity ${seconds}s`
    element.style.opacity = '0'
    setTimeout(() => { element.remove(); style?.remove() }, seconds * 1000 + 50)
  }
  // The scene itself has the same picture, so there is nothing to wait for.
  if ('web' in element.dataset) return { played: () => Promise.resolve(), skipped, leave: () => fade(0.15) }
  // It began when the page was first drawn, which may be long ago.
  const begun = element.firstElementChild?.getAnimations()[0]?.currentTime
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const left = calm ? TIME.rest * 1000 : PLAYED * 1000 - (typeof begun === 'number' ? begun : 0)
  const seen = new Promise<void>((resolve) => { setTimeout(resolve, Math.max(0, left)) })
  return {
    played: () => Promise.race([seen, skipped]),
    leave: () => fade(TIME.fade),
  }
}
