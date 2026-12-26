// SDL 3, which is everything between a game and the system: the window, input, sound, graphics, letters and MP3. The three files
// are the official ones of SDL 3.4.22, SDL_ttf 3.2.2 and SDL_mixer 3.2.6. They are inside of the game, so there is only one file to give away.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { CString, FFIType } from 'bun:ffi'
import { ascii, i32, i64, library, P, read, u32, u64, VOID, type Pointer } from '../ffi'
import { HOME } from '../files'
import main from './SDL3.dll' with { type: 'file' }
import letters from './SDL3_ttf.dll' with { type: 'file' }
import mixer from './SDL3_mixer.dll' with { type: 'file' }

/** The folder that they are put into. A new version needs a new one, because an older game may be using the old. */
const VERSION = '3.4.22-3.2.2-3.2.6'
const { bool, f32, i16 } = FFIType

const open = () => library(fileOf(main, 'SDL3'), {
  // Only the one for Windows has this.
  ...(process.platform === 'win32' ? { SDL_SetWindowsMessageHook: [[P, P], VOID] } : {}) as { SDL_SetWindowsMessageHook: [[typeof P, typeof P], typeof VOID] },
  SDL_SetMainReady: [[], VOID], SDL_SetHint: [[P, P], bool], SDL_InitSubSystem: [[u32], bool], SDL_Quit: [[], VOID], SDL_GetError: [[], P], SDL_free: [[P], VOID],
  SDL_SetAppMetadata: [[P, P, P], bool], SDL_EnableScreenSaver: [[], bool], SDL_DisableScreenSaver: [[], bool],
  SDL_CreateWindow: [[P, i32, i32, u64], P], SDL_DestroyWindow: [[P], VOID], SDL_ShowWindow: [[P], bool], SDL_RaiseWindow: [[P], bool],
  SDL_GetWindowFlags: [[P], u64], SDL_GetWindowDisplayScale: [[P], f32],
  SDL_GetWindowSizeInPixels: [[P, P, P], bool], SDL_GetWindowSize: [[P, P, P], bool], SDL_SetWindowSize: [[P, i32, i32], bool], SDL_SetWindowMinimumSize: [[P, i32, i32], bool],
  SDL_SetWindowPosition: [[P, i32, i32], bool], SDL_GetWindowBordersSize: [[P, P, P, P, P], bool], SDL_SetWindowFullscreen: [[P, bool], bool], SDL_SyncWindow: [[P], bool],
  SDL_SetWindowIcon: [[P, P], bool], SDL_SetWindowRelativeMouseMode: [[P, bool], bool], SDL_StartTextInput: [[P], bool],
  SDL_GetDisplays: [[P], P], SDL_GetDisplayForWindow: [[P], u32], SDL_GetDisplayBounds: [[u32, P], bool], SDL_GetDisplayUsableBounds: [[u32, P], bool],
  SDL_PollEvent: [[P], bool], SDL_PeepEvents: [[P, i32, i32, u32, u32], i32],
  SDL_CreateSurfaceFrom: [[i32, i32, u32, P, i32], P], SDL_DestroySurface: [[P], VOID],
  SDL_CreateSystemCursor: [[i32], P], SDL_CreateColorCursor: [[P, i32, i32], P], SDL_SetCursor: [[P], bool], SDL_DestroyCursor: [[P], VOID], SDL_ShowCursor: [[], bool], SDL_HideCursor: [[], bool],
  SDL_GetClipboardText: [[], P], SDL_SetClipboardText: [[P], bool], SDL_OpenURL: [[P], bool], SDL_GetUserFolder: [[i32], P],
  SDL_OpenAudioDeviceStream: [[u32, P, P, P], P], SDL_ResumeAudioStreamDevice: [[P], bool], SDL_DestroyAudioStream: [[P], VOID], SDL_PutAudioStreamData: [[P, P, i32], bool],
  SDL_GetAudioStreamQueued: [[P], i32], SDL_GetAudioStreamAvailable: [[P], i32], SDL_GetAudioStreamData: [[P, P, i32], i32],
  SDL_GetGamepads: [[P], P], SDL_OpenGamepad: [[u32], P], SDL_CloseGamepad: [[P], VOID], SDL_GetGamepadButton: [[P, i32], bool], SDL_GetGamepadAxis: [[P, i32], i16],
  SDL_RumbleGamepad: [[P, u32, u32, u32], bool],
  SDL_IOFromConstMem: [[P, u64], P], SDL_CreateProperties: [[], u32], SDL_DestroyProperties: [[u32], VOID], SDL_SetBooleanProperty: [[u32, P, bool], bool], SDL_SetStringProperty: [[u32, P, P], bool],
  SDL_SetNumberProperty: [[u32, P, i64], bool], SDL_SetFloatProperty: [[u32, P, f32], bool], SDL_SetPointerProperty: [[u32, P, P], bool],
  SDL_CreateGPUDeviceWithProperties: [[u32], P], SDL_DestroyGPUDevice: [[P], VOID], SDL_GetGPUDeviceDriver: [[P], P], SDL_ClaimWindowForGPUDevice: [[P, P], bool], SDL_ReleaseWindowFromGPUDevice: [[P, P], VOID],
  SDL_CreateGPUShader: [[P, P], P], SDL_CreateGPUGraphicsPipeline: [[P, P], P], SDL_CreateGPUTexture: [[P, P], P], SDL_ReleaseGPUTexture: [[P, P], VOID],
  SDL_CreateGPUBuffer: [[P, P], P], SDL_ReleaseGPUBuffer: [[P, P], VOID], SDL_CreateGPUTransferBuffer: [[P, P], P], SDL_ReleaseGPUTransferBuffer: [[P, P], VOID],
  SDL_MapGPUTransferBuffer: [[P, P, bool], P], SDL_UnmapGPUTransferBuffer: [[P, P], VOID], SDL_AcquireGPUCommandBuffer: [[P], P],
  SDL_BeginGPUCopyPass: [[P], P], SDL_EndGPUCopyPass: [[P], VOID], SDL_UploadToGPUTexture: [[P, P, P, bool], VOID], SDL_UploadToGPUBuffer: [[P, P, P, bool], VOID], SDL_DownloadFromGPUTexture: [[P, P, P], VOID],
  SDL_BeginGPURenderPass: [[P, P, u32, P], P], SDL_EndGPURenderPass: [[P], VOID], SDL_BindGPUGraphicsPipeline: [[P, P], VOID], SDL_BindGPUVertexBuffers: [[P, u32, P, u32], VOID],
  SDL_CreateGPUSampler: [[P, P], P], SDL_BindGPUFragmentSamplers: [[P, u32, P, u32], VOID], SDL_PushGPUVertexUniformData: [[P, u32, P, u32], VOID], SDL_PushGPUFragmentUniformData: [[P, u32, P, u32], VOID],
  SDL_DrawGPUPrimitives: [[P, u32, u32, u32, u32], VOID], SDL_WaitAndAcquireGPUSwapchainTexture: [[P, P, P, P, P], bool], SDL_GetGPUSwapchainTextureFormat: [[P, P], u32],
  SDL_SubmitGPUCommandBuffer: [[P], bool], SDL_SubmitGPUCommandBufferAndAcquireFence: [[P], P], SDL_WaitForGPUFences: [[P, bool, P, u32], bool], SDL_ReleaseGPUFence: [[P, P], VOID],
})

