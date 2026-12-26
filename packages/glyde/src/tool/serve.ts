import { watch } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import type { News } from '../dev/web'
import { makeLink, type Peer } from './link'
import { buildEngine, buildGame, buildPage, buildPanel, escape, LISTEN } from './build'
import { openProject, type Project } from './config'

const ENGINE = resolve(import.meta.dir, '..')
/** With the line that is meant, if it is known. */
const say = (e: any) => (e?.position ? `${relative('.', e.position.file)}:${e.position.line}: ${e.message}\n\n  ${e.position.lineText}\n  ${' '.repeat(Math.max(0, e.position.column - 1))}^` : e instanceof Error ? e.message : String(e))
export const messageOf = (error: unknown) => (error instanceof AggregateError ? error.errors.map(say).join('\n\n') : say(error))

/** Serves the web version, and brings every edit into the running game. */
export async function serve(project: Project, port: number): Promise<Bun.Server<Peer>> {
  const { root } = project
  let engine: Blob | null = null
  let panel: Promise<Blob> | null = null
  let files = new Map<string, Blob>()
  let page: Promise<Blob> | null = null
  let problem = ''
  let notes = ''
  let code = 0
  let text = ''
  /** They were edited. */
  let settings = false
  const pages = new Set<ReadableStreamDefaultController<string>>()
  const tell = (news: News) => { for (const p of pages) try { p.enqueue(`data: ${JSON.stringify(news)}\n\n`) } catch { pages.delete(p) } }

  /** False if it is the same as before. */
  const make = async (): Promise<boolean> => {
    const before = problem
    try {
      if (settings) { project = await openProject(root, { command: 'web', target: 'web', dev: true }); settings = false }
      engine ??= (await buildEngine('web')).get('glyde.js')!
      const made = await buildGame(project, 'web'), now = await made.get('game.js')!.text()
      // Pictures of the versions before may still be on their way.
      files = new Map([...files, ...made])
      problem = ''
      page = null
      if (now === text && !before) return false
      text = now
      code++
    } catch (error) {
      problem = messageOf(error)
      console.error(problem)
    }
    return true
  }
  /** Made when somebody asks for it. It may have to run a scene of the game, and an edit should not wait for that. */
  const index = () => (page ??= buildPage(project, true).then(({ html, notes: found }) => {
    if (found !== notes) console.log((notes = found))
    return html
  }))
  await make()
  await index().catch((error) => { console.error((problem = messageOf(error))) })

  let timer: Timer | undefined
  let whole = false
  let work = Promise.resolve()
  const changed = (all: boolean) => (_: unknown, name: string | null) => {
    if (name && /(^|[\\/])(node_modules|dist|\.)/.test(name)) return
    if (name === 'glyde.config.ts') settings = whole = true
    whole ||= all
    clearTimeout(timer)
    // Editors write a file in several steps.
    timer = setTimeout(() => {
      work = work.then(async () => {
        // The engine itself starts over.
        const start = whole
        if (whole) { engine = panel = null; whole = false }
        const news = await make()
        if (problem) tell({ problem })
        else if (start) tell({ reload: true })
        else if (news) tell({ code })
      })
    }, 50)
  }
  watch(root, { recursive: true }, changed(false))
  // Not the part that only builds: it runs already.
  for (const folder of ['.', 'core', 'dev', 'gpu', 'iso', 'sound', 'ui', 'web']) watch(join(ENGINE, folder), changed(true))

  const html = { 'Content-Type': 'text/html' }
  const link = makeLink()
  return Bun.serve<Peer>({
    port,
    idleTimeout: 0,
    websocket: link.handlers,
    async fetch(request, server) {
      const url = new URL(request.url), name = url.pathname.slice(1) || 'index.html'
      if (name === 'glyde-link') return link.join(request, server)
      if (name === 'glyde-tools') return new Response(await (panel ??= buildPanel()), { headers: { 'Cache-Control': 'no-store' } })
      if (name === 'glyde-changes') {
        let me: ReadableStreamDefaultController<string>
        return new Response(new ReadableStream<string>({
          start(c) { pages.add((me = c)); c.enqueue(': hello\n\n') },
          cancel() { pages.delete(me) },
        }), { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' } })
      }
      const wrong = (text: string) => new Response(`<!doctype html><meta charset="utf-8"><title>Error</title><pre>${escape(text)}\n\nFix it, and the game comes back.</pre>${LISTEN}`, { status: 500, headers: html })
      if (name === 'index.html') {
        if (problem) return wrong(problem)
        try { return new Response(await index(), { headers: { ...html, 'Cache-Control': 'no-store' } }) } catch (error) { page = null; return wrong(messageOf(error)) }
      }
      const file = name === 'glyde.js' ? engine : files.get(name)
      return file ? new Response(file, { headers: { 'Cache-Control': 'no-store' } }) : new Response('Not found', { status: 404 })
    },
  })
}
