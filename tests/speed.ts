// Prints how long a step takes with 3000 small bodies, without and with a huge one. `world.test.ts` starts it.
import { Body, Physics, Transform, World } from 'glyde'

const turning = process.argv[2] === 'turning'
const run = (w: World, p: Physics) => { for (let i = 0; i < 12; i++) p.run(w, 1 / 120) }
const time = (huge: boolean) => {
  const w = new World({ seed: 2 }), p = new Physics({ gravity: { x: 0, y: 0 } })
  if (turning) w.spawn(Transform.with({ x: 1e6, y: 1e6 }), Body.with({ mass: 0, turns: true }))
  if (huge) w.spawn(Transform.with({ y: 5000 }), Body.with({ radius: 4000, mass: 0 }))
  for (let i = 0; i < 3000; i++) w.spawn(Transform.with({ x: w.random() * 1200, y: w.random() * 800 }), Body.with({ radius: 4 }))
  run(w, p)
  const start = performance.now()
  run(w, p)
  return performance.now() - start
}
// The fastest of a few, because one pause for collecting garbage is longer than all of it.
let plain = Infinity, huge = Infinity
for (let i = 0; i < 5; i++) { plain = Math.min(plain, time(false)); huge = Math.min(huge, time(true)) }
console.log(JSON.stringify([plain, huge]))
