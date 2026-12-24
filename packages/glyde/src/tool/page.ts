// Starts the splash scene of a game while building, to write its interface into
// the page. The game runs in a process of its own:
// it may be slow, print things or fail, and none of that may stop a build.

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'

/** What a page needs to know about a splash scene. */
export interface First { ground: `#${string}`; /** The interface, if it is marked with `@web`. */ html: string | null; notes: string }
/** What `play.ts` finds out. */
export interface Played { ground: `#${string}`; html: string | null; missing: string[]; fonts: { name: string; file: string }[] }

/** Images up to this size go into the page. Others would delay it, so they load beside it. */
const INLINE = 48 * 1024
const PATIENCE = 10_000

/** Size of a PNG, JPEG or WebP, without decoding it. */
export function imageSize(bytes: Uint8Array): { width: number; height: number } {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const text = (at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length))
  if (text(1, 3) === 'PNG') return { width: v.getUint32(16), height: v.getUint32(20) }
  if (text(0, 4) === 'RIFF' && text(8, 4) === 'WEBP') {
    const kind = text(12, 4)
    if (kind === 'VP8X') return { width: 1 + (v.getUint32(24, true) & 0xffffff), height: 1 + (v.getUint32(26, true) >>> 8) }
    if (kind === 'VP8L') { const b = v.getUint32(21, true); return { width: 1 + (b & 0x3fff), height: 1 + ((b >>> 14) & 0x3fff) } }
    return { width: v.getUint16(26, true) & 0x3fff, height: v.getUint16(28, true) & 0x3fff }
  }
  if (v.getUint16(0) === 0xffd8) {
    for (let at = 2; at + 9 < bytes.length; at += 2 + v.getUint16(at + 2)) {
      const marker = bytes[at + 1]
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { width: v.getUint16(at + 7), height: v.getUint16(at + 5) }
    }
  }
  throw new Error('An image is neither PNG, JPEG nor WebP')
}

/** `bundle` builds what the source says, with the game around it. */
export async function firstOf(bundle: (source: string) => Promise<Map<string, Blob>>, main: string): Promise<First> {
  const folder = await mkdtemp(join(tmpdir(), 'glyde-splash-'))
  try {
    const files = await bundle(`import { play } from ${JSON.stringify(resolve(import.meta.dir, 'play.ts'))}\nplay(() => import(${JSON.stringify(main)}))\n`)
    for (const [name, blob] of files) await Bun.write(join(folder, name), blob)
    const child = Bun.spawn([process.execPath, join(folder, 'game.js'), join(folder, 'result.json')], { cwd: folder, stdout: 'ignore', stderr: 'pipe', timeout: PATIENCE, env: { ...process.env, BUN_BE_BUN: '1' } })
    const [said] = await Promise.all([new Response(child.stderr).text(), child.exited])
    const result = Bun.file(join(folder, 'result.json'))
    if (!await result.exists()) throw new Error(child.signalCode ? 'it takes too long' : said.match(/^\s*(?:\w*[Ee]rror: )(.+)$/m)?.[1] ?? 'it stopped')
    const { ground, html, missing, fonts } = await result.json() as Played
    if (html === null) return { ground, html, notes: '' }

    // Each is written once, however often it is used.
    const images = new Map<string, string>()
    let text = html
    for (const [name, blob] of files) {
      if (!text.includes(`url(glyde:${name})`)) continue
      const type = name.endsWith('png') ? 'png' : name.endsWith('webp') ? 'webp' : 'jpeg'
      images.set(`--i${images.size}`, blob.size <= INLINE ? `data:image/${type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}` : `./${name}`)
      text = text.replaceAll(`url(glyde:${name})`, `var(--i${images.size - 1})`)
    }
    const faces = await Promise.all(fonts.map(async ({ name, file }) => {
      const blob = files.get(file)!
      return `@font-face { font-family: "${name}"; src: url(${blob.size <= INLINE ? `data:font/ttf;base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}` : `./${file}`}); }`
    }))
    if (faces.length) text = `<style>${faces.join('\n')}</style>${text}`
    if (images.size) text = `<style>#glyde-splash { ${[...images].map(([name, url]) => `${name}: url(${url});`).join(' ')} }</style>${text}`
    return { ground, html: text, notes: `splash ${(text.length / 1024).toFixed(1)} kB in the page${missing.length ? `, without ${missing.join(' and ')}` : ''}` }
  } finally { await rm(folder, { recursive: true, force: true }) }
}
