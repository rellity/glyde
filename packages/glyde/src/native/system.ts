// What TypeScript can ask of the system. The other side is `cpp/system.cpp`: a small add-on in C++ that has SDL 3 inside, called through
// Node-API. It checks what it is given, so a mistake here is an error with a message, and not a crash.

import type { Color } from '../core/color'
import type { Pixels } from '../platform'
import { connect } from './os'

/** Something that belongs to the system. Only the functions below can do anything with it. */
export interface Handle<Kind extends string> { readonly kind: Kind }
export type Texture = Handle<'texture'>
export type Commands = Handle<'commands'>
export type Copy = Handle<'copy'>
export type Drawing = Handle<'drawing'>
export type Half = Handle<'half'>
export type Pipeline = Handle<'pipeline'>
export type Cursor = Handle<'cursor'>
export type Gamepad = Handle<'gamepad'>
export type Stream = Handle<'stream'>
export type Font = Handle<'font'>
export type Track = Handle<'track'>
export type Piece = Handle<'piece'>

export type Happened =
  | { kind: 'key'; /** By its place on the keyboard, as USB counts them. */ key: number; down: boolean; again: boolean; shift: boolean; control: boolean; alt: boolean }
  | { kind: 'text'; text: string }
  | { kind: 'move'; x: number; y: number; dx: number; dy: number }
  | { kind: 'button'; /** 1 is the left one. */ button: number; down: boolean; x: number; y: number }
  | { kind: 'finger'; how: 'down' | 'move' | 'up' | 'cancel'; id: number; x: number; y: number }
  | { kind: 'wheel'; across: number; up: number; x: number; y: number }
  | { kind: 'file'; path: string }
  | { kind: 'dropped'; x: number; y: number }
  | { kind: 'drop' | 'resized' | 'density' | 'leave' | 'focus' | 'blur' | 'full' | 'window' | 'close' }

export type Factor = 'zero' | 'one' | 'one-minus-src' | 'one-minus-src-alpha' | 'dst'
type Bytes = Uint8Array | Uint8ClampedArray

export interface System {
  /** `drag` is called while the player drags or resizes the window, because Windows does not return until that is over. */
  openWindow(title: string, width: number, height: number, resizable: boolean, drag: () => void): void
  closeWindow(): void
  showWindow(): void
  /** The player writes something now: a phone shows its keyboard. */
  writing(on: boolean): void
  minimized(): boolean
  focused(): boolean
  /** Device pixels for each pixel of the game. */
  density(): number
  /** Inside, in device pixels. */
  windowSize(): [width: number, height: number]
  /** What a hole for the camera takes: top, right, bottom and left. */
  safeArea(): [top: number, right: number, bottom: number, left: number]
  resizeWindow(width: number, height: number): void
  smallest(width: number, height: number): void
  /** In the middle of a monitor, and never larger than it. */
  fitWindow(display: number, width: number, height: number): void
  fullscreen(on: boolean): void
  lockMouse(on: boolean): boolean
  /** The one that the window is on. */
  display(): number
  displays(): { id: number; x: number; y: number; width: number; height: number }[]
  setIcon(width: number, height: number, pixels: Bytes): void
  cursorOf(number: number): Cursor
  cursorPicture(width: number, height: number, pixels: Bytes, scale: number, x: number, y: number): Cursor
  /** None at all for null. */
  showCursor(cursor: Cursor | null): void
  freeCursor(cursor: Cursor): void
  /** What has happened, one after the other, and null at the end. With `waiting` only what is there already. */
  next(waiting: boolean): Happened | null
  clipboard(): string
  setClipboard(text: string): boolean
  openLink(url: string): void
  picturesFolder(): string

  startGamepads(): boolean
  gamepads(): number[]
  openGamepad(id: number): Gamepad | null
  closeGamepad(pad: Gamepad): void
  gamepadButtons(pad: Gamepad): boolean[]
  /** From -1 to 1. */
  gamepadAxes(pad: Gamepad): number[]
  rumble(pad: Gamepad, strength: number, seconds: number): void

