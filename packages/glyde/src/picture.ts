import { rgb, type Color } from './core/color'
import { Sheet } from './gpu/sheet'
import { platform, type Pixels } from './platform'

/** A screenshot, or a copy of what is on a Canvas. */
export class Picture {
  readonly width: number
  readonly height: number
  constructor(private data: Pixels) { this.width = data.width; this.height = data.height }

  /** The color of one pixel. */
  get(x: number, y: number): Color {
    const at = (Math.floor(y) * this.width + Math.floor(x)) * 4, { pixels: p } = this.data
    if (x < 0 || y < 0 || x >= this.width || y >= this.height || !p[at + 3]) return 0
    const k = 255 / p[at + 3]
    return rgb(p[at] * k, p[at + 1] * k, p[at + 2] * k, p[at + 3] / 255)
  }
  /** To show it in the game, for example next to a saved one. */
  sheet(): Sheet {
    const sheet = Sheet.empty(this.width, this.height, { smooth: true })
    sheet.pixels!.set(this.data.pixels)
    return sheet
  }
  /** The bytes of a PNG file. */
  png(): Promise<Uint8Array<ArrayBuffer>> { return platform().png(this.data) }
  /** Gives it to the player as a file: among the downloads in a browser, among their pictures on Windows and Android. Returns where it is, if that is known. */
  async save(name: string): Promise<string | null> {
    return platform().save(`${name.replace(/[^\p{L}\p{N} ._-]+/gu, '').trim() || 'picture'}.png`, await this.png(), 'image/png')
  }
}