/**
 * Windows only loads libraries from real files, so those inside of the .exe are put next to the saved games once. They look for each other
 * by name. On other systems they are not part of a game yet: `GLYDE_LIBS` says where they are.
 */
function fileOf(path: string, name: string): string {
  if (process.platform !== 'win32') return join(process.env.GLYDE_LIBS ?? '', process.platform === 'darwin' ? `lib${name}.0.dylib` : `lib${name}.so.0`)
  if (basename(path) === `${name}.dll` && !/^[A-Z]:[\\/]~BUN/i.test(path)) return path
  const folder = join(HOME, 'lib', VERSION), file = join(folder, `${name}.dll`), bytes = readFileSync(path)
  if (existsSync(file) && readFileSync(file).equals(bytes)) return file
  mkdirSync(folder, { recursive: true })
  // Two games can start at the same moment.
  writeFileSync(`${file}.${process.pid}`, bytes)
  renameSync(`${file}.${process.pid}`, file)
  return file
}

/** Loaded with the first use: workers and tests come through here as well, and never need it. */
const once = <T>(make: () => T): (() => T) => { let made: { it: T } | null = null; return () => (made ??= { it: make() }).it }
export const sdl = once(open)
export const ttf = once(() => {
  sdl()
  const api = library(fileOf(letters, 'SDL3_ttf'), {
    TTF_Init: [[], bool], TTF_OpenFontWithProperties: [[u32], P], TTF_SetFontHinting: [[P, i32], VOID], TTF_SetFontStyle: [[P, u32], VOID], TTF_AddFallbackFont: [[P, P], bool],
    TTF_FontHasGlyph: [[P, u32], bool], TTF_GetFontAscent: [[P], i32], TTF_GetFontDescent: [[P], i32], TTF_GetGlyphMetrics: [[P, u32, P, P, P, P, P], bool],
    TTF_GetStringSize: [[P, P, u64, P, P], bool], TTF_RenderText_Blended: [[P, P, u64, u32], P],
  })
  if (!api.TTF_Init()) throw new Error(`Letters cannot be drawn: ${lastError()}`)
  return api
})
export const mix = once(() => {
  sdl()
  const api = library(fileOf(mixer, 'SDL3_mixer'), {
    MIX_Init: [[], bool], MIX_CreateAudioDecoder_IO: [[P, bool, u32], P], MIX_DestroyAudioDecoder: [[P], VOID], MIX_GetAudioDecoderFormat: [[P, P], bool], MIX_DecodeAudio: [[P, P, i32, P], i32],
  })
  if (!api.MIX_Init()) throw new Error(`Sounds cannot be read: ${lastError()}`)
  return api
})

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
