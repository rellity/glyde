// The fonts of this computer. SDL draws letters from files, but games ask for names.

import { closeSync, existsSync, openSync, readdirSync, readSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { facesOf } from './ttf'

/** A font in a file, and which one of those in it. */
export interface FontFile { path: string; face: number; weight: number }
interface Known extends FontFile { names: string[] }

const windows = process.platform === 'win32'
const WINDOWS = join(process.env.SystemRoot ?? 'C:/Windows', 'Fonts')
const FOLDERS = windows ? [WINDOWS, join(process.env.LOCALAPPDATA ?? '', 'Microsoft/Windows/Fonts')]
  : process.platform === 'darwin' ? ['/System/Library/Fonts', '/Library/Fonts', join(homedir(), 'Library/Fonts')]
  : ['/usr/share/fonts', '/usr/local/share/fonts', join(homedir(), '.local/share/fonts'), join(homedir(), '.fonts')]

/** The first of these that there is. */
const GENERAL: Record<string, string[]> = {
  sans: ['Segoe UI', 'Helvetica Neue', 'Inter', 'Noto Sans', 'Tahoma', 'Arial', 'Liberation Sans', 'DejaVu Sans'],
  serif: ['Georgia', 'Noto Serif', 'Times New Roman', 'Liberation Serif', 'DejaVu Serif'],
  monospace: ['Consolas', 'Menlo', 'Courier New', 'Liberation Mono', 'DejaVu Sans Mono'],
}
GENERAL['system-ui'] = GENERAL['sans-serif'] = GENERAL.sans
/** Where to look for letters that a font does not have: signs, emoji, and the languages of Asia. */
const OTHERS = ['Segoe UI Symbol', 'Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', 'Microsoft YaHei', 'Yu Gothic', 'Malgun Gothic', 'Nirmala UI', 'Leelawadee UI', 'PingFang SC', 'Hiragino Sans', 'Noto Sans CJK JP', 'DejaVu Sans', 'Tahoma', 'Arial']

/** Those that nearly every game on Windows needs, so that it does not have to look through the whole folder first. */
const USUAL: [name: string, file: string, weight: number][] = [
  ['Segoe UI', 'segoeui.ttf', 400], ['Segoe UI', 'segoeuib.ttf', 700], ['Segoe UI', 'seguisb.ttf', 600], ['Segoe UI', 'segoeuil.ttf', 300], ['Segoe UI', 'seguibl.ttf', 900],
  ['Georgia', 'georgia.ttf', 400], ['Georgia', 'georgiab.ttf', 700], ['Consolas', 'consola.ttf', 400], ['Consolas', 'consolab.ttf', 700],
]
const usual: Known[] = !windows ? [] : USUAL.map(([name, file, weight]) => ({ names: [name], path: join(WINDOWS, file), face: 0, weight })).filter((f) => existsSync(f.path))

let all: Known[] | null = null
/** Every font there is. Only their names are read. */
function look(): Known[] {
  if (all) return all
  all = []
  const visit = (folder: string) => {
    let entries
    try { entries = readdirSync(folder, { withFileTypes: true }) } catch { return }
    for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const path = join(folder, e.name)
      if (e.isDirectory()) visit(path)
      else if (/\.(ttf|otf|ttc)$/i.test(e.name)) {
        let file = -1
        try {
          file = openSync(path, 'r')
          const faces = facesOf((at, length) => { const b = new Uint8Array(length); return b.subarray(0, readSync(file, b, 0, length, at)) })
          faces.forEach(({ family, group, weight, italic }, face) => { if (!italic) all!.push({ names: [family.toLowerCase(), group.toLowerCase()], path, face, weight }) })
        } catch { /* A broken file is as good as none. */ } finally { if (file >= 0) closeSync(file) }
      }
    }
  }
  for (const f of FOLDERS) visit(f)
  // On a Steam Deck and other Linux computers, Windows games run without fonts of Windows.
  if (windows && !all.length) visit('Z:/usr/share/fonts')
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

export const otherFonts = (weight: number): FontFile[] => OTHERS.map((n) => named(n, weight)).filter((f) => f !== null)