  /** Null if there is none. */
  openSound(microphone: boolean, channels: number, rate: number): Stream | null
  /** How many numbers wait to be played. */
  queued(stream: Stream): number
  play(stream: Stream, samples: Float32Array): void
  /** Writes what was heard to the start of `into`, and says how much it was. */
  heard(stream: Stream, into: Float32Array): number
  closeSound(stream: Stream): void
  /** MP3 and FLAC. */
  decode(file: Uint8Array): { channels: Float32Array[]; rate: number }

  /** From a path, or from the bytes of a file. */
  openFont(from: string | Uint8Array, face: number, size: number): Font
  makeBold(font: Font): void
  /** Not one with emoji that are pictures of one size. */
  hasShapes(font: Font): boolean
  hasLetter(font: Font, code: number): boolean
  fontHeight(font: Font): [up: number, down: number]
  textWidth(font: Font, text: string): number
  /** How far the ink of a letter reaches. */
  letterReach(font: Font, code: number): [left: number, up: number] | null
  /** In blue, green, red and alpha. Null if there is no ink. */
  drawText(font: Font, text: string, color: Color): { width: number; height: number; pixels: Uint8Array } | null

  /** Says what draws. All textures, shaders and pipelines from before are gone. */
  /** A window of the system with an error, for when the game cannot draw. Returns once it is closed. */
  complain(title: string, text: string): void
  startGpu(wanted: string | null, checks: boolean): 'direct3d12' | 'vulkan' | 'metal'
  stopGpu(): void
  /** HLSL as text for Direct3D 12, SPIR-V as bytes for all others. */
  makeHalf(code: string | Uint8Array, entry: string, forPixels: boolean): Half
  makePipeline(corners: Half, pixels: Half, fields: readonly ('float4' | 'float2' | 'bytes4')[], blend: readonly [Factor, Factor, Factor, Factor]): Pipeline
  makeTexture(width: number, height: number, /** To be drawn on, and not only read. */ on: boolean): Texture
  freeTexture(texture: Texture): void
  beginCommands(): Commands | null
  sendCommands(commands: Commands): boolean
  beginCopy(commands: Commands): Copy
  endCopy(copy: Copy): void
  /** Rows of a texture, always over its whole width. With `fresh`, what is drawn right now keeps the old ones. */
  fillTexture(copy: Copy, texture: Texture, width: number, top: number, rows: number, pixels: Bytes, fresh: boolean): void
  /** All quads of a picture, one list after the other. */
  fillQuads(copy: Copy, lists: Float32Array[]): void
  /** Waits for the screen. The texture is null while the window is minimized, and all is null if the window is gone. */
  windowTexture(commands: Commands): { texture: Texture | null } | null
  /** Without a color it goes on with what is there. */
  beginDrawing(commands: Commands, on: Texture, color: readonly number[] | null): Drawing
  endDrawing(drawing: Drawing): void
  /** The list that starts at this number among all quads. */
  useList(commands: Commands, drawing: Drawing, view: Float32Array, start: number): void
  usePipeline(drawing: Drawing, pipeline: Pipeline): void
  drawQuads(drawing: Drawing, picture: Texture, atlas: Texture, mask: Texture, count: number, first: number): void
  /** Sends the commands, waits until this texture is drawn, and gives its pixels. */
  readTexture(commands: Commands, texture: Texture, width: number, height: number): Pixels['pixels']

  // Only on Windows.
  /** Null if the film has no such track. */
  openTrack(file: Uint8Array, pictures: boolean): Track | null
  trackFormat(track: Track): TrackFormat
  nextPiece(track: Track): { /** In seconds. */ at: number; piece: Piece } | null
  /** Lets go of it, and gives its bytes if they are wanted. */
  pieceBytes(piece: Piece, wanted: boolean): Uint8Array<ArrayBuffer> | null
  seekTrack(track: Track, seconds: number): void
  closeTrack(track: Track): void
}
export interface TrackFormat {
  /** Of sound. */
  channels: number; rate: number
  /** Of pictures. */
  width: number; height: number; stride: number; rows: number; matrix: number; seconds: number
}

let made: System | null = null
/** Loaded with the first use: workers and tests come through here as well, and never need it. */
export function system(): System { return (made ??= connect()) }
