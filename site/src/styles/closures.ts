import { Circle, clamp, Rect, type Scene, signal } from 'glyde'
import { blinks, COINS, GOLD, GREEN, HIGH, near, ORANGE, type Point, SAFE, SLIMES, SPEED, steer, tell, WIDE, words } from './rules'

// A function makes a thing. What it needs to remember stays inside, and it gives back what others may do with it.
function makeHero(scene: Scene, way: (from: Point) => Point) {
  const body = scene.add(new Circle(8, ORANGE, { z: 1 }))
  let safe = 0, hearts = 3
  return {
    walk(dt: number) {
      const { x, y } = way(body)
      body.x = clamp(body.x + x * SPEED * dt, -WIDE, WIDE)
      body.y = clamp(body.y + y * SPEED * dt, -HIGH, HIGH)
      safe = Math.max(0, safe - dt)
      body.visible = !blinks(safe)
    },
    touches: (at: Point, far: number) => near(body, at, far),
    hit() {
      if (safe > 0) return
      hearts--
      safe = SAFE
      body.visible = !blinks(safe)
    },
    hearts: () => hearts,
  }
}

function makeSlime(scene: Scene, { x, y, speed }: Point & { speed: number }) {
  const body = scene.add(new Rect(20, 14, GREEN, { x, y, radius: 6 }))
  return {
    at: body as Point,
    walk(dt: number) {
      body.x += speed * dt
      if (Math.abs(body.x) > WIDE) speed = -Math.sign(body.x) * Math.abs(speed)
    },
  }
}

function makeLevel(scene: Scene, way: (from: Point) => Point) {
  scene.things.clear()
  let coins = COINS.map((at) => scene.add(new Circle(5, GOLD, at)))
  const slimes = SLIMES.map((s) => makeSlime(scene, s)), hero = makeHero(scene, way)
  return {
    over: () => coins.length === 0 || hero.hearts() === 0,
    says: () => tell(coins.length, hero.hearts()),
    step(dt: number) {
      hero.walk(dt)
      for (const s of slimes) s.walk(dt)
      for (const c of coins) if (hero.touches(c, 14)) c.remove()
      coins = coins.filter((c) => c.alive)
      if (slimes.some((s) => hero.touches(s.at, 15))) hero.hit()
    },
  }
}

export const closures = (scene: Scene) => {
  const way = steer(scene), said = signal('')
  let level = makeLevel(scene, way)
  return {
    step(dt: number) {
      if (!level.over()) level.step(dt)
      else if (scene.input.pressed('again')) level = makeLevel(scene, way)
      said.value = level.says()
    },
    ui: () => words(() => said.value),
  }
}
