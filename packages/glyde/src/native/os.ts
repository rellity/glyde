// All that a game takes from the program it runs in, which is Bun: files, and a few facts. On Android that program is Hermes, and the tool
// that builds the game puts `os.hermes.ts` in the place of this file. Both have to export the same.

import { closeSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { availableParallelism, homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import type { Threads } from '../core/background'
import type { FileInfo } from '../core/files'
import type { Pixels } from '../platform'
import { readPng, writePng } from './png'
import { system, type System } from './system'

const windows = process.platform === 'win32', mac = process.platform === 'darwin'
const missing = (error: unknown) => (error as { code?: string }).code === 'ENOENT'

/** Where everything is that outlives a game. */
export const HOME = join(windows ? process.env.APPDATA ?? '.' : mac ? join(homedir(), 'Library/Application Support') : process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'glyde')

const WINDOWS = join(process.env.SystemRoot ?? 'C:/Windows', 'Fonts')
/** Folders with fonts, and where else to look if there is nothing in them. */
export const FONTS = windows ? [WINDOWS, join(process.env.LOCALAPPDATA ?? '', 'Microsoft/Windows/Fonts')]
  : mac ? ['/System/Library/Fonts', '/Library/Fonts', join(homedir(), 'Library/Fonts')]
  : ['/usr/share/fonts', '/usr/local/share/fonts', join(homedir(), '.local/share/fonts'), join(homedir(), '.fonts')]
// On a Steam Deck and other Linux computers, Windows games run without fonts of Windows.
export const MORE_FONTS = windows ? ['Z:/usr/share/fonts'] : []
/** Those that nearly every game needs, so that it does not have to look through the whole folder first. */
export const USUAL_FONTS: [name: string, path: string, weight: number][] = !windows ? [] : ([
  ['Segoe UI', 'segoeui.ttf', 400], ['Segoe UI', 'segoeuib.ttf', 700], ['Segoe UI', 'seguisb.ttf', 600], ['Segoe UI', 'segoeuil.ttf', 300], ['Segoe UI', 'seguibl.ttf', 900],
  ['Georgia', 'georgia.ttf', 400], ['Georgia', 'georgiab.ttf', 700], ['Consolas', 'consola.ttf', 400], ['Consolas', 'consolab.ttf', 700],
] as [string, string, number][]).map(([name, file, weight]) => [name, join(WINDOWS, file), weight])

/** A variable of the environment, for whoever develops. */
export const setting = (name: 'GLYDE_GPU' | 'GLYDE_GPU_CHECKS'): string | undefined => process.env[name]

/** One that belongs to the game. */
export const load = async (path: string): Promise<Uint8Array<ArrayBuffer>> => new Uint8Array(await Bun.file(path).arrayBuffer())
/** Null if there is no such file. */
export async function read(path: string): Promise<Uint8Array<ArrayBuffer> | null> {
  try { return new Uint8Array(await readFile(path)) } catch (error) { if (missing(error)) return null; throw error }
}
// Written next to it first, so that a crash cannot leave half a file. No name of a game can have the ~.
export async function write(path: string, bytes: Uint8Array): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(`${path}~`, bytes)
  await rename(`${path}~`, path)
}
export const remove = (path: string): Promise<void> => rm(path, { force: true })
/** All in a folder and in those inside of it, with names from there. */
export async function list(folder: string): Promise<FileInfo[]> {
  const all: FileInfo[] = []
  // By hand: asked for everything at once, Bun on Windows leaves out what is deeper than two folders.
  const look = async (inside: string): Promise<void> => {
    for (const entry of await readdir(join(folder, inside), { withFileTypes: true })) {
      const name = inside ? `${inside}/${entry.name}` : entry.name
      if (entry.isDirectory()) await look(name)
      else { const { size, mtimeMs } = await stat(join(folder, name)); all.push({ name, size, changed: mtimeMs }) }
    }
  }
  try { await look('') } catch (error) { if (!missing(error)) throw error }
  return all
}

// At once, for what cannot wait.
export function readText(path: string): string | null {
  try { return readFileSync(path, 'utf8') } catch (error) { if (missing(error)) return null; throw error }
}
export function writeText(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(`${path}~`, text)
  renameSync(`${path}~`, path)
}
/** What is in a folder, and nothing if there is no such folder. */
export function look(folder: string): { name: string; folder: boolean }[] {
  try { return readdirSync(folder, { withFileTypes: true }).map((e) => ({ name: e.name, folder: e.isDirectory() })) } catch { return [] }
}
/** Gives `use` a way to read parts of a file. */
export function readParts<T>(path: string, use: (part: (at: number, length: number) => Uint8Array) => T): T {
  const file = openSync(path, 'r')
  try { return use((at, length) => { const b = new Uint8Array(length); return b.subarray(0, readSync(file, b, 0, length, at)) }) } finally { closeSync(file) }
}
/** Null for what is no file. */
export function sizeOf(path: string): number | null { const s = statSync(path, { throwIfNoEntry: false }); return s?.isFile() ? s.size : null }

/** From a PNG file, premultiplied. */
export const picture: (file: Uint8Array) => Pixels = readPng
/** To a PNG file, from colors that are not premultiplied. */
export const pictureFile: (width: number, height: number, pixels: Uint8Array) => Uint8Array = writePng
export const fromBase64 = (text: string): Uint8Array => Buffer.from(text, 'base64')
/** Films are only on Windows. */
/** Phones have no windows. */
export const alwaysFull = false
export const films = true
/** What SDL_mixer reads here. WAV and OGG are read by the engine. */
export const readsAll = false

/** Says where it is then: in a folder with the name of the .exe file. */
export async function savePicture(name: string, bytes: Uint8Array): Promise<string> {
  const path = join(system().picturesFolder() || '.', basename(process.execPath).replace(/\.exe$/i, ''), name)
  await write(path, bytes)
  return path
}
export const quit = (): void => { process.exit(0) }

export const threads: Threads | null = {
  inside: !Bun.isMainThread,
  // Not `globalThis` itself: then a compiler has to keep everything that is in there.
  hear(heard) { globalThis.onmessage = heard as typeof globalThis.onmessage },
  say(message) { (globalThis.postMessage as (message: unknown) => void)(message) },
  // This file has the whole game in it.
  // Two lines, because a compiler that cannot tell what a worker runs keeps all of Bun in the program.
  start: () => (process.env.NODE_ENV === 'development' ? new Worker((globalThis as { glydeCode?: string }).glydeCode ?? import.meta.url) : new Worker(import.meta.url)),
  most: Math.max(1, Math.min(4, availableParallelism() - 1)),
}

/** The add-on. */
export function connect(): System {
  if (windows) return require('./system.win32-x64.node')
  // No other system has one in a game yet. `native/cpp/build.ts` makes it for development.
  const module = { exports: {} as System }
  process.dlopen(module, process.env.GLYDE_SYSTEM ?? join(import.meta.dir, `system.${process.platform}-${process.arch}.node`))
  return module.exports
}
