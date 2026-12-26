import { type SceneParts, type Scene } from 'glyde'
import { visit } from './things'

export const LOOK = { size: 20 }
const move = (x: number, dt: number) => x + 60 * dt

/** A scene without a class. */
export const plain = (scene: Scene): SceneParts => {
  const state = { x: 0, left: 5 }
  Object.assign(scene, { state })
  visit()
  return { step: (dt) => { state.x = move(state.x, dt) }, draw: (g) => { g.rect(state.x, 0, LOOK.size, LOOK.size, '#fff') } }
}
