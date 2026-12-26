import { Circle, clamp, computed, Rect, type Scene, signal } from 'glyde'
import { blinks, COINS, GOLD, GREEN, HIGH, near, ORANGE, type Point, SAFE, SLIMES, SPEED, steer, tell, WIDE, words } from './rules'

// Things tell what happens, and do not know who listens. That is all it takes:
type Events<T> = { on<K extends keyof T>(name: K, fn: (what: T[K]) => void): void; emit<K extends keyof T>(name: K, what: T[K]): void }
function events<T>(): Events<T> {
  const all = new Map<keyof T, ((what: any) => void)[]>()
  return {
    on: (name, fn) => { all.set(name, [...all.get(name) ?? [], fn]) },
    emit: (name, what) => { for (const fn of all.get(name) ?? []) fn(what) },
  }
}
interface Happens { begin: null; step: number; moved: Point; coin: Circle; slime: Point; hurt: null }
type Bus = Events<Happens>

function hero(scene: Scene, bus: Bus) {
  const body = new Circle(8, ORANGE, { z: 1 }), way = steer(scene)
  let safe = 0
  bus.on('begin', () => { safe = 0; scene.add(Object.assign(body, { x: 0, y: 0, visible: true })) })
  bus.on('step', (dt) => {
    const { x, y } = way(body)
    body.x = clamp(body.x + x * SPEED * dt, -WIDE, WIDE)
    body.y = clamp(body.y + y * SPEED * dt, -HIGH, HIGH)
    safe = Math.max(0, safe - dt)
    bus.emit('moved', body)
    body.visible = !blinks(safe)
  })
  bus.on('slime', () => { if (safe === 0) { safe = SAFE; bus.emit('hurt', null) } })
}
function slimes(scene: Scene, bus: Bus) {
  let all: { body: Rect; speed: number }[] = []
  bus.on('begin', () => { all = SLIMES.map(({ x, y, speed }) => ({ body: scene.add(new Rect(20, 14, GREEN, { x, y, radius: 6 })), speed })) })
  bus.on('step', (dt) => {
    for (const s of all) {
      s.body.x += s.speed * dt
      if (Math.abs(s.body.x) > WIDE) s.speed = -Math.sign(s.body.x) * Math.abs(s.speed)
    }
  })
  bus.on('moved', (hero) => { for (const { body } of all) if (near(body, hero, 15)) bus.emit('slime', body) })
}
function coins(scene: Scene, bus: Bus) {
  let all: Circle[] = []
  bus.on('begin', () => { all = COINS.map((at) => scene.add(new Circle(5, GOLD, at))) })
  bus.on('moved', (hero) => {
    const taken = all.filter((c) => near(c, hero, 14))
    all = all.filter((c) => !taken.includes(c))
    for (const c of taken) { c.remove(); bus.emit('coin', c) }
  })
}
/** Signals are events that remember their value, so the words and `over` follow by themselves. */
function score(bus: Bus) {
  const left = signal(0), hearts = signal(0)
  bus.on('begin', () => { left.value = COINS.length; hearts.value = 3 })
  bus.on('coin', () => { left.value-- })
  bus.on('hurt', () => { hearts.value-- })
  return { over: computed(() => left.value === 0 || hearts.value === 0), says: computed(() => tell(left.value, hearts.value)) }
}

export const listening = (scene: Scene) => {
  const bus = events<Happens>(), { over, says } = score(bus)
  coins(scene, bus)
  // Before the hero, who asks where they are.
  slimes(scene, bus)
  hero(scene, bus)
  bus.emit('begin', null)
  return {
    step(dt: number) {
      if (!over.peek()) bus.emit('step', dt)
      else if (scene.input.pressed('again')) { scene.things.clear(); bus.emit('begin', null) }
    },
    ui: () => words(() => says.value),
  }
}
