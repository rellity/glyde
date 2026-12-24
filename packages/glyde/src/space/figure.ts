import type { Motion } from '../components'
import { platform } from '../platform'
import { Mesh, Picture } from './mesh'
import { readGlb, type Skin } from './glb'
import type { Channel } from './skeleton'

/**
 * What importing a .glb file gives: a model that was made in Blender or somewhere else. Put it into the `assets` of the scene, and its `mesh` into a `Model`.
 * `Animated.with({ clip: robot.clips.Walking })` plays what is in the file. It looks to where +Z of the file is, which is what other engines expect too.
 */
export class Figure {
  /** Empty until it is loaded. */
  readonly mesh = Mesh.empty()
  /** By their names in the file. Another clip starts softly, see `fade` of Animated. */
  readonly clips: Readonly<Record<string, Motion>>
  private loading: Promise<void> | null = null

  constructor(readonly name: string, readonly url: string, private height: number, clips: Record<string, number>) {
    const motions = Object.fromEntries(Object.entries(clips).map(([n, seconds]) => [n, new Clip3(n, seconds, true)]))
    this.clips = new Proxy(motions, {
      // TypeScript cannot look into the file, so a wrong name has to be found here.
      get(from, n) {
        if (typeof n === 'symbol' || n in from) return from[n as string]
        const names = Object.keys(from)
        throw new Error(`${name} has no animation "${n}". ${names.length ? `It has: ${names.join(', ')}` : 'It has none at all'}.`)
      },
    })
  }

  /** Makes it this high, in the units of the world. Files count in meters, so without this most models are tiny. */
  tall(height: number): this {
    this.size = height / (this.height || 1)
    if (this.mesh.triangles.length) this.fit()
    return this
  }
  private size = 1
  private fitted = 1
  private fit(): void {
    const { mesh, size, fitted } = this, k = size / fitted
    if (k === 1) return
    this.fitted = size
    mesh.resize(k)
  }

  load(): Promise<void> {
    return (this.loading ??= this.fetch().catch((error) => {
      this.loading = null // so that it can be tried again
      throw error
    }))
  }
  private async fetch(): Promise<void> {
    const p = platform(), bytes = await p.bytes(this.url)
    await this.fill(bytes, async (image) => p.image(image))
  }

  /** For tests, which have no platform. */
  async fill(bytes: Uint8Array, draw: (image: Uint8Array<ArrayBuffer>) => Promise<{ width: number; height: number; pixels: Uint8ClampedArray<ArrayBuffer> }>): Promise<void> {
    const glb = readGlb(bytes)
    const drawn = new Map<number, ReturnType<typeof draw>>(), worn = new Map<string, Promise<Picture>>()
    const wear = (s: Skin) => {
      const key = `${s.image},${s.cut},${s.crisp}`
      let made = worn.get(key)
      if (!made) {
        if (!drawn.has(s.image)) drawn.set(s.image, draw(glb.images[s.image]))
        worn.set(key, (made = drawn.get(s.image)!.then(({ width, height, pixels }) => new Picture(width, height, cut(pixels, s.cut), s.crisp))))
      }
      return made
    }
    const parts = await Promise.all(glb.parts.map(async ({ skin, ...p }) => ({ ...p, picture: skin && await wear(skin) })))
    for (const { name, channels } of glb.clips) { const c = Object.getOwnPropertyDescriptor(this.clips, name)?.value as Clip3 | undefined; if (c) c.channels = channels }
    this.mesh.fill(glb.corners, glb.triangles, parts, glb.skeleton, glb.radius)
    this.fitted = 1
    this.fit()
  }
}

class Clip3 implements Motion {
  private keys: readonly Channel[] | null = null
  private other: Clip3 | null = null
  constructor(readonly name: string, readonly seconds: number, readonly loop: boolean) {}
  get channels(): readonly Channel[] | null { return this.keys }
  set channels(c) { this.keys = c; if (this.other) this.other.keys = c }
  get once(): Motion {
    if (!this.loop) return this
    if (!this.other) { this.other = new Clip3(this.name, this.seconds, false); this.other.keys = this.keys }
    return this.other
  }
}

/** Pictures are premultiplied, which is wrong for those whose alpha means nothing. */
function cut(pixels: Uint8ClampedArray<ArrayBuffer>, limit: number): Uint8ClampedArray<ArrayBuffer> {
  if (limit === 0) return pixels
  const out = pixels.slice()
  for (let i = 0; i < out.length; i += 4) {
    const a = out[i + 3]
    if (a === 255) continue
    if (limit > 0 && a < limit * 255) { out.fill(0, i, i + 4); continue }
    if (a) for (let k = 0; k < 3; k++) out[i + k] = out[i + k] * 255 / a
    out[i + 3] = 255
  }
  return out
}

/** Called by the code that the build writes for such a file. */
export const figure = (name: string, url: string, height: number, clips: Record<string, number>): Figure => new Figure(name, url, height, clips)
