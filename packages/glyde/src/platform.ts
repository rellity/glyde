// What the engine needs from the place it runs in. `glyde/web` and
// `glyde/native` each provide one, and nothing else knows where it is.

import type { Edges } from './ui/style'
import type { Color } from './core/color'
import type { Threads } from './core/background'
import type { FileStore } from './core/files'
import type { Atlas } from './gpu/atlas'
import type { Canvas } from './gpu/canvas'
import type { Quads } from './gpu/quads'
import type { Lens } from './gpu/lens'
import type { Shader } from './gpu/shader'
import type { Splash } from './splash'
import type { SoundOut } from './sound/sound'
import type { Focus, InkInput } from './ui/focus'
import type { UINode } from './ui/node'
import type { Measurer } from './ui/text'
import type { Settings } from './config'
import type { Window } from './game'
import type { DroppedFile } from './input'

/** Premultiplied, row by row from the top. */
export interface Pixels { width: number; height: number; pixels: Uint8ClampedArray<ArrayBuffer> }

/** Cursors that every system has, with the names of CSS. */
export type SystemCursor = 'default' | 'pointer' | 'none' | 'crosshair' | 'text' | 'move' | 'grab' | 'grabbing' | 'wait' | 'not-allowed' | 'ew-resize' | 'ns-resize'
/** x and y are the pixel that points. */
export interface CursorPixels extends Pixels { x: number; y: number }

/** Text to exchange with other programs. */
export interface Clipboard {
  /** Says if it worked. Browsers want a click or a key just before. */
  write(text: string): Promise<boolean>
  /** Null if there is no text, or if the player or the browser does not allow it. */
  read(): Promise<string | null>
}

/** A monitor, with its place among the others. In device pixels. */
export interface Screen { x: number; y: number; width: number; height: number; current: boolean }

export interface View { scale: number; x: number; y: number }

/** Draws lists of quads. */
export interface Drawer {
  readonly atlas: Atlas
  /** False while the GPU is lost. */
  readonly ok: boolean
  /** Largest texture side. */
  readonly maxSize: number
  /** Called when the GPU is back after it was lost. */
  onRestore: () => void
  /** Draw the lists over the background, first to last. A lens works on the first one only, and a filter then colors the whole picture again. */
  draw(lists: { quads: Quads; view: View }[], background: Color, time: number, filter: Shader | null, lens: Lens | null, dpr: number): void
  /** Milliseconds that the last `draw` only waited for the screen. */
  readonly waited?: number
  /** The last picture again, or what is on a canvas. */
  read(canvas: Canvas | null): Promise<Pixels>
}

/** What a host tells the game. */
export interface HostEvents {
  frame(now: number): void
  key(code: string, down: boolean): void
  /** Keys that are held will not send their release. */
  blur(): void
  /** A button or stick of a gamepad changed, from 0 to 1. */
  pad(code: string, value: number, player?: number): void
  /** The numbers of the gamepads that are there. */
  pads(numbers: readonly number[]): void
  /** Can the player see the game, and does it get their keys? Hidden is another tab, or a minimized window. */
  watched(visible: boolean, focused: boolean): void
  /** Only what missed the UI. The position is in CSS pixels. */
  pointer(kind: 'down' | 'move' | 'up', id: number, x: number, y: number, button: number, locked?: { dx: number; dy: number }): void
  /** In CSS pixels, down and right positive. Returns false if the scene does not care, and a page may scroll. */
  wheel(x: number, y: number, dx: number, dy: number): boolean
  /** Letters that no input of the UI took. */
  typed(text: string): void
  /** Does the scene want files? */
  takesFiles(): boolean
  dropped(files: DroppedFile[], x: number, y: number): void
  /** The mouse belongs to the game now, or no longer. */
  locked(on: boolean): void
  /** Where down is on the screen, and how hard the phone is shaken. */
  felt(x: number, y: number, shake: number): void
  resized(): void
  /** It fills the screen now, or no longer. Players have their own ways to do that. */
  fullscreen(on: boolean): void
  /** The UI looks different but nothing moved in the layout. */
  repaint(): void
}

