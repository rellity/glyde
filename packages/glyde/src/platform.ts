// What the engine needs from the place it runs in. `glyde/web` and
// `glyde/native` each provide one, and nothing else knows where it is.

import type { Color } from './core/color'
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
import type { Window } from './game'

/** Premultiplied, row by row from the top. */
export interface Pixels { width: number; height: number; pixels: Uint8ClampedArray<ArrayBuffer> }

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
  pad(code: string, value: number): void
  /** Can the player see the game, and does it get their keys? Hidden is another tab, or a minimized window. */
  watched(visible: boolean, focused: boolean): void
  /** Only what missed the UI. The position is in CSS pixels. */
  pointer(kind: 'down' | 'move' | 'up', id: number, x: number, y: number, button: number): void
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
  /** Shake the gamepads: strength from 0 to 1. */
  rumble?(strength: number, seconds: number): void
  /** Can it fill the screen? */
  readonly canFullscreen?: boolean
  /** If a browser does not allow it right now, it happens with the next key or click. */
  setFullscreen?(on: boolean): void
  /** Ends the program, where a game can do that. */
  quit?(): void
}

export interface Platform {
  host(window: Window, events: HostEvents): Host
  /** Pixels are premultiplied. */
  image(url: string): Promise<{ width: number; height: number; pixels: Uint8ClampedArray<ArrayBuffer> }>
  /** Makes the font in a file known as `name`. */
  font(url: string, name: string): Promise<void>
  /** One array per channel. */
  sound(url: string): Promise<{ channels: Float32Array[]; rate: number }>
  /** A picture as a PNG file. */
  png(picture: Pixels): Promise<Uint8Array<ArrayBuffer>>
  /** Gives the player a file: among the downloads in a browser, and among their pictures on Windows. Returns where, if it is known. */
  save(name: string, bytes: Uint8Array<ArrayBuffer>, type: string): Promise<string | null>
  measurer(): Measurer
  openLink(url: string): void
  /** Text that outlives the game, for `saved`. */
  readonly memory: { read(name: string): string | null; write(name: string, text: string): void }
}

let current: Platform | null = null
export const setPlatform = (p: Platform): void => { current = p }
export function platform(optional: true): Platform | null
export function platform(): Platform
export function platform(optional = false): Platform | null {
  if (!current && !optional) throw new Error('Start the game with `launch` from glyde/web or glyde/native')
  return current
}
