import { PLAYED, TIME, type Splash } from '../splash'

/** Takes over the splash that is already in the page. Null if the page has none. */
export function pageSplash(): Splash | null {
  const element = document.getElementById('glyde-splash')
  const style = document.getElementById('glyde-splash-style')
  // Only a color, for a scene that takes over from here.
  if (!element) return style && { played: () => Promise.resolve(), leave: () => { style.remove() } }
  const off = new AbortController()
  const skipped = new Promise<void>((resolve) => {
    for (const type of ['keydown', 'pointerdown'] as const) window.addEventListener(type, () => resolve(), { signal: off.signal })
  })
  // It began when the page was first drawn, which may be long ago.
  const begun = element.firstElementChild?.getAnimations()[0]?.currentTime
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const left = calm ? TIME.rest * 1000 : PLAYED * 1000 - (typeof begun === 'number' ? begun : 0)
  const seen = new Promise<void>((resolve) => { setTimeout(resolve, Math.max(0, left)) })
  return {
    played: () => Promise.race([seen, skipped]),
    leave() {
      off.abort()
      element.style.pointerEvents = 'none'
      element.style.opacity = '0'
      setTimeout(() => { element.remove(); style?.remove() }, TIME.fade * 1000 + 50)
    },
  }
}
