#!/usr/bin/env bun
import { basename, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { buildAndroid } from './android'
import { build, findProject } from './build'
import { playNative } from './native'
import { relay } from './relay'
import { serve } from './serve'

const HELP = `glyde web <folder> [--port 5173]     play it in a browser. Edits come into the running game
glyde native <folder>                the same in a window (on Windows)
glyde build web <folder> [--out dir]
glyde build native <folder> [--out game.exe]     from any system
glyde build android <folder> [--out game.apk] [--id com.example.game] [--key my.keystore]
glyde relay [--port 8080]            the server for games that are played together

The folder can be relative, and anywhere on the computer. Without one, it is the game you are in.`

const { values, positionals } = parseArgs({ allowPositionals: true, options: { port: { type: 'string' }, out: { type: 'string' }, dev: { type: 'boolean' }, id: { type: 'string' }, key: { type: 'string' } } })
const [command, ...rest] = positionals

/** Whichever is easier to read. */
const shortest = (path: string) => [relative('.', resolve(path)) || '.', resolve(path)].sort((a, b) => a.length - b.length)[0]

try {
  if (command === 'web') {
    const server = await serve(rest[0] ?? '.', Number(values.port ?? 5173))
    console.log(`${server.url}\n${server.url}glyde-tools  looks inside, or press F1 in the game`)
  } else if (command === 'native') {
    if (process.platform !== 'win32') throw new Error('Native games need Windows. `glyde build native` makes the .exe on any system.')
    process.exit(await playNative(rest[0], Number(values.port ?? 0)))
  } else if (command === 'build' && (rest[0] === 'web' || rest[0] === 'native')) {
    const root = findProject(rest[1])
    let out = values.out ?? join(root, 'dist', rest[0] === 'web' ? 'web' : `${basename(root)}.exe`)
    // The compiler adds this by itself, and then the file would not be where it is looked for.
    if (rest[0] === 'native' && !/\.exe$/i.test(out)) out += '.exe'
    const { report } = await build({ root, target: rest[0], out, dev: values.dev })
    console.log(`${shortest(out)}\n  ${report}`)
  } else if (command === 'build' && rest[0] === 'android') {
    const root = findProject(rest[1])
    const out = values.out ?? join(root, 'dist', `${basename(root)}.apk`)
    const { report } = await buildAndroid({ root, out, dev: values.dev, id: values.id, key: values.key })
    console.log(`${shortest(out)}\n  ${report}`)
  } else if (command === 'relay') {
    const { port } = relay({ port: Number(values.port ?? process.env.PORT ?? 8080) })
    console.log(`Rooms are at ws://localhost:${port}/name-of-the-room`)
  } else {
    console.log(HELP)
    process.exit(command ? 1 : 0)
  }
} catch (error) {
  console.error(error instanceof AggregateError ? error.errors.map(String).join('\n') : error instanceof Error ? error.message : error)
  process.exit(1)
}
