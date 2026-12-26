#!/usr/bin/env bun
import { basename, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { buildAndroid } from './android'
import { buildProject } from './build'
import { findProject, openProject } from './config'
import { playNative } from './native'
import { relay } from './relay'
import { serve } from './serve'

const HELP = `glyde web <folder>                play it in a browser. Edits come into the running game
glyde native <folder>             the same in a window (on Windows)
glyde build web <folder>
glyde build native <folder>       from any system
glyde build android <folder>
glyde relay                       the server for games that are played together

The folder can be relative, and anywhere on the computer. Without one, it is the game you are in.
Settings are in its glyde.config.ts. For once, --out <path> and --port <number> can be given here as well.`

const { values, positionals } = parseArgs({ allowPositionals: true, options: { port: { type: 'string' }, out: { type: 'string' }, dev: { type: 'boolean' } } })
const [command, ...rest] = positionals
const port = values.port === undefined ? undefined : Number(values.port)

/** Whichever is easier to read. */
const shortest = (path: string) => [relative('.', resolve(path)) || '.', resolve(path)].sort((a, b) => a.length - b.length)[0]

try {
  if (command === 'web') {
    const project = await openProject(rest[0], { command, target: 'web', dev: true })
    const server = await serve(project, port ?? project.config.server?.port ?? 5173)
    console.log(`${server.url}\n${server.url}glyde-tools  looks inside, or press F1 in the game`)
  } else if (command === 'native') {
    if (process.platform !== 'win32' && !process.env.GLYDE_SYSTEM) throw new Error('Native games need Windows. `glyde build native` makes the .exe on any system.')
    process.exit(await playNative(await openProject(rest[0], { command, target: 'native', dev: true }), port ?? 0))
  } else if (command === 'build' && (rest[0] === 'web' || rest[0] === 'native' || rest[0] === 'android')) {
    const target = rest[0], dev = values.dev ?? false, project = await openProject(rest[1], { command, target, dev })
    const { config, root } = project, name = basename(root)
    let out = values.out ?? config[target]?.out ?? join(config.out, { web: 'web', native: `${name}.exe`, android: `${name}.apk` }[target])
    // The compiler adds this by itself, and then the file would not be where it is looked for.
    if (target === 'native' && !/\.exe$/i.test(out)) out += '.exe'
    const { report } = target === 'android' ? await buildAndroid(project, resolve(out), dev) : await buildProject(project, target, dev, out)
    console.log(`${shortest(out)}\n  ${report}`)
  } else if (command === 'relay') {
    // A server has no game next to it.
    let set: number | undefined
    try { findProject(rest[0]); set = (await openProject(rest[0], { command, target: 'web', dev: false })).config.relay?.port } catch (error) { if (rest[0]) throw error }
    const { port: open } = relay({ port: port ?? set ?? Number(process.env.PORT ?? 8080) })
    console.log(`Rooms are at ws://localhost:${open}/name-of-the-room`)
  } else {
    console.log(HELP)
    process.exit(command ? 1 : 0)
  }
} catch (error) {
  console.error(error instanceof AggregateError ? error.errors.map(String).join('\n') : error instanceof Error ? error.message : error)
  process.exit(1)
}
