import { mkdirSync, readdirSync, rmSync, watch } from 'node:fs'
import { join } from 'node:path'
import { buildEngine, buildGame, buildPanel } from './build'
import type { Project } from './config'
import { makeLink, type Peer } from './link'
import { messageOf } from './serve'

/** Opens the game in a window, and brings every edit into it. Gives its exit code. */
export async function playNative(project: Project, port: number, run = [process.execPath]): Promise<number> {
  const { root } = project, out = join(root, 'dist/dev')
  mkdirSync(out, { recursive: true })
  // From the last time.
  for (const name of readdirSync(out)) if (/^game(-\d+)?\.js$/.test(name)) rmSync(join(out, name))
  let code = 0, text = ''
  /** Null if nothing changed. */
  const make = async (): Promise<number | null> => {
    const files = await buildGame(project, 'native'), now = await files.get('game.js')!.text()
    if (now === text) return null
    text = now
    // Every version is a file of its own, or the old one would be run again.
    for (const [name, blob] of files) await Bun.write(join(out, name === 'game.js' ? `game-${code + 1}.js` : name), blob)
    return ++code
  }
  for (const [name, blob] of await buildEngine('native')) await Bun.write(join(out, name), blob)
  await make()

  const link = makeLink(), panel = buildPanel()
  const server = Bun.serve<Peer>({ port, hostname: '127.0.0.1', idleTimeout: 0, websocket: link.handlers, async fetch(request, server) {
    const { pathname } = new URL(request.url)
    return pathname === '/glyde-link' ? link.join(request, server) : pathname === '/glyde-tools' ? new Response(await panel) : new Response('Not found', { status: 404 })
  } })
  console.log(`${server.url}glyde-tools  looks inside of the game`)

  const child = Bun.spawn([...run, join(out, 'game-1.js')], {
    cwd: out, stdio: ['inherit', 'inherit', 'inherit'], env: { ...process.env, GLYDE_LINK: `ws://127.0.0.1:${server.port}/glyde-link?as=game` },
  })
  let timer: Timer | undefined, work = Promise.resolve()
  watch(root, { recursive: true }, (_, name) => {
    if (name && /(^|[\\/])(node_modules|dist|\.)/.test(name)) return
    if (name === 'glyde.config.ts') { console.log('The settings count from the next start of the game.'); return }
    clearTimeout(timer)
    timer = setTimeout(() => {
      work = work.then(async () => {
        try { const n = await make(); if (n) link.tell({ code: n }) } catch (error) { console.error(messageOf(error)) }
      })
    }, 50)
  })
  return child.exited
}
