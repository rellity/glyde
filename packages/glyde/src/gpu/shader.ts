import type { ColorInput } from '../core/color'

/** What a shader knows about the pixel it colors. */
export interface Paint {
  /** Place in the shape, from 0 to 1. */
  readonly x: number
  readonly y: number
  /** The same in pixels of the screen. */
  readonly px: number
  readonly py: number
  /** Size of the shape, in pixels of the screen. */
  readonly width: number
  readonly height: number
  /** Seconds since the game started. */
  readonly time: number
  /** The shape's own fill. */
  readonly color: ColorInput
  /** How opaque that fill is, from 0 to 1. */
  readonly opacity: number
  /** The `value` of a Shape: any number you like. 0 in the UI. */
  readonly value: number
  /** The finished picture at a place from 0 to 1. Only the `filter` of a scene has one, elsewhere it is empty. */
  screen(x: number, y: number): ColorInput
}

/** Whole programs, first the half for corners and then the one for pixels. SPIR-V is in base64. */
export interface Native { spirv: [string, string]; hlsl: [string, string] }
/** The shader for the GPU. The build writes it. */
export interface Compiled { wgsl?: string; native?: Native }

let nextId = 1

/** A fill that is computed for every pixel. Create it with `shader()`. */
export class Shader {
  /** All of them, so that a host can prepare them before they are needed. */
  static readonly all: Shader[] = []
  readonly id = nextId++
  constructor(
    /** The function itself. It also runs without a GPU, which helps in tests. */
    readonly paint: (p: Paint) => ColorInput,
    readonly compiled: Compiled | null = null,
  ) { Shader.all.push(this) }

  /** The program for one platform. */
  code<K extends keyof Compiled>(language: K): NonNullable<Compiled[K]> {
    const code = this.compiled?.[language]
    if (code === undefined) throw new Error('This shader was not compiled. Build the game with `glyde`, and import `shader` by its name.')
    return code as NonNullable<Compiled[K]>
  }
}

/**
 * A fill that is computed for every pixel, by a function that the build
 * compiles for the GPU:
 *
 *     const stripes = shader(({ px, py, color }) => (fract((px + py) / 24) < 0.5 ? color : '#fff'))
 *
 * It works with numbers, booleans and colors. It can use `if`, loops, `Math`,
 * the color and math functions of glyde, and functions and constants of yours.
 */
export const shader = (paint: (p: Paint) => ColorInput, compiled?: Compiled): Shader => new Shader(paint, compiled)
