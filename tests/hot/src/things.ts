import { type ColorInput, Component, signal, System, Transform } from 'glyde'

export const SPEED = 60
export const LOOK = { size: 20, color: '#ffd60a' as ColorInput }
export const score = signal(0)
export const Walker = new Component({ way: 1 })
export const walk = new System([Transform, Walker], (t, w, step) => { t.x += w.way * SPEED * step.dt })
export let visits = 0
export const visit = () => { visits++ }
export function label() { return 'Points' }

export class Pet {
  name = 'Rex'
  steps = 0
  say() { return `${this.name} says hello` }
}
