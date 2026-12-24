import type { Mesh } from './mesh'

/** Words for each thing: three rows of a matrix, its color, how much it shines by itself, and the first of its joints, or -1. */
export const SOLID_STRIDE = 15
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
  /** Three rows of a matrix for every joint of everything that moves. */
  joints = new Float32Array(256 * 12)
  jointCount = 0
  /** Takes the joints of one thing, and returns the first. */
  pose(rows: Float32Array): number {
    const at = this.jointCount, end = at * 12 + rows.length
    if (end > this.joints.length) { const old = this.joints; this.joints = new Float32Array(Math.max(end, old.length * 2)); this.joints.set(old) }
    this.joints.set(rows, at * 12)
    this.jointCount = end / 12
    return at
  }
  clear(): void { this.count = 0; this.jointCount = 0; this.batches.length = 0 }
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
