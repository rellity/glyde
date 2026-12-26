import { color, mix } from './color'

// Scripts are generators that run in simulation time: walk there, wait, strike.
// They advance with the steps, so they pause, slow down and replay like the rest.

/** What a script can wait for: seconds, a condition, other scripts, or (nothing) the next step. */
export type Wait = number | (() => boolean) | Script<unknown>[] | void
/** `yield` gives back the length of a step in seconds. */
export type Script<T = void> = Generator<Wait, T, number>

export class Task {
  done = false
  private left = 0
  private until: (() => boolean) | null = null
  private others: Task[] | null = null
  private running = false
  constructor(private script: Script<unknown>) {}

  step(dt: number): void {
    if (this.done) return
    if (this.others) {
      for (const t of this.others) t.step(dt)
      if (!this.others.every((t) => t.done)) return
      this.others = null
    } else if (this.until) {
      if (!this.until()) return
      this.until = null
    } else if (this.left > 0) {
      // The tolerance stops rounding from adding a step.
      if ((this.left -= dt) > 1e-9) return
    }
    this.advance(dt)
  }

  private advance(dt: number): void {
    this.running = true
    let result: IteratorResult<Wait, unknown>
    try { result = this.script.next(dt) } finally { this.running = false }
    // It ended itself. That takes effect here, where it waits.
    if (this.done) { this.script.return(undefined); return }
    const { value, done } = result
    if (done) this.done = true
    else if (typeof value === 'number') this.left = value
    else if (typeof value === 'function') this.until = value
    else if (Array.isArray(value)) {
      this.others = value.map((s) => new Task(s))
      // Start them now rather than one step late.
      for (const t of this.others) t.advance(dt)
    }
  }

  /** End it early. `finally` blocks in the script still run. */
  stop(): void {
    if (this.done) return
    this.done = true
    for (const t of this.others ?? []) t.stop()
    // A script can also stop its own task. It then goes on until its next `yield`.
    if (!this.running) this.script.return(undefined)
  }
}

type Hex = `#${string}`
export type Ease = (t: number) => number
export const ease = {
  linear: (t: number) => t,
  in: (t: number) => t * t,
  out: (t: number) => 1 - (1 - t) ** 2,
  inOut: (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2),
} satisfies Record<string, Ease>

/**
 * Move values of an object, such as a `Sprite`, to new ones. Use it with `yield*`.
 * Colors are recognised by being written as text: `tween(shape, { fill: '#fff0' }, 0.2)`.
 */
export function tween<T extends object>(target: T, to: Partial<Record<keyof T, number | Hex>>, seconds: number, easing?: Ease): Script
/** The same for `this`, whose fields TypeScript only knows one by one. */
export function tween<K extends string>(target: NoInfer<Record<K, number | string>>, to: Record<K, number | Hex>, seconds: number, easing?: Ease): Script
export function* tween<T extends object>(target: T, to: Partial<Record<keyof T, number | Hex>>, seconds: number, easing: Ease = ease.inOut): Script {
  const names = Object.keys(to) as (keyof T)[]
  const object = target as Record<keyof T, number>
  const ends = names.map((n) => to[n] as number | Hex)
  const from = names.map((n) => object[n])
  for (let t = 0; t < seconds;) {
    t = Math.min(seconds, t + (yield))
    const k = easing(t / seconds)
    names.forEach((n, i) => {
      const end = ends[i]
      object[n] = typeof end === 'string' ? mix(from[i], end, k) : from[i] + (end - from[i]) * k
    })
  }
  names.forEach((n, i) => { const end = ends[i]; object[n] = typeof end === 'string' ? color(end) : end })
}
