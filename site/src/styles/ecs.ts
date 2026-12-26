import { clamp, type Pen, type Scene, signal } from 'glyde'
import { blinks, COINS, GOLD, GREEN, HIGH, near, ORANGE, SAFE, SLIMES, SPEED, steer, tell, WIDE, words } from './rules'
import { Component, World } from './world'

// Components are data, and what something is follows from which ones it has.
const Place = new Component({ x: 0, y: 0 })
const Look = new Component({ width: 0, height: 0, radius: 0, fill: GOLD as string as `#${string}` })
const Steered = new Component({ speed: SPEED })
const Patrol = new Component({ speed: 0 })
const Coin = new Component({})
const Harm = new Component({ far: 15 })
const Hearts = new Component({ left: 3 })
/** Only for as long as nothing can happen to it. */
const Safe = new Component({ time: SAFE })

function fresh(): World {
  const world = new World()
  for (const at of COINS) world.spawn(Place.with(at), Look.with({ width: 10, height: 10, radius: 5 }), Coin.with())
  for (const { x, y, speed } of SLIMES) world.spawn(Place.with({ x, y }), Look.with({ width: 20, height: 14, radius: 6, fill: GREEN }), Patrol.with({ speed }), Harm.with())
  world.spawn(Place.with(), Look.with({ width: 16, height: 16, radius: 8, fill: ORANGE }), Steered.with(), Hearts.with())
  return world
}

// Systems have the rules. They do not know heroes or slimes, only components.
function steering(world: World, way: ReturnType<typeof steer>, dt: number) {
  for (const [, at, { speed }] of world.each(Place, Steered)) {
    const { x, y } = way(at)
    at.x = clamp(at.x + x * speed * dt, -WIDE, WIDE)
    at.y = clamp(at.y + y * speed * dt, -HIGH, HIGH)
  }
}
function patrolling(world: World, dt: number) {
  for (const [, at, patrol] of world.each(Place, Patrol)) {
    at.x += patrol.speed * dt
    if (Math.abs(at.x) > WIDE) patrol.speed = -Math.sign(at.x) * Math.abs(patrol.speed)
  }
}
function recovering(world: World, dt: number) {
  for (const [entity, safe] of world.each(Safe)) if ((safe.time -= dt) <= 0) world.take(entity, Safe)
}
function collecting(world: World) {
  for (const [, me] of world.each(Place, Steered)) for (const [coin, at] of world.each(Place, Coin)) if (near(at, me, 14)) world.destroy(coin)
}
function hurting(world: World) {
  const safe = new Set([...world.each(Safe)].map(([entity]) => entity))
  for (const [entity, me, hearts] of world.each(Place, Hearts)) {
    if (safe.has(entity) || ![...world.each(Place, Harm)].some(([, at, { far }]) => near(at, me, far))) continue
    hearts.left--
    world.give(entity, Safe.with())
  }
}
function drawing(world: World, g: Pen) {
  const hidden = new Set([...world.each(Safe)].filter(([, { time }]) => blinks(time)).map(([entity]) => entity))
  for (const [entity, { x, y }, { width, height, radius, fill }] of world.each(Place, Look)) if (!hidden.has(entity)) g.rect(x, y, width, height, fill, { radius })
}

export const ecs = (scene: Scene) => {
  const way = steer(scene), said = signal('')
  let world = fresh()
  const hearts = () => [...world.each(Hearts)].reduce((sum, [, { left }]) => sum + left, 0)
  return {
    step(dt: number) {
      if (world.count(Coin) && hearts()) {
        steering(world, way, dt)
        recovering(world, dt)
        patrolling(world, dt)
        collecting(world)
        hurting(world)
      } else if (scene.input.pressed('again')) world = fresh()
      said.value = tell(world.count(Coin), hearts())
    },
    draw: (g: Pen) => drawing(world, g),
    ui: () => words(() => said.value),
  }
}
