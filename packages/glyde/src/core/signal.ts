// Signals drive the UI. Reading one inside an effect, computed value or UI
// binding subscribes to it. Simulation data does not go through here: see live().

const CLEAN = 0
const CHECK = 1 // something upstream may have changed
const DIRTY = 2

/** Anything with a readable `value`. */
export interface Readable<T> { readonly value: T }

let observer: Reaction<any> | null = null
let owner: (() => void)[] | null = null
const queue: Reaction<any>[] = []
let scheduled = false

class Source {
  observers = new Set<Reaction<any>>()
  track(): void {
    if (!observer) return
    this.observers.add(observer)
    observer.sources.add(this)
  }
}

export class Signal<T> extends Source implements Readable<T> {
  #value: T
  constructor(value: T) {
    super()
    this.#value = value
  }
  get value(): T {
    this.track()
    return this.#value
  }
  set value(next: T) {
    if (Object.is(next, this.#value)) return
    this.#value = next
    for (const o of [...this.observers]) o.stale(DIRTY)
  }
  /** Read without subscribing. */
  peek(): T { return this.#value }
  update(fn: (value: T) => T): void { this.value = fn(this.#value) }
}

class Reaction<T> extends Source {
  sources = new Set<Source>()
  state = DIRTY
  result!: T
  cleanups: (() => void)[] = []
  dead = false
  running = false
  constructor(public fn: () => T, public isEffect: boolean) { super() }

  get value(): T {
    // Subscribe last: refreshing marks existing readers as dirty.
    this.refresh()
    this.track()
    return this.result
  }
  peek(): T {
    this.refresh()
    return this.result
  }

  stale(state: number): void {
    if (this.dead || this.state >= state) return
    if (this.state === CLEAN) {
      if (this.isEffect) enqueue(this)
      for (const o of this.observers) o.stale(CHECK)
    }
    this.state = state
  }

  refresh(): void {
    if (this.dead) return
    if (this.state === CHECK) {
      for (const s of this.sources) {
        if (s instanceof Reaction) s.refresh()
        if ((this.state as number) === DIRTY) break
      }
    }
    if (this.state === DIRTY) this.run()
    else this.state = CLEAN
  }

  run(): void {
    if (this.running) throw new Error('A computed value depends on itself')
    this.reset()
    const outerObserver = observer
    const outerOwner = owner
    observer = this
    owner = this.cleanups
    this.running = true
    // Clean before running, so that an effect writing its own input is queued again.
    this.state = CLEAN
    try {
      const next = this.fn()
      if (!Object.is(next, this.result)) {
        this.result = next
        for (const o of this.observers) o.state = DIRTY
      }
    } catch (error) {
      this.state = DIRTY
      throw error
    } finally {
      this.running = false
      observer = outerObserver
      owner = outerOwner
    }
  }

  reset(): void {
    for (const s of this.sources) s.observers.delete(this)
    this.sources.clear()
    for (const fn of this.cleanups.splice(0).reverse()) fn()
  }

  dispose(): void {
    this.dead = true
    this.reset()
  }
}

function enqueue(r: Reaction<any>): void {
  queue.push(r)
  if (scheduled) return
  scheduled = true
  queueMicrotask(flush)
}

/** Run pending effects now. The game calls this once per frame, and a microtask does otherwise. */
export function flush(): void {
  scheduled = false
  let error: unknown
  let failed = false
  for (let i = 0; i < queue.length; i++) {
    if (i > 100_000) {
      queue.length = 0
      throw new Error('Effects keep triggering each other')
    }
    try {
      queue[i].refresh()
    } catch (e) {
      // One broken effect must not stop the others.
      if (!failed) error = e
      failed = true
    }
  }
  queue.length = 0
  if (failed) throw error
}

export const signal = <T>(value: T): Signal<T> => new Signal(value)

export function computed<T>(fn: () => T): Readable<T> & { peek(): T } {
  const r = new Reaction(fn, false)
  owner?.push(() => r.dispose())
  return r
}

/** Runs now, and again when a signal it read changes. Returns a function that stops it. */
export function effect(fn: () => void): () => void {
  const r = new Reaction(fn, true)
  const stop = () => r.dispose()
  owner?.push(stop)
  r.refresh()
  return stop
}

export function untrack<T>(fn: () => T): T {
  const outer = observer
  observer = null
  try { return fn() } finally { observer = outer }
}

/** Runs when the surrounding effect re-runs or its scope is disposed. */
export function onCleanup(fn: () => void): void { owner?.push(fn) }

/** Collects every effect created in `fn`, so they can be stopped together. */
export function scope<T>(fn: () => T): { value: T; dispose: () => void } {
  const outer = owner
  const mine: (() => void)[] = (owner = [])
  try {
    return { value: untrack(fn), dispose: () => { for (const d of mine.splice(0).reverse()) d() } }
  } finally {
    owner = outer
  }
}

const polled = new Set<() => void>()

/** Bridges simulation data to the UI: `fn` is read once per frame, and the UI updates only if the result changed. */
export function live<T>(fn: () => T): Signal<T> {
  const s = new Signal(fn())
  const poll = () => { s.value = fn() }
  polled.add(poll)
  onCleanup(() => polled.delete(poll))
  return s
}

export function pollLive(): void { for (const poll of polled) poll() }

/** A plain value, a signal, or a function that reads signals. */
export type Value<T> = T | Readable<T> | (() => T)

export function read<T>(v: Value<T>): T {
  if (typeof v === 'function') return (v as () => T)()
  if (v instanceof Source) return (v as unknown as Readable<T>).value
  return v as T
}

export const isReactive = (v: unknown): boolean => typeof v === 'function' || v instanceof Source
