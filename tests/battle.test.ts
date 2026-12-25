import { describe, expect, test } from 'bun:test'
import { animate, Animated, clip, ease, Scene, simulate, Sprite, Transform, tween, type Script, type Task } from '../packages/glyde/src'
import { Quads, KIND, STRIDE } from '../packages/glyde/src/gpu/quads'
import { Sheet } from '../packages/glyde/src/gpu/sheet'
import { Arena } from '../battle/src/arena'
import { waves } from '../battle/src/data'
import { Battle } from '../battle/src/rules'

const loaded = (width: number, height: number, frame: number) =>
  Object.assign(new Sheet('x', { frameWidth: frame, frameHeight: frame }), { width, height })

describe('scripts', () => {
  const log: string[] = []
  const at = (s: Scene) => (s.steps / s.stepRate).toFixed(2)

  test('waits, conditions, parallel parts and values', () => {
    const s = new Scene()
    let open = false
    function* part(name: string, seconds: number): Script<string> { yield seconds; log.push(`${name} ${at(s)}`); return name }
    s.play((function* () {
      yield 0.5
      log.push(`a ${at(s)}`)
      yield [part('b', 0.1), part('c', 0.3)]
      log.push(`d ${at(s)}`)
      log.push(yield* part('e', 0.1))
      yield () => open
      log.push(`f ${at(s)}`)
    })())
    simulate(s, 1.5)
    expect(log.splice(0)).toEqual(['a 0.50', 'b 0.60', 'c 0.80', 'd 0.80', 'e 0.90', 'e'])
    open = true
    simulate(s, 0.1)
    expect(log.splice(0)).toEqual(['f 1.50'])
  })
  test('a script can end its own task, and start another', () => {
    const s = new Scene(), log: string[] = []
    let mind!: Task
    mind = s.play((function* (): Script {
      try {
        yield 0.1
        const first = mind
        mind = s.play((function* (): Script { yield; log.push('second') })())
        first.stop()
        log.push('still here')
        yield
        log.push('never')
      } finally { log.push('cleaned') }
    })())
    for (let i = 0; i < 30; i++) s.tick()
    expect(log).toEqual(['still here', 'cleaned', 'second'])
    expect(s.playing).toBe(false)
  })
  test('tween ends exactly, and stopping runs finally blocks, also in parallel parts', () => {
    const s = new Scene()
    const e = s.world.spawn(Transform)
    s.play(tween(e.get(Transform), { x: 100, y: -3 }, 0.33, ease.out))
    simulate(s, 0.2)
    expect(e.get(Transform).x).toBeGreaterThan(60)
    simulate(s, 0.2)
    expect([e.get(Transform).x, e.get(Transform).y]).toEqual([100, -3])
    const cleaned: string[] = []
    function* held(name: string): Script { try { yield 99 } finally { cleaned.push(name) } }
    const t = s.play((function* () { try { yield [held('a'), held('b')] } finally { cleaned.push('c') } })())
    simulate(s, 0.1)
    t.stop()
    expect(cleaned).toEqual(['a', 'b', 'c'])
  })
})

describe('sprites', () => {
  test('frames, clips, anchors and draw order', () => {
    const s = new Scene()
    const sheet = loaded(64, 32, 16)
    expect(sheet.rect(5)).toEqual([16, 16, 32, 32])
    s.systems = [animate]
    const once = s.world.spawn(Transform.with({ x: 10, y: 20 }), Sprite.with({ sheet, anchorY: 1, z: 2 }), Animated.with({ clip: clip([1, 2], 10, false) }))
    const loop = s.world.spawn(Transform, Sprite.with({ sheet, flip: true, z: 1 }), Animated.with({ clip: clip([0, 3], 10) }))
    simulate(s, 0.25)
    expect([once.get(Sprite).frame, loop.get(Sprite).frame]).toEqual([2, 0])
    const q = new Quads()
    s.paint(q, 1)
    // Drawn by z: the flipped one first, and the feet of the other on its position.
    expect(q.batches).toEqual([{ shader: null, sheet, start: 0, count: 2, program: 0, blend: 'normal', mask: -1 }])
    expect([...q.floats.slice(8, 12)]).toEqual([16, 0, 0, 16])
    expect([...q.floats.slice(STRIDE, STRIDE + 4)]).toEqual([10, 12, 8, 8])
    expect(q.floats[STRIDE + 20]).toBe(KIND.sprite)
  })
})

describe('battle rules', () => {
  /** Random but repeatable. */
  const dice = (seed: number) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647 }

  test('hundreds of battles end, and never break the rules', () => {
    let wins = 0
    const used = new Set<string>()
    for (let seed = 1; seed <= 300; seed++) {
      const b = new Battle(dice(seed * 7919))
      let turns = 0
      for (const [w, wave] of waves.entries()) {
        if (w) b.rest()
        b.begin(wave)
        while (!b.won && !b.lost) {
          if (++turns > 1000) throw new Error('A battle does not end')
          const { actor } = b.next()
          if (!actor.alive) continue
          const order = b.decide(actor)
          used.add(order.skill.name)
          let hits = b.act(order)
          for (let part = 1; part < (order.skill.hits ?? 1); part++) hits = b.act(order, part)
          const joined = [actor]
          for (let o = order, f; (f = b.followUp(o, hits, joined)); o = f) { used.add('Follow-up'); joined.push(f.actor); hits = b.act(f) }
          for (const f of b.all) {
            expect(f.hp.value).toBeWithin(0, f.max.hp + 1)
            expect(f.mp.value).toBeWithin(0, f.max.mp + 1)
            expect(f.gauge.value).toBeWithin(0, 101)
          }
          expect(b.order.value.every((f) => f.alive)).toBe(true)
        }
        if (b.lost) break
      }
      if (b.won) wins++
    }
    console.log(`  auto play wins ${wins} of 300`)
    expect(wins).toBeGreaterThan(150)
    expect(wins).toBeLessThan(290)
    for (const name of ['Last Oath', 'Cinderfall', 'First Light', 'Hoarfrost Stag', 'Lantern Whale', 'Follow-up', 'Inferno', 'Potion']) expect(used).toContain(name)
  })
})

describe('the whole show, without a browser', () => {
  function play(seed: number) {
    const s = new Arena()
    ;(s.world as any).seed = seed
    s.auto.value = true
    let most = 0
    simulate(s, 0.01)
    const cast = new Set<string>()
    for (let i = 0; i < 1200 && !s.ending.value; i++) { simulate(s, 0.5); most = Math.max(most, s.world.count); cast.add(s.message.value) }
    simulate(s, 3)
    return { s, most, cast }
  }
  test('plays to the end, cleans up after itself, and repeats exactly', () => {
    const endings = new Set<string>()
    for (let seed = 1; seed <= 8; seed++) {
      const { s } = play(seed)
      expect(s.ending.value).not.toBeNull()
      endings.add(s.ending.value!)
      expect(s.cinema.value).toBe(false)
      // Sky, ground, 3 markers, the overlay, and the fighters with their shadows. No particles, labels or curtains.
      expect(s.overlay.children).toEqual([])
      expect(s.world.count).toBe(6 + 2 * (3 + s.battle.foes.value.filter((f) => f.alive).length))
      for (const h of s.battle.heroes) if (h.alive) expect(s.actor(h).at.x).toBe(s.actor(h).x)
    }
    expect(endings).toContain('won')
    const a = play(3), b = play(3)
    expect([a.s.steps, a.most, a.s.battle.heroes.map((h) => h.hp.value)]).toEqual([b.s.steps, b.most, b.s.battle.heroes.map((h) => h.hp.value)])
  }, 30_000)
})
