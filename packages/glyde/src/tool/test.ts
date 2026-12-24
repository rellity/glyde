// Lets `bun test` run scenes that import drawings of Aseprite. In bunfig.toml: [test] preload = ["glyde/test"]
import { plugin } from 'bun'
import { basename, join, resolve } from 'node:path'
import { readAseprite } from './aseprite'

plugin({
  name: 'glyde',
  setup(build) {
    build.onLoad({ filter: /\.(aseprite|ase)$/ }, async ({ path }) => {
      const { frameWidth, frameHeight, all, clips } = readAseprite(await Bun.file(path).bytes())
      const code = [basename(path), '', frameWidth, frameHeight, all, clips].map((v) => JSON.stringify(v)).join(', ')
      return { loader: 'js', contents: `import { aseprite } from ${JSON.stringify(join(resolve(import.meta.dir, '..'), 'aseprite.ts'))}\nexport default aseprite(${code})\n` }
    })
  },
})
