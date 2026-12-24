import { platform } from './platform'

/** What is used for letters that a font does not have. */
const OTHERS = 'system-ui, sans-serif'

/**
 * A font from a file: `new Font(titleTtf)`. Put it into the `assets` of a scene,
 * and use it as the `font` of a style or Label. It has one weight, that of the file.
 */
export class Font {
  /** Like a font family in CSS. The same file always gets the same one. */
  readonly family: string
  readonly name: string
  private loading: Promise<void> | null = null

  constructor(readonly url: string) {
    this.name = `glyde-${url.split(/[\\/]/).pop()!.replace(/\.\w+$/, '').replace(/[^\w-]/g, '-')}`
    this.family = `"${this.name}", ${OTHERS}`
  }

  load(): Promise<void> {
    return (this.loading ??= platform().font(this.url, this.name).catch((error) => {
      this.loading = null // so that it can be tried again
      throw error
    }))
  }
}

/** Its file decides how heavy a font is, so all platforms ask for the usual weight. */
export const FILE_WEIGHT = 400
/** Family and weight of a style, with those around it for what it does not say. */
export function faceOf(font: Font | string | null | undefined, weight: number | undefined, from: { family: string; weight: number }): { family: string; weight: number } {
  if (font instanceof Font) return { family: font.family, weight: FILE_WEIGHT }
  const family = font ?? from.family
  return { family, weight: family.startsWith('"glyde-') ? FILE_WEIGHT : weight ?? from.weight }
}
