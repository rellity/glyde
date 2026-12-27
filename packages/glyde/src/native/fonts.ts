// The fonts of this computer. SDL draws letters from files, but games ask for names.

import { FONTS, look as inside, MORE_FONTS, readParts, sizeOf, USUAL_FONTS } from './os'
import { facesOf } from './ttf'

/** A font in a file, and which one of those in it. */
export interface FontFile { path: string; face: number; weight: number }
interface Known extends FontFile { names: string[] }

/** The first of these that there is. */
const GENERAL: Record<string, string[]> = {
  sans: ['Segoe UI', 'Helvetica Neue', 'Inter', 'Noto Sans', 'Roboto', 'Tahoma', 'Arial', 'Liberation Sans', 'DejaVu Sans'],
  serif: ['Georgia', 'Noto Serif', 'Times New Roman', 'Liberation Serif', 'DejaVu Serif'],
  monospace: ['Consolas', 'Menlo', 'Courier New', 'Liberation Mono', 'Droid Sans Mono', 'DejaVu Sans Mono'],
}
GENERAL['system-ui'] = GENERAL['sans-serif'] = GENERAL.sans
/** Where to look for letters that a font does not have: signs, emoji, and other languages. */
const EMOJI = ['Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', 'Noto Color Emoji Flags']
const OTHERS = ['Segoe UI Symbol', ...EMOJI, 'Noto Sans Symbols', 'Noto Sans Symbols2', 'Microsoft YaHei', 'Yu Gothic', 'Malgun Gothic', 'Nirmala UI', 'Leelawadee UI', 'PingFang SC', 'Hiragino Sans', 'Noto Sans CJK JP', 'DejaVu Sans', 'Tahoma', 'Arial',
  'Noto Naskh Arabic', ...['Hebrew', 'Thai', 'Devanagari', 'Bengali', 'Tamil', 'Telugu', 'Gujarati', 'Gurmukhi', 'Kannada', 'Malayalam', 'Sinhala', 'Khmer', 'Lao', 'Myanmar', 'Georgian', 'Armenian', 'Ethiopic'].map((s) => `Noto Sans ${s}`)]

const usual: Known[] = USUAL_FONTS.filter(([, path]) => sizeOf(path) !== null).flatMap(([name, path, weight]) => {
  const one = { names: [name], path, face: 0, weight }
  // The other weights, if the file has them as well.
  try { return [one, ...readParts(path, facesOf).filter((f) => f.face > 0xffff).map((f) => ({ ...one, face: f.face, weight: f.weight }))] } catch { return [one] }
})

let all: Known[] | null = null
/** Every font there is. Only their names are read. */
function look(): Known[] {
  if (all) return all
  all = []
  const visit = (folder: string) => {
    for (const e of inside(folder).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const path = `${folder}/${e.name}`
      if (e.folder) visit(path)
      else if (/\.(ttf|otf|ttc)$/i.test(e.name)) {
        try {
          readParts(path, facesOf).forEach(({ family, group, weight, italic, face }) => { if (!italic) all!.push({ names: [family.toLowerCase(), group.toLowerCase()], path, face, weight }) })
        } catch { /* A broken file is as good as none. */ }
      }
    }
  }
  for (const f of FONTS) visit(f)
  if (!all.length) for (const f of MORE_FONTS) visit(f)
  return all
}

/** The one that is closest to the weight. */
function closest(from: Known[], name: string, weight: number): FontFile | null {
  let best: Known | null = null
  for (const f of from) if (f.names.includes(name) && (!best || Math.abs(f.weight - weight) < Math.abs(best.weight - weight))) best = f
  return best
}
const named = (name: string, weight: number): FontFile | null => closest(usual, name, weight) ?? closest(look(), name.toLowerCase(), weight)

/** A font by the `family` of CSS. If this computer has none of them, it is another one. */
export function findFont(css: string, weight: number): FontFile {
  const wanted = css.split(',').map((n) => n.trim().replace(/^["']|["']$/g, ''))
  for (const name of [...wanted, 'sans']) for (const n of GENERAL[name] ?? [name]) {
    const found = named(n, weight)
    if (found) return found
  }
  const any = look()[0]
  if (!any) throw new Error('This computer has no fonts. Give the game one of its own, with `font()`.')
  return any
}

/** With `colorful` those with emoji come first. Others may have the same signs in black and white. */
export const otherFonts = (weight: number, colorful: boolean): FontFile[] => (colorful ? [...EMOJI, ...OTHERS] : OTHERS).map((n) => named(n, weight)).filter((f) => f !== null)
