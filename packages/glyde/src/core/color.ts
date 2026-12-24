/** Packed as 0xAABBGGRR, the byte order the GPU reads. */
export type Color = number & { readonly __color?: never }
export type ColorInput = Color | `#${string}`

const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v)))

/** Channels from 0 to 255, alpha from 0 to 1. */
export const rgb = (r: number, g: number, b: number, a = 1): Color =>
  (byte(r) | (byte(g) << 8) | (byte(b) << 16) | (byte(a * 255) << 24)) >>> 0

/** `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa`. Packed colors pass through. */
export function color(input: ColorInput): Color {
  if (typeof input === 'number') return input
  let hex = input.slice(1)
  if (hex.length === 3 || hex.length === 4) hex = [...hex].map((c) => c + c).join('')
  if (hex.length === 6) hex += 'ff'
  if (!/^[\da-f]{8}$/i.test(hex)) throw new Error(`Not a color: ${input}`)
  const n = parseInt(hex, 16)
  return rgb(n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, (n & 255) / 255)
}

/** Hue in degrees, the rest from 0 to 1. */
export function hsl(h: number, s: number, l: number, a = 1): Color {
  const f = (n: number) => {
    const k = (((n + h / 30) % 12) + 12) % 12
    return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))
  }
  return rgb(f(0), f(8), f(4), a)
}

export const channels = (c: Color): [r: number, g: number, b: number, a: number] =>
  [c & 255, (c >>> 8) & 255, (c >>> 16) & 255, (c >>> 24) / 255]

/** One part of a color, from 0 to 255 as in `rgb`. */
export const red = (c: ColorInput): number => color(c) & 255
export const green = (c: ColorInput): number => (color(c) >>> 8) & 255
export const blue = (c: ColorInput): number => (color(c) >>> 16) & 255

export function alpha(input: ColorInput, a: number): Color {
  const [r, g, b] = channels(color(input))
  return rgb(r, g, b, a)
}

export function mix(from: ColorInput, to: ColorInput, t: number): Color {
  const a = channels(color(from))
  const b = channels(color(to))
  const at = (i: number) => a[i] + (b[i] - a[i]) * t
  return rgb(at(0), at(1), at(2), at(3))
}
