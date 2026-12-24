import { alpha, clamp, color, Font, shader, Shape, Sheet, slice, smoothstep, Transform, type Entity, type World } from 'glyde'
import buttonPng from '../art/button.png'
import buttonLitPng from '../art/button-lit.png'
import farPng from '../art/city-far.png'
import nearPng from '../art/city-near.png'
import guardFile from '../art/guard.aseprite'
import jerseyTtf from '../art/jersey.ttf'
import panelPng from '../art/panel.png'
import piecesPng from '../art/pieces.png'
import raccoonFile from '../art/raccoon.aseprite'
import tilesPng from '../art/tiles.png'

export const jersey = new Font(jerseyTtf)
const size = { frameWidth: 16, frameHeight: 16 }
export const tiles = new Sheet(tilesPng, size), pieces = new Sheet(piecesPng, size)
export const cityFar = new Sheet(farPng), cityNear = new Sheet(nearPng)
export const raccoon = raccoonFile, guard = guardFile
const panelSheet = new Sheet(panelPng), buttonSheet = new Sheet(buttonPng), litSheet = new Sheet(buttonLitPng)
export const art = [jersey, tiles, pieces, cityFar, cityNear, raccoon.sheet, guard.sheet, panelSheet, buttonSheet, litSheet]

/** In the order of `tools/make.ts`. */
export const FRAME = { ground: 16, window: 28, door: 29, open: 30, column: 32, vase: 33, bust: 34, bench: 35, plant: 36, painting: 37, painting2: 38, lamp: 39, plinth: 40 }
export const PAINT = { night: '#0b0e22', ink: '#10121f', paper: '#f3f1e6', gold: '#ffd45c', calm: '#ffe9a8', wary: '#ff9d3c', chase: '#ff3b4e', cold: '#7fb4ff' } as const
export const plate = {
  panel: slice(panelSheet, 4, { scale: 3 }), button: slice(buttonSheet, 3, { scale: 3 }), lit: slice(litSheet, 3, { scale: 3 }),
}

/** Light that gets weaker towards the edge. */
export const pool = shader(({ x, y, color, opacity }) => {
  const far = Math.hypot(x - 0.5, y - 0.5) * 2
  return alpha(color, opacity * (1 - smoothstep(0, 1, far)))
})
/** Moonlight through a window, which leans to the side. */
export const moon = shader(({ x, y, color, opacity }) => {
  const at = x * 1.6 - y * 0.6
  const inside = smoothstep(0, 0.04, at) * (1 - smoothstep(0.96, 1, at)) * smoothstep(0, 0.05, Math.abs(at - 0.5) - 0.02)
  return alpha(color, opacity * inside * (1 - y))
})
/**
 * A thin piece of a cone, with its tip at the left. `value` is how far of the way it goes.
 * Both edges are counted by how much of a pixel they cover, so pieces side by side add up without a seam.
 */
const wedge = shader(({ x, y, height, color, opacity, value }) => {
  const above = clamp((y - 0.5 + x / 2) * height + 0.5, 0, 1), below = clamp((0.5 + x / 2 - y) * height + 0.5, 0, 1)
  const far = x * value
  return alpha(color, opacity * Math.max(0, above + below - 1) * (1 - far * far))
})

/** Light that stops at walls. It is a fan of thin pieces, each as long as a ray gets. */
export class Fan {
  private parts: Entity[]
  constructor(world: World, private count: number, private reach: number, private spread: number, z: number) {
    this.parts = Array.from({ length: count }, () => world.spawn(Transform, Shape.with({ shader: wedge, glow: true, z })))
  }
  /** `free` says how far the light gets in a direction. */
  aim(x: number, y: number, angle: number, light: number, free: (angle: number) => number): void {
    const wide = this.spread / this.count
    this.parts.forEach((part, i) => {
      const a = angle + (i + 0.5 - this.count / 2) * wide
      const long = free(a)
      const at = part.get(Transform), shape = part.get(Shape)
      at.x = x + Math.cos(a) * long / 2; at.y = y + Math.sin(a) * long / 2; at.rotation = a
      shape.width = long; shape.height = Math.tan(wide / 2) * long * 2
      shape.value = long / this.reach
      shape.fill = light
    })
  }
}

export const glow = (radius: number, light: `#${string}`, z = 3) => Shape.with({ width: radius * 2, height: radius * 2, fill: color(light), shader: pool, glow: true, z })
