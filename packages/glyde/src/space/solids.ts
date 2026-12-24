import type { Mesh } from './mesh'

/** Words for each thing: three rows of a matrix, its color, and how much it shines by itself. */
export const SOLID_STRIDE = 14
/** Numbers for the whole picture, as `Space` in `wgsl.ts` has them. */
export const SPACE_SIZE = 184
export const LAMPS = 16
/** Side of the picture that the sun sees. */
export const SHADOW = 2048

/** What a renderer needs to draw meshes: numbers for all, and then which mesh is drawn for which of the things. */
export class Solids {
  readonly space = new Float32Array(SPACE_SIZE)
  things = new Float32Array(256 * SOLID_STRIDE)
  words = new Uint32Array(this.things.buffer)
  count = 0
  batches: { mesh: Mesh; start: number; count: number; /** Does it keep the sun away from others? */ casts: boolean }[] = []
  clear(): void { this.count = 0; this.batches.length = 0 }
  /** Where the next thing goes. */
  next(): number {
    const at = this.count++ * SOLID_STRIDE
    if (at + SOLID_STRIDE > this.things.length) {
      const old = this.words
      this.things = new Float32Array(this.things.length * 2)
      this.words = new Uint32Array(this.things.buffer)
      this.words.set(old)
    }
    return at
  }
}
