import { expect, test } from 'bun:test'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { toNative } from '../packages/glyde/src/tool/build'
import { ShaderCompiler } from '../packages/glyde/src/tool/shader'

test('every sample in the documentation is valid, and every export is mentioned', async () => {
  const source = await Bun.file('site/src/pages.ts').text()
  const samples = [...source.matchAll(/\{ code: ('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*") \}/g)].map((m) => (0, eval)(m[1]) as string)
  expect(samples.length).toBeGreaterThan(25)
  expect(samples.length).toBe([...source.matchAll(/\{ code: ['"]/g)].length)

  const index = await Bun.file('packages/glyde/src/index.ts').text()
  const names = [...index.matchAll(/^export (type )?\{ (.*?) \}/gm)].flatMap((m) => m[2].split(', ').map((name) => ({ name, type: !!m[1] })))
  const reference = source.slice(source.indexOf("id: 'reference'"))
  expect(names.filter(({ name }) => !new RegExp(`\\b${name}\\b`).test(reference)).map((n) => n.name)).toEqual([])

  const dir = 'tests/out/samples'
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  const code = samples.filter((s) => !s.startsWith('#'))
  await Promise.all(code.map((s, i) => {
    const has = (n: string) => new RegExp(`(class|const|type|interface|function\\*?|import .*) \\{?.*\\b${n}\\b`).test(s) && new RegExp(`(class|const|type|interface) ${n}\\b|import .*\\b${n}\\b`).test(s)
    const rest = names.filter(({ name }) => !has(name)).map(({ name, type }) => (type ? 'type ' : '') + name)
    return writeFile(`${dir}/sample${i}.ts`, `import { ${rest.join(', ')} } from 'glyde'\n${has('scene') ? '' : 'declare const scene: Scene\n'}${has('physics') ? '' : 'declare const physics: Physics\n'}${s}\nexport {}\n`)
  }))
  const config = JSON.parse(await Bun.file('tsconfig.json').text())
  await writeFile(`${dir}/tsconfig.json`, JSON.stringify({ compilerOptions: { ...config.compilerOptions, baseUrl: undefined, paths: { glyde: ['../../../packages/glyde/src/index.ts'], 'glyde/web': ['../../../packages/glyde/src/web/index.ts'], 'glyde/config': ['../../../packages/glyde/src/config.ts'] }, typeRoots: ['../../../node_modules/@types', '../../../node_modules'] }, include: ['*.ts', '../../../packages/glyde/files.d.ts'] }))
  const check = Bun.spawnSync(['bunx', 'tsc', '-p', dir])
  expect(check.stdout.toString()).toBe('')

  // Shaders in them have to compile as well.
  let shaders = 0
  for (const s of code.filter((s) => s.includes('shader('))) {
    const imports = "import { blue, clamp, fract, green, hash, mix, red, rgb, shader, smoothstep } from 'glyde'\n"
    await new ShaderCompiler().transform(`${import.meta.dir}/sample.ts`, imports + s, async (wgsl) => { shaders++; await toNative(wgsl); return '{}' })
  }
  expect(shaders).toBe(4)
}, 30_000)
