// Work on another thread. A worker runs the same program again, up to the point
// where the window would open. By then it knows the same functions in the same
// order, so a number is enough to say which one is meant.

import { platform } from '../platform'

/** A thread that has been started, as browsers and Bun have it. */
export interface Thread {
  postMessage(message: unknown): void
  terminate(): void
  onmessage: ((e: any) => void) | null
  onerror: ((e: any) => void) | null
}
export interface Threads {
  /** Is this one of them? Then `answer` is how it speaks to the game. */
  inside: boolean
  answer: { postMessage(message: unknown): void; onmessage: ((e: any) => void) | null }
  start(): Thread
  /** How many make sense, next to the game. */
  most: number
}
type Work = (...args: any[]) => unknown
type Job = { id: number; args: unknown[]; done(value: any): void; failed(error: unknown): void }

const known: Work[] = []
const waiting: Job[] = []
const all: { thread: Thread; job: Job | null; ready: boolean }[] = []
/** Threads do not work here, so the game does everything by itself. */
let alone = false
let started = false

/**
 * Makes a function that runs on another thread, so that the game goes on meanwhile. Call it at the top of a file, not inside
 * of anything. What goes in and comes out is copied: numbers, text, lists, objects and arrays such as Float32Array, but no
 * functions or things on screen. It cannot see what changes in the game, only what it is given.
 *
 *     const makeCave = background((seed: number) => { … return cells })
 *     const cells = await makeCave(5)
 */
export function background<A extends unknown[], R>(work: (...args: A) => R): (...args: A) => Promise<Awaited<R>> {
  if (started) throw new Error('Call `background` at the top of a file. Another thread reads the files from the start, and has to find it there.')
  const id = known.push(work as Work) - 1
  return (...args) => new Promise((done, failed) => { waiting.push({ id, args, done, failed }); next() })
}

function next(): void {
  const threads = platform(true)?.threads
  if (!threads || threads.inside || alone) {
    for (const { id, args, done, failed } of waiting.splice(0)) Promise.resolve().then(() => known[id](...args)).then(done, failed)
    return
  }
  while (waiting.length) {
    let free = all.find((t) => !t.job)
    if (!free) {
      if (all.length >= threads.most) return
      try { free = begin(threads.start()) } catch (error) { give(error); return }
    }
    const job = (free.job = waiting.shift()!)
    // What cannot be copied is told here.
    try { free.thread.postMessage({ id: job.id, args: job.args }) } catch (error) { free.job = null; job.failed(error) }
  }
}

function begin(thread: Thread) {
  const one = { thread, job: null as Job | null, ready: false }
  all.push(one)
  thread.onmessage = ({ data }) => {
    if (data === 'ready') { one.ready = true; return }
    const { job } = one
    one.job = null
    if ('error' in data) job?.failed(Object.assign(new Error(data.error), { name: data.name, stack: data.stack }))
    else job?.done(data.value)
    next()
  }
  thread.onerror = (e) => {
    e.preventDefault?.()
    all.splice(all.indexOf(one), 1)
    thread.terminate()
    const { job } = one
    if (one.ready) { job?.failed(e.error ?? new Error(e.message)); next(); return }
    // It could not even start. Slow is better than not at all.
    if (job) waiting.unshift(job)
    give(e.message ?? e)
  }
  return one
}
function give(error: unknown): void {
  if (!alone) console.warn('[glyde] Other threads do not work here, so `background` works in the game itself.', error)
  alone = true
  next()
}

/** For new code while developing: it counts from the start again, and new threads read it. What still works finishes with the old. */
export function renew(): void {
  known.length = 0
  started = false
  for (const one of all.splice(0)) {
    const { job, thread } = one
    if (!job) { thread.terminate(); continue }
    one.job = { ...job, done: (value) => { thread.terminate(); job.done(value) }, failed: (error) => { thread.terminate(); job.failed(error) } }
  }
}

/** For `launch`: is this a worker? Then it works from now on, and there is no game. */
export function works(): boolean {
  const threads = platform(true)?.threads
  if (!threads) return false
  if (!threads.inside) { started = true; return false }
  const { answer } = threads
  answer.onmessage = async ({ data: { id, args } }) => {
    try { answer.postMessage({ value: await known[id](...args) }) }
    catch (e) {
      const error = e instanceof Error ? e : new Error(String(e))
      answer.postMessage({ error: error.message, name: error.name, stack: error.stack })
    }
  }
  answer.postMessage('ready')
  return true
}
