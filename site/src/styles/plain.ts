import { clamp, type Pen, type Scene, signal } from 'glyde'
import { blinks, COINS, GOLD, GREEN, HIGH, near, ORANGE, type Point, SAFE, SLIMES, SPEED, steer, tell, WIDE, words } from './rules'

// Data has no functions in it, and functions say what they change.
const fresh = () => ({
  hero: { x: 0, y: 0, safe: 0 },
  coins: COINS.map((c) => ({ ...c })),
  slimes: SLIMES.map((s) => ({ ...s })),
  hearts: 3,
})
type Level = ReturnType<typeof fresh>

function moveHero(hero: Level['hero'], way: Point, dt: number) {
  hero.x = clamp(hero.x + way.x * SPEED * dt, -WIDE, WIDE)
  hero.y = clamp(hero.y + way.y * SPEED * dt, -HIGH, HIGH)
  hero.safe = Math.max(0, hero.safe - dt)
}
function moveSlimes(slimes: Level['slimes'], dt: number) {
  for (const s of slimes) {
    s.x += s.speed * dt
    if (Math.abs(s.x) > WIDE) s.speed = -Math.sign(s.x) * Math.abs(s.speed)
  }
}
function collect(level: Level) {
  level.coins = level.coins.filter((c) => !near(c, level.hero, 14))
}
function hurt(level: Level) {
  const { hero, slimes } = level
  if (hero.safe > 0 || !slimes.some((s) => near(s, hero, 15))) return
  level.hearts--
  hero.safe = SAFE
}
function draw(g: Pen, { hero, coins, slimes }: Level) {
  for (const c of coins) g.circle(c.x, c.y, 5, GOLD)
  for (const s of slimes) g.rect(s.x, s.y, 20, 14, GREEN, { radius: 6 })
  if (!blinks(hero.safe)) g.circle(hero.x, hero.y, 8, ORANGE)
}

export const plain = (scene: Scene) => {
  const way = steer(scene), said = signal('')
  let level = fresh()
  return {
    step(dt: number) {
      if (level.coins.length && level.hearts) {
        moveHero(level.hero, way(level.hero), dt)
        moveSlimes(level.slimes, dt)
        collect(level)
        hurt(level)
      } else if (scene.input.pressed('again')) level = fresh()
      said.value = tell(level.coins.length, level.hearts)
    },
    draw: (g: Pen) => draw(g, level),
    ui: () => words(() => said.value),
  }
}
