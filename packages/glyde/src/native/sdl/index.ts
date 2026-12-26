// SDL 3: the window, keys, mouse, gamepads, sound and clipboard of the system. Its file is inside of the game, so there is
// still only one to give away. `SDL3.dll` is the official one of release 3.4.22, and comes with its license.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CString, FFIType } from 'bun:ffi'
import { ascii, i32, library, P, read, u32, u64, VOID, type Pointer } from '../ffi'
import { HOME } from '../files'
import dll from './SDL3.dll' with { type: 'file' }

const VERSION = '3.4.22'
const { bool, f32, i16 } = FFIType

const open = () => library(fileOf(dll), {
  SDL_SetMainReady: [[], VOID], SDL_SetHint: [[P, P], bool], SDL_InitSubSystem: [[u32], bool], SDL_Quit: [[], VOID], SDL_GetError: [[], P], SDL_free: [[P], VOID],
  SDL_SetAppMetadata: [[P, P, P], bool], SDL_EnableScreenSaver: [[], bool], SDL_DisableScreenSaver: [[], bool],
  SDL_CreateWindow: [[P, i32, i32, u64], P], SDL_DestroyWindow: [[P], VOID], SDL_ShowWindow: [[P], bool], SDL_RaiseWindow: [[P], bool],
  SDL_GetWindowProperties: [[P], u32], SDL_GetPointerProperty: [[u32, P, P], P], SDL_GetWindowFlags: [[P], u64], SDL_GetWindowDisplayScale: [[P], f32],
  SDL_GetWindowSizeInPixels: [[P, P, P], bool], SDL_GetWindowSize: [[P, P, P], bool], SDL_SetWindowSize: [[P, i32, i32], bool], SDL_SetWindowMinimumSize: [[P, i32, i32], bool],
  SDL_SetWindowPosition: [[P, i32, i32], bool], SDL_GetWindowBordersSize: [[P, P, P, P, P], bool], SDL_SetWindowFullscreen: [[P, bool], bool], SDL_SyncWindow: [[P], bool],
  SDL_SetWindowIcon: [[P, P], bool], SDL_SetWindowRelativeMouseMode: [[P, bool], bool], SDL_StartTextInput: [[P], bool],
  SDL_GetDisplays: [[P], P], SDL_GetDisplayForWindow: [[P], u32], SDL_GetDisplayBounds: [[u32, P], bool], SDL_GetDisplayUsableBounds: [[u32, P], bool],
  SDL_PollEvent: [[P], bool], SDL_PeepEvents: [[P, i32, i32, u32, u32], i32], SDL_SetWindowsMessageHook: [[P, P], VOID],
  SDL_CreateSurfaceFrom: [[i32, i32, u32, P, i32], P], SDL_DestroySurface: [[P], VOID],
  SDL_CreateSystemCursor: [[i32], P], SDL_CreateColorCursor: [[P, i32, i32], P], SDL_SetCursor: [[P], bool], SDL_DestroyCursor: [[P], VOID], SDL_ShowCursor: [[], bool], SDL_HideCursor: [[], bool],
  SDL_GetClipboardText: [[], P], SDL_SetClipboardText: [[P], bool], SDL_OpenURL: [[P], bool], SDL_GetUserFolder: [[i32], P],
  SDL_OpenAudioDeviceStream: [[u32, P, P, P], P], SDL_ResumeAudioStreamDevice: [[P], bool], SDL_DestroyAudioStream: [[P], VOID], SDL_PutAudioStreamData: [[P, P, i32], bool],
  SDL_GetAudioStreamQueued: [[P], i32], SDL_GetAudioStreamAvailable: [[P], i32], SDL_GetAudioStreamData: [[P, P, i32], i32],
  SDL_GetGamepads: [[P], P], SDL_OpenGamepad: [[u32], P], SDL_CloseGamepad: [[P], VOID], SDL_GetGamepadButton: [[P, i32], bool], SDL_GetGamepadAxis: [[P, i32], i16],
  SDL_RumbleGamepad: [[P, u32, u32, u32], bool],
})

/** Windows only loads libraries from real files, so the one inside of the .exe is put next to the saved games once. */
function fileOf(path: string): string {
  if (!/^([A-Z]:[\\/]~BUN|\/\$bunfs)/i.test(path)) return path
  const folder = join(HOME, 'lib'), file = join(folder, `SDL3-${VERSION}.dll`), bytes = readFileSync(path)
  if (existsSync(file) && readFileSync(file).equals(bytes)) return file
  mkdirSync(folder, { recursive: true })
  // Two games can start at the same moment.
  writeFileSync(`${file}.${process.pid}`, bytes)
  renameSync(`${file}.${process.pid}`, file)
  return file
}

let loaded: ReturnType<typeof open> | null = null
/** Loaded with the first use: workers and tests come through here as well, and never need it. */
export const sdl = (): ReturnType<typeof open> => (loaded ??= open())

export const INIT = { audio: 0x10, video: 0x20, gamepad: 0x2000 }
/** Can be called again for a part that is there already. */
export function init(part: number): boolean {
  return sdl().SDL_InitSubSystem(part)
}
export const setHint = (name: string, value: string): void => { sdl().SDL_SetHint(ascii(name), ascii(value)) }
export const textAt = (p: Pointer | null): string => (p ? new CString(p).toString() : '')
export const lastError = (): string => textAt(sdl().SDL_GetError())

/** A list of numbers that SDL made for us, and wants to have freed. */
export function idsFrom(list: (count: Int32Array) => Pointer | null): number[] {
  const count = new Int32Array(1), at = list(count)
  if (!at) return []
  const ids = Array.from({ length: count[0] }, (_, i) => read.u32(at, i * 4))
  sdl().SDL_free(at)
  return ids
}

const RGBA = 0x16762004
/** Calls `use` with a picture of SDL. It wants colors that are not multiplied with their alpha, and ours are. */
export function withSurface<T>({ width, height, pixels }: { width: number; height: number; pixels: Uint8ClampedArray }, scale: number, use: (surface: Pointer) => T): T {
  const w = width * scale, h = height * scale, bytes = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const from = (((y / scale) | 0) * width + ((x / scale) | 0)) * 4, to = (y * w + x) * 4, a = pixels[from + 3], k = a ? 255 / a : 0
    bytes[to] = Math.min(255, pixels[from] * k); bytes[to + 1] = Math.min(255, pixels[from + 1] * k); bytes[to + 2] = Math.min(255, pixels[from + 2] * k); bytes[to + 3] = a
  }
  const surface = sdl().SDL_CreateSurfaceFrom(w, h, RGBA, bytes, w * 4)
  if (!surface) throw new Error(lastError())
  try { return use(surface) } finally { sdl().SDL_DestroySurface(surface) }
}
