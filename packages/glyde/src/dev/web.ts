// The whole engine as one file, for a game in development in a browser.

import * as engine from '../index'
import { launch, web } from '../web'
import { aseprite } from '../aseprite'
import { begin, hot, swap } from './hot'
import { connect } from './link'
import { dock, hide, say, show } from './overlay'

export * from '../index'
export { aseprite, begin, hot, launch, web }

/** What the server says after an edit. `code` counts up, or the browser would run the old one again. */
export type News = { code: number } | { problem: string } | { reload: true }

const reload = () => { sessionStorage.glydeReload = '1'; location.reload() }
// One after the other, however fast somebody types.
let last: Promise<void> = Promise.resolve()

if (typeof document !== 'undefined') {
  Object.assign(globalThis, { glydeNews: (news: News) => { last = last.then(() => take(news)) } })
  // For the console, and for tests.
  Object.assign(globalThis, { glyde: engine })
  connect(engine, `${location.origin.replace('http', 'ws')}/glyde-link?as=game`, navigator.userAgent.match(/Android|iPhone|iPad|Firefox|Edg|Chrome|Safari/)?.[0] ?? 'Browser')
  dock()
}

async function take(news: News): Promise<void> {
  if ('reload' in news) return reload()
  if ('problem' in news) return show(news.problem)
  const from = performance.now()
  try {
    const how = await swap(() => import(new URL(`./game.js?code=${news.code}`, document.baseURI).href))
    if (how === 'reload') return reload()
    hide()
    say(`${how === 'kept' ? 'Changed' : 'Changed, and the scene started again'} in ${Math.round(performance.now() - from)} ms`)
  } catch (error) {
    console.error(error)
    show(error instanceof Error ? error.stack ?? error.message : String(error))
  }
}
