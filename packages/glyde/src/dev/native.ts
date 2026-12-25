// The whole engine as one file, for a game in development in a window.

import { join } from 'node:path'
import { aseprite } from '../aseprite'
import * as engine from '../index'
import { launch } from '../native'
import { web } from '../native/web'
import { begin, hot, swap } from './hot'
import { connect } from './link'

export * from '../index'
export { aseprite, begin, hot, launch, web }

if (process.env.GLYDE_LINK && Bun.isMainThread) {
  let last = Promise.resolve()
  const edited = async (code: number) => {
    const from = performance.now()
    try {
      const how = await swap(() => import(join(import.meta.dir, `game-${code}.js`)))
      console.log(how === 'reload' ? 'This edit is about how the game starts. Close the window, and open it again.' : `${how === 'kept' ? 'Changed' : 'Changed, and the scene started again'} in ${Math.round(performance.now() - from)} ms`)
    } catch (error) { console.error(error) }
  }
  connect(engine, process.env.GLYDE_LINK, 'Windows', (code) => { last = last.then(() => edited(code)) })
}
