import { expect, test } from 'bun:test'
import { PLAIN } from '../packages/glyde/src/gpu/wgsl'
import { oneProgram } from '../packages/glyde/src/native/spirv'
import { fromBase64 } from '../packages/glyde/src/native/os'
import { toNative } from '../packages/glyde/src/tool/build'

const ENTRY = 15, FUNCTION = 54, TYPE_IMAGE = 25, TYPE_SAMPLED_IMAGE = 27, POINTER = 32, VARIABLE = 59
const read = (file: Uint8Array) => {
  const w = new Uint32Array(file.slice().buffer), all: { op: number; rest: number[] }[] = []
  for (let at = 5; at < w.length; at += w[at] >>> 16) all.push({ op: w[at] & 0xffff, rest: [...w.subarray(at + 1, at + (w[at] >>> 16))] })
  return { bound: w[3], all, of: (op: number) => all.filter((i) => i.op === op) }
}

test('phones get one program at a time, with textures and samplers as one', async () => {
  const [corners, pixels] = (await toNative(PLAIN)).spirv.map(fromBase64)
  expect(read(pixels).of(ENTRY).length).toBeGreaterThan(1)
  for (const [file, entry, textures] of [[corners, 'gl_vertex', 0], [corners, 'gl_bend', 0], [pixels, 'gl_fragment', 2], [pixels, 'gl_mesh_masked', 2], [pixels, 'gl_fragment_masked', 3]] as const) {
    const made = read(oneProgram(file, entry))
    expect(made.of(ENTRY).length).toBe(1)
    expect(made.of(FUNCTION).length).toBeLessThan(read(file).of(FUNCTION).length)
    // No variable is a texture alone, which the driver of SDL's binding would have to forgive.
    const kinds = new Map(made.of(POINTER).map((p) => [p.rest[0], p.rest[2]])), alone = new Set(made.of(TYPE_IMAGE).map((t) => t.rest[0])), both = new Set(made.of(TYPE_SAMPLED_IMAGE).map((t) => t.rest[0]))
    const given = made.of(VARIABLE).map((v) => kinds.get(v.rest[0])!)
    expect(given.filter((k) => alone.has(k))).toEqual([])
    expect(given.filter((k) => both.has(k)).length).toBe(textures)
  }
  expect(() => oneProgram(pixels, 'nothing')).toThrow('no program nothing')
})
