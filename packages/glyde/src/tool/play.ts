import { readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { setPlatform } from '../platform'
import { sceneOf } from '../scene'
import type { Window } from '../game'
import { channels, color } from '../core/color'
import { flush } from '../core/signal'
import { isMarked } from '../mark'
import { Box } from '../ui/node'
import { layout } from '../ui/layout'
import { HtmlWriter } from './html'
import { imageSize, type Played } from './page'

/** Runs in the process of the game. What it finds goes into the file that it was started with. */
export async function play(load: () => Promise<{ default: new () => Window }>): Promise<void> {
  setPlatform({
    host: () => { throw new Error('there is no window yet') },
    image: async (url) => ({ ...imageSize(readFileSync(join(import.meta.dir, basename(url)))), pixels: new Uint8ClampedArray(0) }),
    font: async () => {},
    film: async () => ({ width: 16, height: 9, seconds: 1, sound: null, show: () => false }),
    sound: async () => ({ channels: [new Float32Array(1)], rate: 44_100 }),
    // The page lays its text out by itself, so this only has to be about right.
    measurer: () => ({ width: (text, font) => text.length * (font.size * 0.55 + font.spacing), baseline: (font) => Math.round(font.line * 0.72) }),
    png: async () => new Uint8Array(0),
    save: async () => null,
    openLink() {},
    record: async () => null,
  clipboard: { write: async () => false, read: async () => null },
  memory: { read: () => null, write() {} },
  files: { read: async () => null, write: async () => {}, remove: async () => {}, list: async () => [] },
  threads: null,
  })
  const { default: Main } = await load()
  const Splash = new Main().splash?.()
  if (!Splash || typeof Splash === 'string' || Splash === true) throw new Error('`splash()` returned something else this time')
  const scene = sceneOf(Splash)
  const result: Played = { ground: '#000000', html: null, missing: [], fonts: [] }
  if (isMarked(scene.ui)) {
    // In the order of the game, so that it looks the same when that takes over.
    await Promise.all(scene.assets.map((a) => a.load()))
    scene.enter()
    const writer = new HtmlWriter((url) => `glyde:${basename(url)}`)
    const root = new Box({ direction: 'stack' }, scene.ui())
    flush()
    layout(root, 1280, 720)
    result.html = writer.write(root)
    result.fonts = [...writer.fonts].map(({ name, url }) => ({ name, file: basename(url) }))
    result.missing = [...writer.missing]
  }
  result.ground = `#${channels(color(scene.background)).slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('')}`
  writeFileSync(process.argv[2], JSON.stringify(result))
  // A game may have started timers.
  process.exit(0)
}
