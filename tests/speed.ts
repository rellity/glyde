// Prints how long a step takes with 3000 small bodies, without and with a huge one. `world.test.ts` starts it.
import { Physics, random } from 'glyde'

const turning = process.argv[2] === 'turning'
const run = (p: Physics) => { for (let i = 0; i < 12; i++) p.step(1 / 120) }
const time = (huge: boolean) => {
  const dice = random(2), p = new Physics({ gravity: { x: 0, y: 0 } })
  if (turning) p.add({ x: 1e6, y: 1e6 }, { mass: 0, turns: true })
  if (huge) p.add({ x: 0, y: 5000 }, { radius: 4000, mass: 0 })
  for (let i = 0; i < 3000; i++) p.add({ x: dice() * 1200, y: dice() * 800 }, { radius: 4 })
  run(p)
  const start = performance.now()
  run(p)
  return performance.now() - start
}
// The fastest of a few, because one pause for collecting garbage is longer than all of it.
let plain = Infinity, huge = Infinity
for (let i = 0; i < 5; i++) { plain = Math.min(plain, time(false)); huge = Math.min(huge, time(true)) }
console.log(JSON.stringify([plain, huge]))
