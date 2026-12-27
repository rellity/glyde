// Builds a game for the web or for Windows. Both start from the same game code
// and differ in one import, so tree shaking leaves the other platform out.

import { parse } from '@babel/parser'
import type { BunPlugin } from 'bun'
import { existsSync, statSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { GROUND, groundOf, HEX } from '../splash'
import type { Native } from '../gpu/shader'
import { firstOf } from './page'
import { defines, openProject, settingsCode, type Project } from './config'
import { splashPage, scenePage } from './splash'
import { prepare } from './hot'
import { ShaderCompiler } from './shader'

/** `android` is the native half as well, but for Hermes instead of Bun: `native/os.hermes.ts`. */
export type Target = 'web' | 'native' | 'android'
const half = (target: Target) => (target === 'web' ? 'web' : 'native')
export interface BuildOptions {
  /** Folder of the game, or anything in it. */
  root: string
  target: Target
  /** Web: a folder. Native: the .exe file. Leave out to keep the result in memory. */
  out?: string
  /** Readable output, and the running game as `game` in the console. */
  dev?: boolean
}

const ENGINE = resolve(import.meta.dir, '..')
const START = 'glyde:start'
const plugins = ({ config }: Project): BunPlugin[] => config.plugins ?? []
/** Next to the code of the game, while developing. */
const ENGINE_FILE = './glyde.js'

/**
 * WGSL to what SDL takes: SPIR-V for Vulkan, and HLSL for Direct3D 12. SDL wants everything that a program reads at places of its own,
 * and other ones for each half of it.
 */
export async function toNative(paint: string): Promise<Native> {
  const { translate } = await import('naga-wasm')
  const { WGSL } = await import('../gpu/wgsl')
  try {
    const halves = ([1, 3] as const).map((view) => {
      const source = WGSL
        .replace('@group(0) @binding(0) var<uniform>', `@group(${view}) @binding(0) var<uniform>`)
        .replace('@group(1) @binding(0) var gl_image', '@group(2) @binding(0) var gl_image')
        .replace('@group(0) @binding(1) var gl_atlas', '@group(2) @binding(1) var gl_atlas')
        .replace('@group(2) @binding(0) var gl_mask', '@group(2) @binding(2) var gl_mask') + paint
      // SDL turns the picture the right way up by itself.
      const spirv = translate({ from: 'wgsl', to: 'spirv', source, writeOptions: { flags: { adjustCoordinateSpace: false, labelVaryings: false } } })
      const { code } = translate({ from: 'wgsl', to: 'hlsl', source, writeOptions: { shaderModel: '5_1' } })
      return { spirv: Buffer.from(spirv.buffer, spirv.byteOffset, spirv.byteLength).toString('base64'), hlsl: code }
    })
    return { spirv: [halves[0].spirv, halves[1].spirv], hlsl: [halves[0].hlsl, halves[1].hlsl] }
  } catch (error) {
    throw new Error(`The GPU would not accept this shader: ${(error as { formatted?: string }).formatted ?? error}`)
  }
}

/** Reads a file of Aseprite, and says which one it is if something is wrong with it. */
async function drawing(path: string) {
  const { readAseprite } = await import('./aseprite')
  try { return readAseprite(await Bun.file(path).bytes()) } catch (error) { throw new Error(`${basename(path)}: ${(error as Error).message}`) }
}

/**
 * `hot` is for a game whose code can be swapped while it runs: the engine is then a file of its own, which stays.
 */
function glyde(project: Project, target: Target, dev: boolean, source?: string, hot = false): BunPlugin {
  const { root } = project
  const shaders = new ShaderCompiler()
  /** Drawn from files of Aseprite. */
  const sheets = new Map<string, Uint8Array>()
  return {
    name: 'glyde',
    setup(build) {
      build.onResolve({ filter: /^glyde:start$/ }, () => ({ path: START, namespace: 'glyde' }))
      if (hot) {
        build.onResolve({ filter: /^glyde(\/(web|native|dev))?$/ }, () => ({ path: ENGINE_FILE, external: true }))
        build.onLoad({ filter: /\.(json|tmj)$/, namespace: 'file' }, async ({ path }) => ({
          loader: 'js', contents: `import { hot } from 'glyde/dev'\nexport default hot.data(${JSON.stringify(relative(root, path).replaceAll('\\', '/'))}, ${JSON.stringify(JSON.parse(await Bun.file(path).text()))})\n`,
        }))
      }
      if (target === 'android') build.onResolve({ filter: /^\.\/os$/ }, ({ importer }) => (dirname(importer) === join(ENGINE, 'native') ? { path: join(ENGINE, 'native/os.hermes.ts') } : undefined))
      // From here on everything resolves as if the start were a file of the game.
      build.onResolve({ filter: /.*/, namespace: 'glyde' }, ({ path }) => ({ path: Bun.resolveSync(path, root) }))
      build.onLoad({ filter: /.*/, namespace: 'glyde' }, () => ({
        loader: 'ts',
        contents: source ?? `import { launch } from ${JSON.stringify(join(ENGINE, half(target), 'index.ts'))}\nimport Main from ${JSON.stringify(project.main)}\n${settingsCode(project)}` +
          (dev ? 'launch(Main, settings).then((game) => { globalThis.game = game })\n' : 'launch(Main, settings)\n'),
      }))
      // This engine, wherever the game is. It then needs no installation, and there are never two copies.
      build.onResolve({ filter: /^glyde(\/(web|native))?$/ }, ({ path }) => ({
        // Only the decorator can come from there. With a `source` it is the program that writes the page, which needs the real one.
        path: path === 'glyde/web' && target !== 'web' ? join(ENGINE, source ? 'mark.ts' : 'native/web.ts') : join(ENGINE, path.slice(6), 'index.ts'),
      }))
      // `import code from './level.ts?source'` gives the text of a file.
      build.onResolve({ filter: /\?source$/ }, ({ path, importer }) => ({ path: resolve(dirname(importer), path), namespace: 'source' }))
      build.onLoad({ filter: /.*/, namespace: 'source' }, async ({ path }) => ({ loader: 'text', contents: await Bun.file(path.replace('?source', '')).text() }))
      build.onLoad({ filter: /\.woff2?$/ }, ({ path }) => { throw new Error(`Windows cannot read ${basename(path)}. Use the .ttf or .otf file of this font.`) })
      // A drawing becomes a sheet of all its frames, and code that knows its clips.
      build.onLoad({ filter: /\.(aseprite|ase)$/, namespace: 'file' }, async ({ path }) => {
        const { all, clips, frameWidth, frameHeight, png } = await drawing(path)
        const sheet = path.replace(/\.\w+$/, '.png')
        sheets.set(sheet, png)
        const from = hot ? 'glyde/dev' : join(ENGINE, 'aseprite.ts')
        const code = [basename(path), 'url', frameWidth, frameHeight, all, clips].map((v) => (v === 'url' ? v : JSON.stringify(v))).join(', ')
        return { loader: 'js', contents: `import { aseprite${hot ? ', hot' : ''} } from ${JSON.stringify(from)}\nimport url from ${JSON.stringify(`${sheet}?sheet`)}\nexport default ${hot ? `hot.data(${JSON.stringify(relative(root, path).replaceAll('\\', '/'))}, aseprite(${code}))` : `/* @__PURE__ */ aseprite(${code})`}\n` }
      })
      build.onResolve({ filter: /\?sheet$/ }, ({ path }) => ({ path: path.slice(0, -6), namespace: 'aseprite' }))
      build.onLoad({ filter: /.*/, namespace: 'aseprite' }, ({ path }) => ({ loader: 'file', contents: sheets.get(path)! }))
      build.onLoad({ filter: /\.ts$/, namespace: 'file' }, async ({ path }) => {
        const text = await Bun.file(path).text()
        const contents = await shaders.transform(path, text, async (wgsl) => {
          // Translating also checks it, so the web build does it too.
          const native = await toNative(wgsl)
          return JSON.stringify(target === 'web' ? { wgsl } : { native: target === 'android' ? { ...native, hlsl: [] } : native })
        })
        return { loader: 'ts', contents: hot && !path.startsWith(ENGINE + sep) && !path.includes('node_modules') ? prepare(path, contents ?? text, root) : contents ?? text }
      })
    },
  }
}

export async function build(options: BuildOptions): Promise<{ files: Map<string, Blob>; report: string; notes: string }> {
  const { target, dev = false, out } = options
  return buildProject(await openProject(options.root, { command: 'build', target, dev }), target, dev, out)
}
export async function buildProject(project: Project, target: Target, dev: boolean, out?: string): Promise<{ files: Map<string, Blob>; report: string; notes: string }> {
  // Machine code can only be made on the system it is for. Elsewhere the program is trimmed, and compiles itself while it runs.
  const aot = target === 'native' && process.platform === 'win32' && project.config.native?.aot !== false
  const make = (aot: boolean) => Bun.build({
    entrypoints: [START],
    target: target === 'native' ? 'bun' : 'browser',
    // Hermes has no modules.
    format: target === 'android' ? 'iife' : 'esm',
    plugins: [...plugins(project), glyde(project, target, dev)],
    minify: !dev,
    sourcemap: dev ? 'inline' : 'none',
    metafile: true,
    define: { ...defines(project), 'process.env.NODE_ENV': dev ? '"development"' : '"production"' },
    naming: { entry: 'game.[ext]', asset: '[name]-[hash].[ext]' },
    loader: LOADERS,
    ...(target === 'web' ? { publicPath: './' } : {}),
    ...(target === 'native' && out ? { compile: { target: 'bun-windows-x64', outfile: resolve(out), autoloadDotenv: false, autoloadBunfig: false, trim: true, aot } } : {}),
  } as Bun.BuildConfig)
  let problem = ''
  const result = await make(aot && !!out).catch((error) => {
    if (!aot || !out) throw error
    // Bun's compiler is new. A game that it cannot do is still a game, but nobody should have to guess why it is large.
    problem = `Not compiled ahead of time, because Bun could not: ${error instanceof AggregateError ? error.errors.slice(0, 3).join('\n  ') : (error as Error).message}`
    return make(false)
  })
  if (!result.success) throw new AggregateError(result.logs, 'The build failed')

  // The promise of this tool: nothing from the other platform is in the result.
  const inputs = Object.entries((result as any).metafile.outputs as Record<string, { inputs: Record<string, { bytesInOutput: number }> }>)
    .flatMap(([, o]) => Object.entries(o.inputs)).filter(([, i]) => i.bytesInOutput > 0)
  const other = join(ENGINE, target === 'web' ? 'native' : 'web') + sep
  const strays = inputs.map(([path]) => resolve(path)).filter((path) => path.startsWith(other))
  if (strays.length) throw new Error(`The ${target} build contains code for the other platform:\n  ${strays.join('\n  ')}`)
  const sizes = { engine: 0, [half(target)]: 0, game: 0 } as Record<string, number>
  for (const [path, { bytesInOutput }] of inputs) {
    const full = resolve(path)
    sizes[full.startsWith(join(ENGINE, half(target)) + sep) ? half(target) : full.startsWith(ENGINE + sep) ? 'engine' : 'game'] += bytesInOutput
  }
  const report = Object.entries(sizes).map(([k, v]) => `${k} ${(v / 1024).toFixed(1)} kB`).join(', ')

  const files = new Map<string, Blob>()
  if (target === 'native' && out) return { files, report: report + await hideConsole(resolve(out)) + (problem && `\n  ${problem}`), notes: problem }
  for (const o of result.outputs) files.set(basename(o.path), o)
  let notes = ''
  if (target === 'web') {
    const made = await buildPage(project, dev)
    notes = made.notes
    files.set('index.html', made.html)
  }
  if (out) for (const [name, blob] of files) await Bun.write(join(resolve(out), name), blob)
  return { files, report: report + (notes && `\n  ${notes}`), notes }
}

/** The engine for `buildGame`, with what swaps code. Comes first, and then the files it needs next to it. */
export async function buildEngine(target: Target): Promise<Map<string, Blob>> {
  const result = await Bun.build({
    ...DEVELOPING, entrypoints: [join(ENGINE, `dev/${target}.ts`)], target: target === 'web' ? 'browser' : 'bun',
    plugins: [glyde({ root: ENGINE, main: '', config: { title: '', out: '' } }, target, true)], naming: { entry: 'glyde.[ext]', asset: '[name]-[hash].[ext]' },
  } as Bun.BuildConfig)
  if (!result.success) throw new AggregateError(result.logs, 'The build failed')
  return new Map(result.outputs.map((o) => [basename(o.path), o]))
}
/** The page with the tools: `dev/panel.ts` in an empty page. */
export async function buildPanel(): Promise<Blob> {
  const result = await Bun.build({ entrypoints: [join(ENGINE, 'dev/panel.ts')], target: 'browser' })
  // The text could end the script.
  const code = (await result.outputs[0].text()).replaceAll('</script', '<\\/script')
  return new Blob([`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>glyde tools</title><link rel="icon" href="data:,"><body><script type="module">${code}</script></body></html>`], { type: 'text/html' })
}
/** Only the code of a game, and its files. It can be run again to bring new code into a running one. */
export async function buildGame(project: Project, target: Target): Promise<Map<string, Blob>> {
  try { return await bundleGame(project, target) } catch (error) {
    // Bun sometimes does not see a file yet that was written just now.
    if (!(error instanceof AggregateError) || !error.errors.some((e) => String(e).includes('Could not resolve'))) throw error
    await Bun.sleep(150)
    return bundleGame(project, target)
  }
}
async function bundleGame(project: Project, target: Target): Promise<Map<string, Blob>> {
  const source = `import { begin } from 'glyde/dev'\nimport Main from ${JSON.stringify(project.main)}\n${settingsCode(project)}` +
    `export const started = begin(Main, import.meta.url, settings).then((game) => (globalThis.game = game))\n`
  const result = await Bun.build({
    ...DEVELOPING, entrypoints: [START], target: target === 'web' ? 'browser' : 'bun', plugins: [...plugins(project), glyde(project, target, true, source, true)], define: { ...defines(project), ...DEVELOPING.define },
    naming: { entry: 'game.[ext]', asset: '[name]-[hash].[ext]' }, ...(target === 'web' ? { publicPath: './' } : {}),
  } as Bun.BuildConfig)
  if (!result.success) throw new AggregateError(result.logs, 'The build failed')
  return new Map(result.outputs.map((o) => [basename(o.path), o]))
}

/** The page around a game, and what it shows before that. */
export async function buildPage(project: Project, dev: boolean): Promise<{ html: Blob; notes: string }> {
  const { main, config } = project
  let notes = ''
  const first = await splashOf(main)
  let splash = first && first !== 'scene' ? splashPage(first.ground) : null
  if (first === 'scene') {
    try {
      const { ground, html, notes: found } = await firstOf((source) => bundle(project, dev, source), main)
      splash = html === null ? splashPage(ground) : scenePage(ground, html)
      notes = found
    } catch (error) {
      // The game still plays the scene, after this one.
      notes = `The page starts with the usual splash, because the scene cannot run while building: ${error instanceof AggregateError ? error.errors.join(', ') : (error as Error).message}`
      splash = splashPage(GROUND)
    }
  }
  return { html: new Blob([page(config.title, config.description, splash, dev)], { type: 'text/html' }), notes }
}

/** Builds a program of its own around the game. */
async function bundle(project: Project, dev: boolean, source: string): Promise<Map<string, Blob>> {
  const result = await Bun.build({
    entrypoints: [START], target: 'bun', plugins: [...plugins(project), glyde(project, 'native', dev, source)], minify: false,
    naming: { entry: 'game.[ext]', asset: '[name]-[hash].[ext]' }, loader: LOADERS, publicPath: './',
    // The same as the game itself, which may look at it.
    define: { ...defines(project), 'process.env.NODE_ENV': dev ? '"development"' : '"production"' },
  } as Bun.BuildConfig)
  if (!result.success) throw new AggregateError(result.logs, 'The build failed')
  return new Map(result.outputs.map((o) => [basename(o.path), o]))
}
const DEVELOPING = { minify: false, sourcemap: 'inline', define: { 'process.env.NODE_ENV': '"development"' }, get loader() { return LOADERS } }
const LOADERS = { '.tmj': 'json', ...Object.fromEntries(['.png', '.jpg', '.jpeg', '.webp', '.wav', '.ogg', '.mp3', '.mp4', '.webm', '.ttf', '.otf'].map((e) => [e, 'file' as const])) } as Record<string, Bun.Loader>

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

/** What a page shows before the game: the splash of the engine on a color, or a scene. */
type First = { ground: `#${string}` } | 'scene'

const read = async (path: string) => {
  const text = await Bun.file(path).text()
  const { body } = parse(text, { sourceType: 'module', plugins: ['typescript', 'decorators'], errorRecovery: true }).program
  const inner = body.map((n) => (n.type === 'ExportDefaultDeclaration' || n.type === 'ExportNamedDeclaration' ? n.declaration : n))
  const classes = inner.flatMap((c) => (c?.type === 'ClassDeclaration' ? [c] : []))
  const main = body.find((n) => n.type === 'ExportDefaultDeclaration')?.declaration
  return { text, body, classes, main: main?.type === 'Identifier' ? classes.find((c) => c.id?.name === main.name) : classes.find((c) => c === main) }
}
type Source = Awaited<ReturnType<typeof read>>
const member = (c: Source['classes'][number] | undefined, name: string) =>
  c?.body.body.find((m) => 'key' in m && m.key.type === 'Identifier' && m.key.name === name)

/** What `splash()` of the Window class returns. The page needs it before the game runs, so only that method is run. */
async function splashOf(path: string): Promise<First | null> {
  const source = await read(path)
  const method = member(source.main, 'splash')
  if (!method) return { ground: GROUND }
  if (method.type !== 'ClassMethod') throw new Error("`splash` of the Window has to be a method: splash() { return '#101a6b' }")

  // Names from the rest of the file can be returned, but there is nothing behind them yet.
  const names = new Set<unknown>()
  const outside = Object.fromEntries([
    ...source.classes.flatMap((c) => (c.id ? [c.id.name] : [])),
    ...source.body.flatMap((n) => (n.type === 'ImportDeclaration' ? n.specifiers.map((s) => s.local.name) : [])),
  ].map((name) => {
    const no = () => { throw new Error(`${name} cannot be used here, only returned`) }
    const stand = new Proxy(function () {}, { get: no, apply: no, construct: no, has: no })
    names.add(stand)
    return [name, stand]
  }))
  let result: unknown
  try {
    const code = new Bun.Transpiler({ loader: 'ts' }).transformSync(`globalThis.x = class { ${source.text.slice(method.start!, method.end!)} }`)
    const Alone = new Function(...Object.keys(outside), code.replace('globalThis.x =', 'return'))(...Object.values(outside)) as new () => { splash(): unknown }
    result = new Alone().splash()
  } catch (error) {
    throw new Error(`\`splash()\` of the Window runs before there is a game, so it can use nothing from outside of it: ${(error as Error).message}`)
  }
  if (names.has(result)) return 'scene'
  const ground = groundOf(result)
  return ground && { ground }
}

export const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
/**
 * Tells a page in development what happened to the code. The engine takes it from there: see `dev/web.ts`. Before that has
 * loaded, or if it cannot, the page starts over.
 */
export const LISTEN = `<script>new EventSource('/glyde-changes').onmessage = ({ data }) => { const news = JSON.parse(data); if (globalThis.glydeNews) glydeNews(news); else { sessionStorage.glydeReload = 1; location.reload() } }</script>`
const page = (name: string, description: string | undefined, splash: { style: string; body: string } | null, dev: boolean) => {
  // After an edit nobody wants to see it again.
  const again = splash && dev ? `<script>if (sessionStorage.glydeReload) { delete sessionStorage.glydeReload; document.documentElement.dataset.glydeAgain = ''; document.getElementById('glyde-splash')?.remove() }</script>` : ''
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
