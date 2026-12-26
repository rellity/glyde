import { clamp, type Pen, type Scene, signal } from 'glyde'
import { blinks, COINS, GOLD, GREEN, HIGH, near, ORANGE, type Point, SAFE, SLIMES, SPEED, steer, tell, WIDE, words } from './rules'

// Nothing is ever changed: each function takes a state and gives a new one.
interface Hero extends Readonly<Point> { readonly safe: number }
interface Slime extends Readonly<Point> { readonly speed: number }
interface State { readonly hero: Hero; readonly coins: readonly Point[]; readonly slimes: readonly Slime[]; readonly hearts: number }
/** What happens from outside in one step. */
interface Now { readonly way: Point; readonly again: boolean; readonly dt: number }
type Rule = (state: State, now: Now) => State

const start: State = { hero: { x: 0, y: 0, safe: 0 }, coins: COINS, slimes: SLIMES, hearts: 3 }
const inOrder = (...rules: Rule[]): Rule => (state, now) => rules.reduce((s, rule) => rule(s, now), state)

const walk: Rule = (s, { way, dt }) => ({
  ...s,
  hero: {
    x: clamp(s.hero.x + way.x * SPEED * dt, -WIDE, WIDE),
    y: clamp(s.hero.y + way.y * SPEED * dt, -HIGH, HIGH),
    safe: Math.max(0, s.hero.safe - dt),
  },
})
const patrol = (dt: number) => (s: Slime): Slime => {
  const x = s.x + s.speed * dt
  return { ...s, x, speed: Math.abs(x) > WIDE ? -Math.sign(x) * Math.abs(s.speed) : s.speed }
}
const wander: Rule = (s, { dt }) => ({ ...s, slimes: s.slimes.map(patrol(dt)) })
const collect: Rule = (s) => ({ ...s, coins: s.coins.filter((c) => !near(c, s.hero, 14)) })
const hurt: Rule = (s) =>
  s.hero.safe > 0 || !s.slimes.some((o) => near(o, s.hero, 15)) ? s : { ...s, hearts: s.hearts - 1, hero: { ...s.hero, safe: SAFE } }

const play = inOrder(walk, wander, collect, hurt)
const update: Rule = (s, now) => (s.coins.length && s.hearts ? play(s, now) : now.again ? start : s)

const draw = (g: Pen, { hero, coins, slimes }: State) => {
  coins.forEach((c) => g.circle(c.x, c.y, 5, GOLD))
  slimes.forEach((s) => g.rect(s.x, s.y, 20, 14, GREEN, { radius: 6 }))
  if (!blinks(hero.safe)) g.circle(hero.x, hero.y, 8, ORANGE)
}

// The only place where something changes.
export const functional = (scene: Scene) => {
  const state = signal(start), way = steer(scene)
  return {
    step: (dt: number) => { state.value = update(state.value, { way: way(state.value.hero), again: scene.input.pressed('again'), dt }) },
    draw: (g: Pen) => draw(g, state.value),
    ui: () => words(() => tell(state.value.coins.length, state.value.hearts)),
  }
}