/** The window or page of one game. */
export interface Host {
  readonly renderer: Drawer
  readonly sound: SoundOut
  /** In CSS pixels. */
  readonly width: number
  readonly height: number
  readonly dpr: number
  /** What a hole for the camera takes from each edge, in CSS pixels. Without it nothing. */
  readonly safe?: Edges
  /** In device pixels. */
  readonly pixelWidth: number
  readonly pixelHeight: number
  /** Either what has the focus, for the engine to draw, or a function for inputs that draw themselves. */
  readonly inputs: Focus | InkInput
  /** Shown while the first scene loads. */
  readonly splash: Splash | null
  /** Started again only because the code changed, so nobody wants to see a splash. */
  readonly again?: boolean
  /** Drawn over everything else, or null. */
  cover?(): Quads | null
  open(title: string | undefined): Promise<void>
  /** Start sending events. */
  listen(): void
  resize(): void
  /** The layout changed. */
  sync(root: UINode): void
  /** A hidden host still sends frames, unless the game is on hold. */
  requestFrame(): void
  /** The game stands still because the player is away: be silent. */
  hold?(still: boolean): void
  close(): void
  /** Tell the browser about a mistake in the game, as if nobody had caught it. */
  report?(error: unknown): void
  /** Shake one gamepad, or all: strength from 0 to 1. */
  rumble?(strength: number, seconds: number, player: number | null): void
  setCursor?(cursor: SystemCursor | CursorPixels): void
  /** Hide the mouse and keep it here. Says if that worked. */
  lock?(on: boolean): Promise<boolean>
  /** Start or stop telling how the phone is held. Says if it does. */
  feel?(on: boolean): Promise<boolean>
  /** The monitors, and which one the window is on. */
  screens?(): Screen[]
  toScreen?(index: number): void
  /** Can it fill the screen? */
  readonly canFullscreen?: boolean
  /** If a browser does not allow it right now, it happens with the next key or click. */
  setFullscreen?(on: boolean): void
  /** Ends the program, where a game can do that. */
  quit?(): void
}

/** A film that has been opened. */
export interface Film {
  readonly width: number
  readonly height: number
  readonly seconds: number
  readonly sound: { channels: Float32Array[]; rate: number } | null
  /** Where its picture is: in memory, or in something of the browser that the graphics card can read by itself. */
  readonly pixels?: Uint8ClampedArray<ArrayBuffer>
  readonly source?: unknown
  /** Make this moment the picture, and say if it is another one now. `on` is false if it stands still there. */
  show(seconds: number, on: boolean): boolean
  /** Called when the picture for `show` only came later. */
  late?: () => void
}

export interface Platform {
  host(window: Window, events: HostEvents, settings: Settings): Host
  /** Pixels are premultiplied. */
  image(url: string): Promise<{ width: number; height: number; pixels: Uint8ClampedArray<ArrayBuffer> }>
  /** Makes the font in a file known as `name`. */
  font(url: string, name: string): Promise<void>
  /** One array per channel. */
  sound(url: string): Promise<{ channels: Float32Array[]; rate: number }>
  film(url: string): Promise<Film>
  /** From the microphone. Null if that is not possible, or not allowed. */
  record(seconds: number, stop?: AbortSignal): Promise<{ channels: Float32Array[]; rate: number } | null>
  /** A picture as a PNG file. */
  png(picture: Pixels): Promise<Uint8Array<ArrayBuffer>>
  /** Gives the player a file: among the downloads in a browser, and among their pictures on Windows. Returns where, if it is known. */
  save(name: string, bytes: Uint8Array<ArrayBuffer>, type: string): Promise<string | null>
  measurer(): Measurer
  openLink(url: string): void
  readonly clipboard: Clipboard
  /** Text that outlives the game, for `saved`. */
  readonly memory: { read(name: string): string | null; write(name: string, text: string): void }
  readonly files: FileStore
  /** For `background`. Null where there is only one. */
  readonly threads: Threads | null
}

let current: Platform | null = null
export const setPlatform = (p: Platform): void => { current = p }
export function platform(optional: true): Platform | null
export function platform(): Platform
export function platform(optional = false): Platform | null {
  if (!current && !optional) throw new Error('Start the game with `launch` from glyde/web or glyde/native')
  return current
}
