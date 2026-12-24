import { watch } from 'node:fs'
import { resolve } from 'node:path'
import { build, escape, findProject, LISTEN } from './build'

/** Serves the web version, and reloads the page when a file changes. */
export async function serve(path: string, port: number): Promise<Bun.Server<undefined>> {
  const root = findProject(path)
  let files = new Map<string, Blob>()
  let problem = ''
  let notes = ''
  const pages = new Set<ReadableStreamDefaultController<string>>()
  const make = async () => {
    try {
      const made = await build({ root, target: 'web', dev: true })
      files = made.files
      if (made.notes !== notes) console.log((notes = made.notes))
      problem = ''
    } catch (error) {
      problem = error instanceof AggregateError ? error.errors.map(String).join('\n') : String(error)
      console.error(problem)
    }
  }
  await make()

  let timer: Timer | undefined
  const changed = (_: unknown, name: string | null) => {
    if (name && /(^|[\\/])(node_modules|dist|\.)/.test(name)) return
    clearTimeout(timer)
    // Editors write a file in several steps.
    timer = setTimeout(async () => {
      await make()
      for (const p of pages) try { p.enqueue('data: changed\n\n') } catch { pages.delete(p) }
    }, 50)
  }
  watch(root, { recursive: true }, changed)
  watch(resolve(import.meta.dir, '..'), { recursive: true }, changed)

  return Bun.serve({
    port,
    idleTimeout: 0,
    fetch(request) {
      const name = new URL(request.url).pathname.slice(1) || 'index.html'
      if (name === 'glyde-changes') {
        let me: ReadableStreamDefaultController<string>
        return new Response(new ReadableStream<string>({
          start(c) { pages.add((me = c)); c.enqueue(': hello\n\n') },
          cancel() { pages.delete(me) },
        }), { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' } })
      }
      if (problem && name === 'index.html') {
        return new Response(`<!doctype html><meta charset="utf-8"><title>Error</title><pre>${escape(problem)}\n\nFix it, and the game comes back.</pre>${LISTEN}`, { status: 500, headers: { 'Content-Type': 'text/html' } })
      }
      const file = files.get(name)
      return file ? new Response(file, { headers: { 'Cache-Control': 'no-store' } }) : new Response('Not found', { status: 404 })
    },
  })
}
