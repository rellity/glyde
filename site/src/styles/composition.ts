import { Circle, clamp, type Group, Rect, type Scene, signal } from 'glyde'
import { blinks, COINS, GOLD, GREEN, HIGH, near, ORANGE, type Point, SAFE, SLIMES, SPEED, steer, tell, WIDE, words } from './rules'

// There is one kind of thing, and it can do what the parts can that are put into it.
type Part = (me: Actor, dt: number) => void
class Actor {
  safe = 0
  constructor(readonly body: Group, readonly parts: Part[]) {}
  step(dt: number) { for (const part of this.parts) part(this, dt) }
}

const steered = (way: (from: Point) => Point, speed: number): Part => ({ body }, dt) => {
  const { x, y } = way(body)
  body.x += x * speed * dt
  body.y += y * speed * dt
}
const staysInside: Part = ({ body }) => {
  body.x = clamp(body.x, -WIDE, WIDE)
  body.y = clamp(body.y, -HIGH, HIGH)
}
const patrols = (speed: number): Part => ({ body }, dt) => {
  body.x += speed * dt
  if (Math.abs(body.x) > WIDE) speed = -Math.sign(body.x) * Math.abs(speed)
}
const recovers: Part = (me, dt) => { me.safe = Math.max(0, me.safe - dt) }
const blinking: Part = (me) => { me.body.visible = !blinks(me.safe) }
/** Does something with each of the others that come close. */
const meets = (others: () => Actor[], far: number, then: (other: Actor, me: Actor) => void): Part => (me) => {
  for (const o of others()) if (near(me.body, o.body, far)) then(o, me)
}

function begin(scene: Scene, way: (from: Point) => Point) {
  scene.things.clear()
  const level = { hearts: 3, coins: [] as Actor[], actors: [] as Actor[] }
  const make = (body: Group, ...parts: Part[]) => {
    const actor = new Actor(scene.add(body), parts)
    level.actors.push(actor)
    return actor
  }
  const hit = (_: Actor, hero: Actor) => { if (hero.safe === 0) { level.hearts--; hero.safe = SAFE } }
  const take = (coin: Actor) => { coin.body.remove(); level.coins = level.coins.filter((c) => c !== coin) }

  level.coins = COINS.map((at) => make(new Circle(5, GOLD, at)))
  const slimes = SLIMES.map(({ x, y, speed }) => make(new Rect(20, 14, GREEN, { x, y, radius: 6 }), patrols(speed)))
  // Last, because it looks for the others where they are now.
  make(new Circle(8, ORANGE, { z: 1 }), steered(way, SPEED), staysInside, recovers, meets(() => level.coins, 14, take), meets(() => slimes, 15, hit), blinking)
  return level
}

export const composition = (scene: Scene) => {
  const way = steer(scene), said = signal('')
  let level = begin(scene, way)
  return {
    step(dt: number) {
      if (level.coins.length && level.hearts) for (const a of level.actors) a.step(dt)
      else if (scene.input.pressed('again')) level = begin(scene, way)
      said.value = tell(level.coins.length, level.hearts)
    },
    ui: () => words(() => said.value),
  }
}
