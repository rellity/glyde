import type { Camera } from './camera'
import type { Atlas } from './gpu/atlas'
import type { Quads } from './gpu/quads'
import type { Scene } from './scene'
import type { Solids } from './space/solids'

/** How a world is seen: `isometric()` or `perspective()`. The game itself always counts on a flat map. */
export interface WorldView {
  /** How far a floor is above the one below it. */
  readonly level: number
  /** Where a place of the world is in the picture, for a camera with a zoom of 1. */
  project(x: number, y: number, level?: number, up?: number): { x: number; y: number }
  /** What is seen at a point of the picture. */
  unproject(x: number, y: number, level?: number): { x: number; y: number }
  paint(scene: Scene, quads: Quads, blend: number, atlas: Atlas | null, dpr: number): boolean
  /** Set by views that count from the middle of the screen, and not from the 0, 0 of the world. */
  camera?: Camera | null
  /** How far to the right of the listener something is. */
  side(x: number, y: number): number
  /** Meshes to draw below the quads. */
  readonly solids?: Solids | null
}
