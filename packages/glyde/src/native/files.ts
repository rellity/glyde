import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { FileInfo, FileStore } from '../core/files'

/** Where everything is that outlives a game. */
export const HOME = join(process.platform === 'win32' ? process.env.APPDATA ?? '.' : process.platform === 'darwin' ? join(homedir(), 'Library/Application Support')
  : process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'glyde')
const place = (name: string) => join(HOME, 'files', name)
const missing = (error: unknown) => (error as { code?: string }).code === 'ENOENT'

export const nativeFiles: FileStore = {
  async read(name) {
    try { return new Uint8Array(await readFile(place(name))) } catch (error) { if (missing(error)) return null; throw error }
  },
  async write(name, bytes) {
    const file = place(name)
    await mkdir(dirname(file), { recursive: true })
    // Written next to it first, so that a crash cannot leave half a file. No name of a game can have the ~.
    await writeFile(`${file}~`, bytes)
    await rename(`${file}~`, file)
  },
  remove: (name) => rm(place(name), { force: true }),
  async list() {
    const all: FileInfo[] = []
    // By hand: asked for everything at once, Bun on Windows leaves out what is deeper than two folders.
    const look = async (folder: string): Promise<void> => {
      for (const entry of await readdir(place(folder), { withFileTypes: true })) {
        const name = folder ? `${folder}/${entry.name}` : entry.name
        if (entry.isDirectory()) await look(name)
        else if (!name.endsWith('~')) { const { size, mtimeMs } = await stat(place(name)); all.push({ name, size, changed: mtimeMs }) }
      }
    }
    try { await look('') } catch (error) { if (!missing(error)) throw error }
    return all
  },
}
