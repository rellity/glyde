// Small .glb files for tests. `bun tests/glb.ts` writes the one that tests/space.mjs looks at.
import { packGlb } from '../packages/glyde/src/tool/glb'
import { writePng } from '../packages/glyde/src/tool/aseprite'

/** Red and green, and below blue and nothing. */
export const PICTURE = writePng(2, 2, Uint8Array.from([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 0, 0, 0, 0]))

/** A sign, 2 wide and 2 high, that looks to +Z. In a second its clip lifts it by 2. `change` may break it. */
export function sign({ image = PICTURE, type = 'image/png', change = () => {} }: { image?: Uint8Array; type?: string; change?: (json: any) => void } = {}): Uint8Array {
  const parts: Buffer[] = [], views: object[] = []
  let end = 0
  const add = (data: Uint8Array | Float32Array | Uint16Array) => {
    const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength), full = Buffer.concat([b, Buffer.alloc(-b.length & 3)])
    parts.push(full); views.push({ buffer: 0, byteOffset: end, byteLength: b.length }); end += full.length
    return views.length - 1
  }
  const accessors = [
    { bufferView: add(Float32Array.from([-1, 0, 0, 1, 0, 0, 1, 2, 0, -1, 2, 0])), componentType: 5126, count: 4, type: 'VEC3' },
    { bufferView: add(Float32Array.from([0, 1, 1, 1, 1, 0, 0, 0])), componentType: 5126, count: 4, type: 'VEC2' },
    { bufferView: add(Uint16Array.from([0, 1, 2, 0, 2, 3])), componentType: 5123, count: 6, type: 'SCALAR' },
    { bufferView: add(Float32Array.from([0, 1])), componentType: 5126, count: 2, type: 'SCALAR' },
    { bufferView: add(Float32Array.from([0, 0, 0, 0, 2, 0])), componentType: 5126, count: 2, type: 'VEC3' },
  ]
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'Sign', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } }, alphaMode: 'MASK' }],
    textures: [{ source: 0, sampler: 0 }], samplers: [{ magFilter: 9728 }], images: [{ bufferView: add(image), mimeType: type }],
    animations: [{ name: 'Rise', samplers: [{ input: 3, output: 4 }], channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }] }],
    accessors, bufferViews: views, buffers: [{ byteLength: end }],
  }
  change(json)
  return packGlb(json, Buffer.concat(parts))
}
if (import.meta.main) await Bun.write(new URL('./space/src/sign.glb', import.meta.url), sign())
