export class Art {
  constructor(w: number, h: number)
  readonly w: number
  readonly h: number
  /** 0 is empty. */
  readonly px: Uint32Array
  set(x: number, y: number, c: number): void
  get(x: number, y: number): number
  rect(x: number, y: number, w: number, h: number, c: number): void
  ball(cx: number, cy: number, rx: number, ry: number, base: number, light?: number, dark?: number): void
  line(x0: number, y0: number, x1: number, y1: number, c: number, thick?: number): void
  poly(points: readonly (readonly [number, number])[], c: number): void
  outline(c?: number): this
  turned(): Art
  paste(src: Art, ox: number, oy: number): void
  save(file: string | URL): void
}
