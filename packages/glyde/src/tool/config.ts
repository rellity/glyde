import { existsSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import type { Config, ConfigSource, Settings, Task } from '../config'

const NAME = 'glyde.config.ts'
/** A game, wherever it is, with its configuration. The paths in it are whole ones. */
export interface Project { root: string; main: string; config: Config & { title: string; out: string } }

/**
 * The game that a path belongs to. It can be relative, and it can be the game or
 * something inside of it, such as `src` or `src/main.ts`.
 */
export function findProject(path = '.'): string {
  const start = resolve(path)
  if (!existsSync(start)) throw new Error(`There is no ${start}`)
  for (let at = statSync(start).isFile() ? dirname(start) : start; ; at = dirname(at)) {
    if (existsSync(join(at, NAME)) || existsSync(join(at, 'src/main.ts'))) return at
    if (dirname(at) === at) throw new Error(`There is no game in ${start}. A game is a folder with a src/main.ts or a ${NAME} in it.`)
  }
}

/** What each thing has to be. Its groups are objects of their own. */
const KINDS = {
  main: 'string', title: 'string', description: 'string', icon: 'string', version: 'string', out: 'string', define: 'object', plugins: 'object', fps: 'boolean',
  window: { width: 'number', height: 'number', minSize: 'object', resizable: 'boolean' },
  web: { out: 'string', mirror: 'boolean' }, native: { out: 'string', gpu: ['direct3d12', 'vulkan'], aot: 'boolean' },
  android: { out: 'string', id: 'string', key: 'string', orientation: ['landscape', 'portrait'], internet: 'boolean', microphone: 'boolean', native: 'boolean' },
  server: { port: 'number' }, relay: { port: 'number' },
} satisfies Record<keyof Config, unknown>
type Kinds = { [name: string]: string | string[] | Kinds }

/** Nobody notices a setting with a typing error, so they are looked for. */
function check(value: object, kinds: Kinds, path = ''): void {
  for (const [name, v] of Object.entries(value)) {
    const kind = Object.hasOwn(kinds, name) ? kinds[name] : undefined, whole = path + name
    if (!kind) throw new Error(`${NAME}: there is no \`${whole}\`. There is ${Object.keys(kinds).map((k) => `\`${path}${k}\``).join(', ')}.`)
    if (v === undefined) continue
    if (Array.isArray(kind)) { if (!kind.includes(v)) throw new Error(`${NAME}: \`${whole}\` has to be ${kind.map((k) => `'${k}'`).join(' or ')}`) }
    else if (typeof kind === 'object') { if (typeof v !== 'object' || v === null) throw new Error(`${NAME}: \`${whole}\` has to be an object`); check(v, kind, `${whole}.`) }
    else if (typeof v !== kind || v === null) throw new Error(`${NAME}: \`${whole}\` has to be ${kind === 'object' ? 'an object' : `a ${kind}`}`)
  }
}

let ready = false
let times = 0
/** Reads `glyde.config.ts`, which can be any code. A game without one is fine as well. */
export async function openProject(path: string | undefined, task: Task): Promise<Project> {
  const root = findProject(path), file = join(root, NAME)
  let config: Config = {}
  if (existsSync(file)) {
    // Games need no installation, so there may be no `glyde` next to them.
    if (!ready) { ready = true; Bun.plugin({ name: 'glyde config', setup(build) { build.module('glyde/config', async () => ({ exports: await import('../config'), loader: 'object' })) } }) }
    let source: ConfigSource | undefined
    // Another name every time, or an edit would not be read.
    try { source = (await import(`${file}?${++times}`)).default } catch (error) { throw new Error(`${NAME}: ${(error as Error).message}`, { cause: error }) }
    const made = typeof source === 'function' ? await source(task) : source
    if (typeof made !== 'object' || made === null) throw new Error(`${NAME} has to export its settings: export default defineConfig({ title: 'My game' })`)
    config = made
    check(config, KINDS)
  }
  const at = (p: string | undefined) => (p === undefined ? undefined : resolve(root, p))
  const main = at(config.main) ?? join(root, 'src/main.ts'), icon = at(config.icon)
  if (!existsSync(main)) throw new Error(`There is no ${main}`)
  if (icon && (!/\.png$/i.test(icon) || !existsSync(icon))) throw new Error(`${NAME}: \`icon\` has to be a PNG picture. There is none at ${icon}`)
  const { web, native, android } = config
  return {
    root, main,
    config: {
      ...config, title: config.title ?? basename(root), out: at(config.out) ?? join(root, 'dist'), icon,
      web: { ...web, out: at(web?.out) }, native: { ...native, out: at(native?.out) }, android: { ...android, out: at(android?.out), key: at(android?.key) },
    },
  }
}

/** The part for the game, as code. The picture has to be imported, so that it is packed. */
export function settingsCode({ config: { title, icon, window, web, native, fps } }: Project): string {
  const settings: Settings = { title, ...window, mirror: web?.mirror, gpu: native?.gpu, fps }
  return `${icon ? `import icon from ${JSON.stringify(icon)}\n` : ''}const settings = { ...${JSON.stringify(settings)}${icon ? ', icon' : ''} }\n`
}
export const defines = ({ config: { define = {} } }: Project): Record<string, string> => Object.fromEntries(Object.entries(define).map(([k, v]) => [k, JSON.stringify(v)]))
