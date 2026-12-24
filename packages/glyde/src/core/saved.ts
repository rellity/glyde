import { platform } from '../platform'
import { effect, scope, Signal } from './signal'

const isRecord = (v: unknown): v is object => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * A signal that is still there the next time the game starts, for settings and
 * progress. It holds anything that JSON can. Start the name with that of your
 * game, as in `my-game/settings`, because games may share the place.
 */
export function saved<T>(name: string, initial: T): Signal<T> {
  if (!/^[\w-]+(\/[\w-]+)*$/.test(name)) throw new Error(`Not a name for \`saved\`: ${name}. Use letters, digits, - and /.`)
  // In tests there is no platform, and nothing is kept.
  const memory = platform(true)?.memory
  let value = initial
  try {
    const text = memory?.read(name)
    if (text) {
      const old = JSON.parse(text) as T
      // Settings that were added to the game since then get their first value.
      value = isRecord(old) && isRecord(initial) ? { ...initial, ...old } : old
    }
  } catch { console.warn(`[glyde] What was saved as ${name} cannot be read, so it starts over.`) }
  const s = new Signal(value)
  let first = true
  // A scope of its own: it must not end with the screen that made it.
  scope(() => effect(() => {
    const text = JSON.stringify(s.value)
    if (first) { first = false; return }
    try { memory?.write(name, text) } catch (error) { console.warn(`[glyde] Could not save ${name}.`, error) }
  }))
  return s
}
