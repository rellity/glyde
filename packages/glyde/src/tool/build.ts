// Builds a game for the web or for Windows. Both start from the same game code
// and differ in one import, so tree shaking leaves the other platform out.

import type { BunPlugin } from 'bun'
import { existsSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { groundOf } from '../splash'
import { splashPage } from './splash'
import { ShaderCompiler } from './shader'

export type Target = 'web' | 'native'
export interface BuildOptions {
  /** Folder of the game, or anything in it. Its `src/main.ts` exports the Window. */
  root: string
  target: Target
  /** Web: a folder. Native: the .exe file. Leave out to keep the result in memory. */
  out?: string
  /** Readable output, and the running game as `game` in the console. */
  dev?: boolean
}

const ENGINE = resolve(import.meta.dir, '..')
const START = 'glyde:start'

/**
 * The folder of a game, from a path that may be relative, and may point at
 * something inside of it, such as `src` or `src/main.ts`.
 */
export function findProject(path = '.'): string {
  const start = resolve(path)
  if (!existsSync(start)) throw new Error(`There is no ${start}`)
  for (let at = statSync(start).isFile() ? dirname(start) : start; ; at = dirname(at)) {
    if (existsSync(join(at, 'src/main.ts'))) return at
    if (dirname(at) === at) throw new Error(`There is no game in ${start}. A game is a folder with a src/main.ts in it.`)
  }
}

/** WGSL to HLSL. Direct3D 11 has no register spaces, so textures get numbers of their own. */
export async function toHlsl(paint: string): Promise<string> {
  const { translate } = await import('naga-wasm')
  const { WGSL } = await import('../gpu/wgsl')
  try {
    const { code } = translate({ from: 'wgsl', to: 'hlsl', source: WGSL + paint, writeOptions: { shaderModel: '5_0' } })
    return code
      .replace(/(gl_atlas : register\()[^)]*/, '$1t1')
      .replace(/(gl_image : register\()[^)]*/, '$1t0')
  } catch (error) {
    throw new Error(`The GPU would not accept this shader: ${(error as { formatted?: string }).formatted ?? error}`)
  }
}

function glyde({ root, target, dev }: BuildOptions): BunPlugin {
  const shaders = new ShaderCompiler()
  return {
    name: 'glyde',
    setup(build) {
      build.onResolve({ filter: /^glyde:start$/ }, () => ({ path: START, namespace: 'glyde' }))
      // From here on everything resolves as if the start were a file of the game.
      build.onResolve({ filter: /.*/, namespace: 'glyde' }, ({ path }) => ({ path: Bun.resolveSync(path, root) }))
      build.onLoad({ filter: /.*/, namespace: 'glyde' }, () => ({
        loader: 'ts',
        contents: `import { launch } from ${JSON.stringify(join(ENGINE, target, 'index.ts'))}\nimport Main from ${JSON.stringify(join(root, 'src/main.ts'))}\n` +
          (dev ? 'launch(Main).then((game) => { globalThis.game = game })\n' : 'launch(Main)\n'),
      }))
      // This engine, wherever the game is. It then needs no installation, and there are never two copies.
      build.onResolve({ filter: /^glyde(\/(web|native))?$/ }, ({ path }) => ({ path: join(ENGINE, path.slice(6), 'index.ts') }))
      // `import code from './level.ts?source'` gives the text of a file.
      build.onResolve({ filter: /\?source$/ }, ({ path, importer }) => ({ path: resolve(dirname(importer), path), namespace: 'source' }))
      build.onLoad({ filter: /.*/, namespace: 'source' }, async ({ path }) => ({ loader: 'text', contents: await Bun.file(path.replace('?source', '')).text() }))
      build.onLoad({ filter: /\.ts$/, namespace: 'file' }, async ({ path }) => {
        const text = await Bun.file(path).text()
        const contents = await shaders.transform(path, text, async (wgsl) => {
          // Translating also checks it, so the web build does it too.
          const hlsl = await toHlsl(wgsl)
          return JSON.stringify(target === 'web' ? { wgsl } : { hlsl })
        })
        return { loader: 'ts', contents: contents ?? text }
      })
    },
  }
}

export async function build(options: BuildOptions): Promise<{ files: Map<string, Blob>; report: string }> {
  const root = findProject(options.root)
  const { target, dev = false, out } = options
  const result = await Bun.build({
    entrypoints: [START],
    target: target === 'web' ? 'browser' : 'bun',
    plugins: [glyde({ ...options, root })],
    minify: !dev,
    sourcemap: dev ? 'inline' : 'none',
    metafile: true,
    define: { 'process.env.NODE_ENV': dev ? '"development"' : '"production"' },
    naming: { entry: 'game.[ext]', asset: '[name]-[hash].[ext]' },
    loader: { '.tmj': 'json', ...Object.fromEntries(['.png', '.jpg', '.webp', '.wav', '.ogg', '.mp3'].map((e) => [e, 'file' as const])) },
    ...(target === 'web' ? { publicPath: './' } : {}),
    ...(target === 'native' && out ? { compile: { target: 'bun-windows-x64', outfile: resolve(out), autoloadDotenv: false, autoloadBunfig: false } } : {}),
  } as Bun.BuildConfig)
  if (!result.success) throw new AggregateError(result.logs, 'The build failed')

  // The promise of this tool: nothing from the other platform is in the result.
  const inputs = Object.entries((result as any).metafile.outputs as Record<string, { inputs: Record<string, { bytesInOutput: number }> }>)
    .flatMap(([, o]) => Object.entries(o.inputs)).filter(([, i]) => i.bytesInOutput > 0)
  const other = join(ENGINE, target === 'web' ? 'native' : 'web') + sep
  const strays = inputs.map(([path]) => resolve(path)).filter((path) => path.startsWith(other))
  if (strays.length) throw new Error(`The ${target} build contains code for the other platform:\n  ${strays.join('\n  ')}`)
  const sizes = { engine: 0, [target]: 0, game: 0 } as Record<string, number>
  for (const [path, { bytesInOutput }] of inputs) {
    const full = resolve(path)
    sizes[full.startsWith(join(ENGINE, target) + sep) ? target : full.startsWith(ENGINE + sep) ? 'engine' : 'game'] += bytesInOutput
  }
  const report = Object.entries(sizes).map(([k, v]) => `${k} ${(v / 1024).toFixed(1)} kB`).join(', ')

  const files = new Map<string, Blob>()
  if (target === 'native' && out) return { files, report: report + await hideConsole(resolve(out)) }
  for (const o of result.outputs) files.set(basename(o.path), o)
  if (target === 'web') files.set('index.html', new Blob([page(await field(root, 'title') ?? 'glyde', await field(root, 'description'), await splashOf(root), dev)], { type: 'text/html' }))
  if (out) for (const [name, blob] of files) await Bun.write(join(resolve(out), name), blob)
  return { files, report }
}

/** A game is a windowed program. Bun makes console programs, which open a black window next to it. */
async function hideConsole(exe: string): Promise<string> {
  const file = Bun.file(exe)
  const head = Buffer.from(await file.slice(0, 4096).arrayBuffer())
  const at = head.readUInt32LE(0x3c)
  if (head.toString('latin1', at, at + 4) !== 'PE\0\0') throw new Error(`${exe} is not a Windows program`)
  const { open } = await import('node:fs/promises')
  const f = await open(exe, 'r+')
  try { await f.write(Buffer.from([2, 0]), 0, 2, at + 0x5c) } finally { await f.close() }
  return `; ${(file.size / 1024 / 1024).toFixed(0)} MB with the runtime`
}

/** Text that the Window class sets. Search engines and tabs like to know it before the game runs. */
async function field(root: string, name: string): Promise<string | undefined> {
  return (await Bun.file(join(root, 'src/main.ts')).text()).match(new RegExp(`\\b${name}\\s*=\\s*(['"\`])(.*?)\\1`))?.[2]
}

/** The choice in the Window class. The page needs it before the game runs. */
async function splashOf(root: string): Promise<`#${string}` | null> {
  const text = await Bun.file(join(root, 'src/main.ts')).text()
  const found = /^\s*(?:readonly\s+)?splash\s*(?::[^=\n]+)?=\s*(.*?)\s*(?:as const)?\s*;?\s*(?:\/\/.*)?$/m.exec(text)?.[1]
  if (found === undefined || found === 'true') return groundOf(true)
  if (found === 'false') return null
  const chosen = /^(['"`])(#[\da-f]{3,8})\1$/i.exec(found)?.[2]
  if (!chosen) throw new Error(`\`splash = ${found}\` in src/main.ts cannot be read before the game runs. Write false or a color such as '#101a6b'.`)
  return groundOf(chosen as `#${string}`)
}

export const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
/** Lets a page in development know when to reload. */
export const LISTEN = `<script>new EventSource('/glyde-changes').onmessage = () => { sessionStorage.glydeReload = 1; location.reload() }</script>`
const page = (name: string, description: string | undefined, ground: `#${string}` | null, dev: boolean) => {
  const splash = ground && splashPage(ground)
  // After an edit nobody wants to see it again.
  const again = splash && dev ? `<script>if (sessionStorage.glydeReload) { delete sessionStorage.glydeReload; document.getElementById('glyde-splash').remove() }</script>` : ''
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(name)}</title>
${description ? `<meta name="description" content="${escape(description)}">\n` : ''}<link rel="icon" href="data:,">
${splash ? splash.style + '\n' : ''}</head>
<body>${splash ? splash.body + again + '\n' : ''}<script type="module" src="./game.js"></script>${dev ? '\n' + LISTEN : ''}</body>
</html>
`
}
