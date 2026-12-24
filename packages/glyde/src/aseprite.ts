import { Sheet, type Clip } from './gpu/sheet'

/** What importing a file of Aseprite gives. */
export interface Aseprite {
  /** All frames, for `assets` and `Sprite`. */
  sheet: Sheet
  /** By the names of the tags in the file. */
  clips: Readonly<Record<string, Clip>>
  /** The whole animation. */
  all: Clip
}

/** Called by the code that the build writes for such a file. */
export function aseprite(file: string, url: string, frameWidth: number, frameHeight: number, all: Clip, clips: Record<string, Clip>): Aseprite {
  return {
    sheet: new Sheet(url, { frameWidth, frameHeight }), all,
    // TypeScript cannot look into the file, so a wrong name has to be found here.
    clips: new Proxy(clips, {
      get(from, name) {
        if (typeof name === 'symbol' || name in from) return from[name as string]
        const names = Object.keys(from)
        throw new Error(`${file} has no tag "${name}". ${names.length ? `It has: ${names.join(', ')}` : 'It has none at all'}.`)
      },
    }),
  }
}
