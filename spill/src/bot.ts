import { HEIGHT, WIDTH } from './arenas'
import { FREE, WALL, type Court, type Roller } from './court'

export type Level = 'easy' | 'hard'
const LEVELS = {
  easy: { think: 0.7, looks: 5, dash: 0.25, lazy: 0.75 },
  hard: { think: 0.3, looks: 16, dash: 0.8, lazy: 1 },
}

/** Plays like a person: it looks at a few places, and goes where most is to be had. */
export class Bot {
  private left = 0
  private to: { x: number; y: number }
  private stuck = 0
  constructor(private court: Court, readonly me: Roller, private level: Level) { this.to = { x: me.x, y: me.y } }

  step(dt: number): void {
    const { me, to, court } = this, how = LEVELS[this.level]
    this.left -= dt
    this.stuck = Math.hypot(me.vx, me.vy) < 25 && me.dizzy === 0 && !me.pipe ? this.stuck + dt : 0
    if (this.left <= 0 || this.stuck > 0.4 || Math.hypot(to.x - me.x, to.y - me.y) < 14) this.think(how)
    const dx = this.to.x - me.x, dy = this.to.y - me.y, far = Math.hypot(dx, dy) || 1
    me.wish.x = dx / far * how.lazy
    me.wish.y = dy / far * how.lazy
    me.wish.dash = false
    if (me.rest > 0 || court.random() > how.dash * dt * 12) return
    // Somebody right in front of it.
    me.wish.dash = court.rollers.some((r) => {
      if (r === me || r.pipe || r.dizzy > 0) return false
      const x = r.x - me.x, y = r.y - me.y, d = Math.hypot(x, y)
      return d < 75 && (x * dx + y * dy) / d / far > 0.94
    })
  }

  private think({ think, looks }: { think: number; looks: number }): void {
    const { me, court } = this
    this.left = think * (0.7 + court.random() * 0.6)
    this.stuck = 0
    let best = -Infinity
    const consider = (x: number, y: number, more: number) => {
      const far = Math.hypot(x - me.x, y - me.y)
      if (far < 30 || !court.clear(me.x, me.y, x, y)) return
      // What it would get on the way there.
      let gain = more
      const steps = Math.ceil(far / 12)
      for (let i = 1; i <= steps; i++) {
        const under = court.at(me.x + (x - me.x) * i / steps, me.y + (y - me.y) * i / steps)
        gain += under === me.id ? 0 : under === FREE ? 1 : under === WALL ? 0 : 1.25
      }
      const value = gain / (far + 40) + court.random() * 0.012
      if (value > best) { best = value; this.to = { x, y } }
    }
    for (let i = 0; i < looks; i++) {
      const a = court.random() * Math.PI * 2, far = 40 + court.random() * 190
      consider(Math.max(20 - WIDTH / 2, Math.min(WIDTH / 2 - 20, me.x + Math.cos(a) * far)), Math.max(20 - HEIGHT / 2, Math.min(HEIGHT / 2 - 20, me.y + Math.sin(a) * far)), 0)
    }
    // In the dark it sees as little as everyone.
    for (const item of court.items) if (!court.arena.dark || Math.hypot(item.x - me.x, item.y - me.y) < 90) consider(item.x, item.y, looks > 8 ? 14 : 5)
    if (best === -Infinity) { const a = court.random() * Math.PI * 2; this.to = { x: me.x + Math.cos(a) * 60, y: me.y + Math.sin(a) * 60 } }
  }
}
