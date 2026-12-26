import { type ColorInput, Drawing, signal } from 'glyde'

export const SPEED = 60
export const LOOK = { size: 20, color: '#ffd60a' as ColorInput }
export const score = signal(0)
export class Walker extends Drawing { way = 1 }
export const walk = (w: Walker, dt: number) => { w.x += w.way * SPEED * dt }
export let visits = 0
export const visit = () => { visits++ }
export function label() { return 'Points' }

export class Pet {
  name = 'Rex'
  steps = 0
  say() { return `${this.name} says hello` }
}
