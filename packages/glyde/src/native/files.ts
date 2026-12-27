import type { FileStore } from '../core/files'
import { HOME, list, read, remove, write } from './os'

const FOLDER = `${HOME}/files`
const place = (name: string) => `${FOLDER}/${name}`

export const nativeFiles: FileStore = {
  read: (name) => read(place(name)),
  write: (name, bytes) => write(place(name), bytes),
  remove: (name) => remove(place(name)),
  // What ends in ~ is half written.
  list: async () => (await list(FOLDER)).filter((f) => !f.name.endsWith('~')),
}
