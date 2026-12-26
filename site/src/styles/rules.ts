// What all of them share: where things are at the start, how the hero is steered, and what is told.
import { clamp, column, type Scene, text } from 'glyde'

export interface Point { x: number; y: number }

export const COINS: readonly Point[] = [-150, -90, -30, 30, 90, 150].map((x, i) => ({ x, y: i % 2 ? 70 : -70 }))
export const SLIMES: readonly (Point & { speed: number })[] = [{ x: -100, y: -40, speed: 70 }, { x: 60, y: 70, speed: -90 }, { x: 0, y: 40, speed: 110 }]
export const GOLD = '#ffd60a', GREEN = '#7bd88f', ORANGE = '#ff9f43'
/** Per second. */
export const SPEED = 120
/** Half of the field. */
export const WIDE = 180, HIGH = 110
/** Seconds without harm after a hit. */
export const SAFE = 1.2

export const near = (a: Point, b: Point, far: number) => Math.hypot(a.x - b.x, a.y - b.y) < far
/** On and off while it is safe. */
export const blinks = (safe: number) => Math.floor(safe * 10) % 2 === 1

/** Arrow keys, WASD, a gamepad, or a finger that shows where to. Gives the way to go from a place, from -1 to 1. */
export function steer(scene: Scene): (from: Point) => Point {
  let to: Point | null = null
  scene.actions = {
    left: ['ArrowLeft', 'KeyA', 'StickLeft'], right: ['ArrowRight', 'KeyD', 'StickRight'],
    up: ['ArrowUp', 'KeyW', 'StickUp'], down: ['ArrowDown', 'KeyS', 'StickDown'], again: ['Space', 'Enter', 'PadA'],
  }
  scene.pointerDown = ({ x, y }) => { to = { x, y }; scene.input.press('again') }
  scene.pointerMove = ({ x, y }) => { if (to) to = { x, y } }
  scene.pointerUp = () => { to = null; scene.input.release('again') }
  return ({ x, y }) => ({
    x: scene.input.axis('left', 'right') || (to ? clamp((to.x - x) / 8, -1, 1) : 0),
    y: scene.input.axis('up', 'down') || (to ? clamp((to.y - y) / 8, -1, 1) : 0),
  })
}

export const tell = (coins: number, hearts: number): string =>
  hearts === 0 ? 'Caught! Tap or press Space to try again' : coins === 0 ? 'You have them all! Tap or press Space to play again' : `${coins} coins left, ${hearts} ${hearts === 1 ? 'life' : 'lives'}`
export const words = (say: () => string) => column({ width: 'grow', height: 'grow', align: 'center', padding: 14 }, text(say, { size: 16, weight: 700 }))
