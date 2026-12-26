import { describe, expect, test } from 'bun:test'
import { hash, noise, smoothstep } from 'glyde'
import { toNative } from '../packages/glyde/src/tool/build'
import { ShaderCompiler } from '../packages/glyde/src/tool/shader'

const PATH = `${import.meta.dir}/shaders/src/sample.ts`
/** The WGSL of one shader. */
async function compile(source: string, path = PATH): Promise<string> {
  let wgsl = ''
  const imports = "import { alpha, box, clamp, mix, rgb, shader } from 'glyde'\n"
  await new ShaderCompiler().transform(path, imports + source, async (code) => { wgsl = code; return 'null' })
  return wgsl
}
const shaderOf = (body: string) => compile(`shader((p) => { ${body} })`)

describe('shaders', () => {
  test('become programs that both platforms accept', async () => {
    const wgsl = await compile(`import { tone } from './helpers'
      const size: number = 4 as number
      export const a = shader(({ x, time: t }) => { let c = tone(x * size); if (x > 0.5) { c = mix(c, '#fff', t) } return c })`)
    expect(wgsl).toContain('fn paint(gl_input: Paint) -> vec4f')
    expect((await toNative(wgsl)).hlsl[1]).toContain('gl_fragment')
  })
  test('of a scene can read the picture', async () => {
    const wgsl = await compile("import { red } from 'glyde'\nconst half = 0.5\nshader(({ x, screen: seen }) => { const at = (u: number) => red(seen(u, half)); return rgb(at(x), 0, 0) })")
    expect(wgsl).toContain('gl_screen(')
    expect((await toNative(wgsl)).hlsl[1]).toContain('gl_screen(')
  })
  test('keep the rest of the file as it was', async () => {
    const source = "import { shader as fill } from 'glyde'\nexport const a = fill((p) => p.color), b = 'fill'\n"
    expect(await new ShaderCompiler().transform(PATH, source, async () => '{}')).toBe(source.replace('p.color)', 'p.color, {})'))
    expect(await new ShaderCompiler().transform(PATH, "const shader = (x: number) => x; shader(1)", async () => '{}')).toBeNull()
    expect(await new ShaderCompiler().transform(PATH, "import { shader } from './mine'; shader(1)", async () => '{}')).toBeNull()
  })
  test('make one version of a function for each set of types', async () => {
    const wgsl = await compile("const same = (v: any) => v\nshader((p) => mix(same('#fff'), same('#000'), same(p.x) + same(p.y)))")
    expect(wgsl.match(/fn same_/g)!.length).toBe(2)
  })
  test('explain mistakes, with the line', async () => {
    const cases: [string, string][] = [
      ['return p.x', 'has to return a color'],
      ['return p.screen', 'Call it'],
      ['const { screen } = p; return screen', 'Call it'],
      ['return p.screen(1)', 'takes 2 numbers'],
      ['return nope', 'cannot see `nope`'],
      ['return p.z', 'There is no `z`'],
      ['return p.color * 2', 'Colors are combined with `mix`'],
      ["if (p.x > 0.5) return '#fff'", 'without returning'],
      ['return rgb(Math.random(), 0, 0)', 'Use `hash(x, y)`'],
      ['const f = (n: number): number => f(n - 1); return rgb(f(1), 0, 0)', 'cannot call themselves'],
      ['let n = 0; const f = () => { n = 1; return 1 }; return rgb(f(), n, 0)', 'cannot change `n` outside'],
      ['const list = [1, 2]; return p.color', 'no lists'],
      ['return mix(1, 2, 0.5)', 'there is `lerp`'],
      ["return p.x > 0 ? '#fff' : 1", 'One side is a color'],
      ["return 'red'", 'has to be a color'],
      ['box({}); return p.color', 'does nothing'],
      ['return box(1)', '`box` of glyde'],
      ["let a = 1; a = '#fff'; return p.color", '`a` is a number'],
    ]
    for (const [body, message] of cases) await expect(shaderOf(body), body).rejects.toThrow(message)
    await expect(compile('let speed = 1\nshader((p) => rgb(speed, 0, 0))')).rejects.toThrow('sample.ts:3: `speed` can change')
    await expect(compile("import { x } from 'other'\nshader((p) => rgb(x, 0, 0))")).rejects.toThrow("not from 'other'")
  })
  test('hash and noise are even, and always the same', () => {
    let sum = 0
    for (let i = 0; i < 10_000; i++) { const h = hash(i % 100 - 50, Math.floor(i / 100)); expect(h >= 0 && h < 1).toBe(true); sum += h }
    expect(sum / 10_000).toBeCloseTo(0.5, 1)
    expect(noise(3, 4)).toBe(hash(3, 4))
    expect(Math.abs(noise(2.999, 1) - noise(3.001, 1))).toBeLessThan(0.01)
    expect(smoothstep(1, 0, 0.25)).toBeCloseTo(1 - smoothstep(0, 1, 0.25))
  })
})
