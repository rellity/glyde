import { describe, expect, test } from 'bun:test'
import { ALL_RECIPES, GUILDS, needsOf, recipeOf, RECIPES, type RecipeId } from '../laststop/src/guilds'
import { ALL_ITEMS, FOODS, illegal, ITEMS, processed, PUMP, worth } from '../laststop/src/items'
import { ALL_SITES, SITES } from '../laststop/src/places'
import { clean, dirty, invited, menace, sellDark, trouble, type Encounter } from '../laststop/src/crime'
import { ALL_WORKS, build, canBuild, hide, preserve, timesBuilt, unhide, worksNeeds } from '../laststop/src/home'
import { donate, fallIll, helps, ill, mood, sold } from '../laststop/src/life'
import {
  add, agrees, best, canMake, canScrap, canSend, canSpend, comeHome, counter, deliver, emptyOffer, enough, giveToPump, guestsToday, has, inspect, joinGuild, knownSites, learnRecipe, lessonPrice, levelOf, lootFor, loadOf, make, newGame, appraise, judgeOwn, judgeWare, put, roll, shown,
  offer, orderable, orderIt, recipesOf, scrap, send, SHOP_HOURS, sides, sleep, spend, take, takeLesson, talk, use, wantIt, type Guest, type Offer, type State,
} from '../laststop/src/rules'

import { Anvil } from '../laststop/src/bench/anvil'
import { Dismantling } from '../laststop/src/bench/dismantling'
import { Needle } from '../laststop/src/bench/needle'
import { Pans } from '../laststop/src/bench/pans'
import { Scale } from '../laststop/src/bench/scale'
import { Still } from '../laststop/src/bench/still'
import { Wiring } from '../laststop/src/bench/wiring'
import type { Handwork, Tools } from '../laststop/src/bench/work'

/** Trades like somebody who looks at the numbers, but does not know the future. */
function trade(s: State, g: Guest, wanted: (id: keyof typeof ITEMS) => number) {
  if (g.patience > 2) talk(s, g)
  for (let round = 0; round < 3; round++) {
    const o: Offer = emptyOffer()
    // Whatever is worth more to us than it costs.
    g.wares.forEach((w, ware) => { if (w.n && !illegal(w.id) && !(w.hot && w.seen) && wanted(w.id) > 0.8) o.get.push({ ware, n: Math.min(w.n, 2) }) })
    const spare = shown(s.stock).filter((k) => !dirty(k) && wanted(k.id) < 1.2 && !PUMP.includes(k.id)).sort((a, b) => wantIt(s, g, b.id, b.q) / worth(b.id, b.q) - wantIt(s, g, a.id, a.q) / worth(a.id, a.q))
    if (!o.get.length) {
      const k = spare.find((k) => wantIt(s, g, k.id, k.q) / worth(k.id, k.q) > 1.1)
      if (!k || g.chits < 3) return
      o.give.push({ id: k.id, q: k.q, hot: k.hot, n: 1 })
      o.chitsGot = Math.min(g.chits, Math.floor(wantIt(s, g, k.id, k.q) / 1.3))
    } else for (const k of spare) { if (agrees(s, g, o)) break; if (wantIt(s, g, k.id, k.q) > worth(k.id, k.q) * 0.9) o.give.push({ id: k.id, q: k.q, hot: k.hot, n: 1 }) }
    if (!agrees(s, g, o)) { const c = counter(s, g, o); if (c && 'chits' in c && c.chits < s.chits - 15) o.chitsGiven += c.chits; else if (c && 'add' in c) o.give.push(c.add) }
    if (!agrees(s, g, o) || offer(s, g, o) !== 'deal') return
  }
}
/** Only what is possible, and rather not the last one, which is mostly the dangerous one. */
const answer = (e: Encounter, first = 0) => { const can = e.choices.filter((c) => c.can !== false); return can[Math.min(first, can.length - 1)].do() }

const goals = (s: State) => (['controller', 'rotor', 'ceramic'] as const).filter((r) => !s.given.includes(r) && has(s, r) < 1 && !s.orders.some((o) => o.recipe === r) && !s.cooking.some((c) => c.recipe === r))
function play(seed: number, skill = 0.7): State {
  const s = newGame(seed)
  const fee = () => 12 + s.day
  const plan = (['engineers', 'hammerhall', 'stillhouse'] as const)
  const spares = (r: RecipeId) => needsOf(r).every(([id, n]) => has(s, id) - n >= goals(s).reduce((m, g) => m + (g === r ? 0 : recipeOf(g).needs[id] ?? 0), 0))
  const wantedNow = (id: keyof typeof ITEMS): number => {
    const eats = ['can', 'meat', 'mushrooms', 'jerky', 'stew'] as const, drinks = ['water', 'dirty', 'tea'] as const
    if ((eats as readonly string[]).includes(id) && eats.reduce((n, e) => n + has(s, e), 0) < 4) return 2
    if ((drinks as readonly string[]).includes(id) && drinks.reduce((n, e) => n + has(s, e), 0) < 4) return 2.5
    if (PUMP.includes(id)) return 9
    // For the three parts it keeps what they take, and for the rest a little.
    const great = goals(s).reduce((n, r) => n + (recipeOf(r).needs[id] ?? 0), 0)
    if (great && has(s, id) < great) return 1.6
    // A guild that builds for friends needs something to build it from.
    const uses = s.recipes.reduce((n, r) => Math.max(n, recipeOf(r).needs[id] ?? 0), 0)
    return uses && has(s, id) < uses + great ? 1.3 : 0.8
  }
  while (!s.over) {
    for (const p of PUMP) giveToPump(s, p)
    if (s.over) break
    for (const j of [...s.jobs]) if (has(s, j.id) >= j.n) deliver(s, j)
    for (const k of [...s.stock]) if (helps(s, k.id)) use(s, k.id)
    if (s.health < 60) for (const id of ['bandage', 'painkiller'] as const) use(s, id)
    if (s.rads > 40) use(s, 'radtabs')
    for (const k of [...s.stock].filter(dirty)) if (invited(s)) sellDark(s, k); else if (!hide(s, k)) take(s, k.id, k.n, k.q, !!k.hot)
    // Hands, if there is money.
    const hand = s.hands[0]
    if (hand && s.chits > 60) send(s, hand, [...knownSites(s)].filter((p) => SITES[p].danger < 0.45).at(-1)!, ['knife'])
    for (const g of plan) if (!s.member.includes(g) && s.chits > GUILDS[g].fee + fee()) joinGuild(s, g)
    for (const r of goals(s)) if (orderable(s, r) && enough(s, r)) orderIt(s, r)
    for (const g of s.member) for (const r of recipesOf(g)) if (s.chits > recipeOf(r).price + fee() && (recipeOf(r).makes !== 'controller' || !s.given.includes('controller'))) learnRecipe(s, r)
    for (const w of ALL_WORKS) if (s.chits > 50 && w !== 'room' && (worksNeeds(w).every(([id, n]) => has(s, id) - n > 2 || goals(s).every((g) => !recipeOf(g).needs[id])) || ['kiln', 'testbench'].includes(w))) build(s, w)
    // The great works first, and the most valuable after them.
    const makes = [...s.recipes].sort((a, b) => worth(recipeOf(b).makes) * recipeOf(b).n - worth(recipeOf(a).makes) * recipeOf(a).n)
    for (const r of makes) if (canMake(s, r) && (goals(s).includes(r as 'rotor') || spares(r)) && (PUMP.includes(recipeOf(r).makes) ? !s.given.includes(recipeOf(r).makes) : has(s, recipeOf(r).makes) < 3)) make(s, r, skill)
    for (const id of ALL_ITEMS) if (canScrap(s, id)) scrap(s, id, ITEMS[id].parts!.map((_, i) => (i * 7 + s.day) % 10 < skill * 10))
    if (canSpend(s, SHOP_HOURS)) { spend(s, SHOP_HOURS); for (const g of guestsToday(s)) { const t = trouble(s); if (t) answer(t); if (s.over) break; trade(s, g, wantedNow) } }
    const site = knownSites(s).filter((p) => SITES[p].danger < 0.45)[s.day % knownSites(s).length]
    if (site && s.health > 55 && s.rads < 50 && canSpend(s, SITES[site].hours) && s.news !== 'storm') {
      const bag = [], room = loadOf(s); let load = 0
      while (load < room) { const l = lootFor(s, site); load += ITEMS[l.id].weight; bag.push(l) }
      comeHome(s, site, bag, SITES[site].rads * 14, SITES[site].danger * 16)
    }
    // One trade at a time, and the council's money stays in the box.
    const open = plan.filter((g) => levelOf(s, g) < 4 && goals(s).some((r) => recipeOf(r).guild === g)).sort((a, b) => s.practice[b] - s.practice[a])
    if (open.length && s.chits > lessonPrice(s, open[0]) + fee()) takeLesson(s, open[0])
    sleep(s)
  }
  return s
}

describe('Last Stop', () => {
  test('its lists fit together', () => {
    const made = new Set(ALL_RECIPES.map((r) => recipeOf(r).makes))
    for (const p of PUMP) expect(made.has(p)).toBe(true)
    const loot = new Set(ALL_SITES.flatMap((p) => [...SITES[p].loot, ...SITES[p].prize]))
    for (const r of ALL_RECIPES) {
      for (const [id] of needsOf(r)) expect(ITEMS[id] && (loot.has(id) || made.has(id) || ['meat', 'mushrooms', 'herbs'].includes(id))).toBe(true)
      // Work has to be worth it.
      const cost = needsOf(r).reduce((sum, [id, n]) => sum + ITEMS[id].value * n, 0)
      expect([r, ITEMS[recipeOf(r).makes].value * recipeOf(r).n > cost * 1.05]).toEqual([r, true])
    }
    for (const r of Object.keys(RECIPES) as RecipeId[]) expect(recipeOf(r).level).toBeLessThan(5)
  })
  test('the same seed gives the same life', () => {
    expect(JSON.stringify(play(5))).toBe(JSON.stringify(play(5)))
    expect(JSON.stringify(play(5))).not.toBe(JSON.stringify(play(6)))
  })
  test('can be won, but not by everyone', () => {
    const count: Record<string, number> = {}, days: number[] = [], worthOf: number[] = []
    for (let seed = 1; seed <= 100; seed++) { const s = play(seed * 77); count[s.over!] = (count[s.over!] ?? 0) + 1; if (s.over === 'won') days.push(s.day); worthOf.push(s.stats.earned) }
    
    days.sort((a, b) => a - b)
    console.log(`  a careful player: ${JSON.stringify(count)}, won on day ${days[0]} to ${days.at(-1)}, mostly ${days[days.length >> 1]}`)
    expect(count.won ?? 0).toBeGreaterThan(30)
  })
  test('nobody gives something for nothing', () => {
    const s = newGame(3), [g] = guestsToday(s), o = emptyOffer()
    expect(agrees(s, g, o)).toBe(false)
    o.get.push({ ware: 0, n: 1 })
    expect(agrees(s, g, o)).toBe(false)
    const before = g.patience
    expect(offer(s, g, o)).toBe('no')
    expect(g.patience).toBe(before - 1)
    s.chits = 500
    const c = counter(s, g, o)!
    if ('chits' in c) o.chitsGiven = c.chits; else o.give.push(c.add)
    expect(agrees(s, g, o)).toBe(true)
    const { theirs } = sides(s, g, o), n = has(s, g.wares[0].id)
    expect(theirs).toBeGreaterThan(0)
    const gave = o.give.filter((k) => k.id === g.wares[0].id).length
    expect(offer(s, g, o)).toBe('deal')
    expect(has(s, g.wares[0].id)).toBe(n + 1 - gave)
  })
  test('looking closely finds what is worn or stolen', () => {
    const s = newGame(1), g: Guest = { key: 1, kind: 'gambler', name: 'X', seed: 1, wants: [], need: null, wares: [{ id: 'radio', q: 1, looks: 2, n: 1 }, { id: 'ring', q: 1, looks: 1, n: 1, hot: true }], chits: 0, patience: 3, greed: 0.2, talked: false }
    expect(inspect(s, g, 0)).toBe('bad')
    expect(g.wares[0].looks).toBe(1)
    expect(inspect(s, g, 1)).toBe('stolen')
    expect(g.wares[1].seen).toBe(true)
  })
  test('imitations look like the real thing until somebody looks closely', () => {
    const s = newGame(1), g: Guest = { key: 1, kind: 'gambler', name: 'X', seed: 1, wants: [], need: null, wares: [{ id: 'antibiotic', q: 1, looks: 1, n: 1, fake: true }], chits: 0, patience: 3, greed: 0, talked: false }
    s.chits = 100
    add(s, 'antibiotic')
    expect(offer(s, g, { ...emptyOffer(), get: [{ ware: 0, n: 1 }], chitsGiven: 50 })).toBe('deal')
    expect(shown(s.stock).filter((k) => k.id === 'antibiotic')).toEqual([{ id: 'antibiotic', q: 1, n: 2 }])
    while (has(s, 'antibiotic') === 2) judgeOwn(s, shown(s.stock).find((k) => k.id === 'antibiotic')!, false)
    expect(shown(s.stock).filter((k) => k.id === 'antibiotic').map((k) => !!k.fake).sort()).toEqual([false, true])
    expect(has(s, 'antibiotic')).toBe(1)
    fallIll(s, 'fever')
    expect(use(s, 'antibiotic')).toContain('Fever')
    // Taken without looking, it does nothing.
    put(s.stock, { id: 'antibiotic', q: 1, n: 1, fake: true })
    fallIll(s, 'fever')
    expect(use(s, 'antibiotic')).toContain('chalk')
    expect(ill(s, 'fever')).toBe(true)
    // An honest look at their wares makes them cheap.
    g.wares[0].n = 1
    expect(judgeWare(s, g, 0, false)).toBe('right')
    expect(sides(s, g, { ...emptyOffer(), get: [{ ware: 0, n: 1 }] }).theirs).toBeLessThan(10)
    g.asks = { id: 'ring', fake: false, pay: 9 }
    const before = s.chits
    expect(appraise(s, g, true)).toBe(true)
    expect(s.chits).toBe(before + 9)
  })
  test('stolen things are kept apart, and get lost in the work', () => {
    const s = newGame(1)
    add(s, 'cloth', 1, 1, true)
    expect(s.stock.filter((k) => k.id === 'cloth').map((k) => [k.n, !!k.hot])).toEqual([[3, false], [1, true]])
    make(s, 'bandage', 0.6)
    expect(s.stock.some((k) => k.hot)).toBe(false)
    expect(s.stock.find((k) => k.id === 'bandage')!.hot).toBeUndefined()
    s.cartel = 1
    add(s, 'ring', 1, 1, true)
    expect(clean(s, s.stock.find((k) => k.hot)!)).toBe(true)
    expect(s.stock.some(dirty)).toBe(false)
  })
  test('the Wardens find what is on the shelf, but not what is under the floor', () => {
    const s = newGame(1)
    add(s, 'pistol')
    s.news = 'sweep'
    hide(s, s.stock.find((k) => k.id === 'pistol')!)
    expect(has(s, 'pistol')).toBe(0)
    expect(answer(trouble(s)!)).toContain('find a shop')
    expect(s.strikes).toBe(0)
    unhide(s, s.hidden[0])
    s.log = []
    expect(answer(trouble(s)!)).toContain('first time')
    expect([s.strikes, has(s, 'pistol'), s.hidden.length]).toEqual([1, 0, 0])
    for (let i = 0; i < 2; i++) { add(s, 'dust'); s.log = []; answer(trouble(s)!) }
    expect(s.over).toBe('exile')
  })
  test('every answer to everybody does something sensible', () => {
    for (let seed = 1; seed < 400; seed++) {
      const s = newGame(seed)
      s.day = 8; s.heat = seed % 100; s.chits = seed % 60; s.cartel = seed % 11 - 5
      for (const id of ALL_ITEMS) if ((seed * 7 + id.length) % 5 === 0) add(s, id)
      const kinds = ['dogs', 'raider', 'stranger', 'floor', 'cache'] as const
      const e = seed % 2 ? trouble(s) : menace(s, kinds[seed % 5], () => {}, () => 'Found.', () => {})
      if (!e) continue
      const can = e.choices.filter((c) => c.can !== false)
      expect(can.length).toBeGreaterThan(0)
      expect(can[seed % can.length].do().length).toBeGreaterThan(5)
      expect(s.chits).toBeGreaterThanOrEqual(0)
      expect(s.stock.every((k) => k.n > 0) && s.hidden.every((k) => k.n > 0)).toBe(true)
    }
  })
  test('some work stays in the equipment overnight', () => {
    const s = newGame(4)
    s.recipes.push('jerky')
    add(s, 'meat', 6); add(s, 'charcoal', 5); add(s, 'scrap', 9)
    expect(canMake(s, 'jerky')).toBe(false)
    build(s, 'smoker')
    expect(make(s, 'jerky', 0.9)).toEqual({ id: 'jerky', n: 2, q: 2, tomorrow: true })
    expect([has(s, 'jerky'), canMake(s, 'jerky')]).toEqual([0, false])
    sleep(s)
    expect([s.cooking.length, canMake(s, 'jerky')]).toEqual([0, true])
    expect(has(s, 'jerky')).toBeGreaterThan(0)
  })
  test('any food can be fried or freeze-dried, and a cool box makes drinks worth more', () => {
    const s = newGame(4), [g] = guestsToday(s)
    expect(preserve(s, 'can', 'fried')).toBe(0)
    s.built.push('fryer', 'dryer')
    add(s, 'fat', 9); add(s, 'mushrooms', 6)
    for (const food of FOODS) { add(s, food, 3); expect(preserve(s, food, 'fried')).toBe(3); expect(ITEMS[processed(food, 'fried')].value).toBeGreaterThan(ITEMS[food].value) }
    expect([has(s, 'fried_mushrooms'), has(s, 'mushrooms')]).toEqual([3, 6])
    expect(preserve(s, 'mushrooms', 'dried')).toBe(3)
    expect(preserve(s, 'mushrooms', 'dried')).toBe(0)
    sleep(s)
    expect(has(s, 'dried_mushrooms')).toBe(3)
    const warm = wantIt(s, g, 'cola', 1), bread = wantIt(s, g, 'can', 1)
    s.built.push('cooler')
    expect(wantIt(s, g, 'cola', 1)).toBeCloseTo(warm * 1.33)
    expect(wantIt(s, g, 'can', 1)).toBe(bread)
  })
  test('illness, and what people want', () => {
    const s = newGame(4)
    fallIll(s, 'fever')
    add(s, 'antibiotic')
    expect(use(s, 'antibiotic')).toContain('Fever')
    expect(ill(s, 'fever')).toBe(false)
    const before = mood(s, 'antibiotic')
    s.sick = 100
    const now = mood(s, 'antibiotic')
    expect(now).toBeGreaterThan(before * 1.2)
    sold(s, 'antibiotic', 4)
    expect(mood(s, 'antibiotic')).toBeLessThan(now * 0.8)
    add(s, 'antibiotic')
    donate(s, 'antibiotic')
    expect(s.sick).toBeLessThan(90)
  })
  test('orders, hands and nights', () => {
    const s = newGame(9)
    s.chits = 400
    joinGuild(s, 'needlerow')
    add(s, 'cloth', 10); add(s, 'thread', 3)
    expect(orderIt(s, 'coat')).toBe(true)
    expect(enough(s, 'coat')).toBe(true)
    s.news = 'quiet'
    const [h] = s.hands
    expect(canSend(s, h, 'kettle')).toBe(true)
    expect(send(s, h, 'kettle', ['knife'])).toBe(true)
    expect(has(s, 'knife')).toBe(0)
    sleep(s)
    expect(has(s, 'coat')).toBe(1)
    expect(s.trips.length).toBe(0)
    expect(s.report.some((r) => r.includes(h.name))).toBe(true)
    add(s, 'scrap', 9)
    expect(canBuild(s, 'lock') || has(s, 'wire') < 1).toBe(true)
    add(s, 'wire')
    expect(build(s, 'lock')).toBe(true)
    expect([timesBuilt(s, 'lock'), best(s, 'coat')]).toEqual([1, 1])
    take(s, 'coat')
  })
})

describe('handiwork', () => {
  const tools = (seed: number, hard: number): Tools => { const s = { seed } as State; return { hard, dice: () => roll(s), sound: () => {} } }
  const wait = (w: Handwork, seconds: number, each?: () => void) => { for (let i = 0; i < seconds * 120 && w.score === null; i++) { w.step(1 / 120); each?.() } }
  /** Somebody who knows how, and somebody who only touches it. */
  const hands: Record<string, (seed: number, hard: number) => Handwork> = {
    wiring: (seed, hard) => {
      const w = new Wiring(tools(seed, hard)), at = (c: { x: number; y: number }): [number, number] => [(c.x - 3) * 52, (c.y - 2.5) * 52]
      expect(w.pairs.length).toBeGreaterThan(2)
      w.ways.forEach((way, i) => { w.down(...at(way[0])); for (const c of way) w.move(...at(c)); w.up(); expect(w.joined(i)).toBe(true) })
      for (const c of w.pairs.flat()) { w.down(...at(c)); wait(w, (0.86 - (0.3 - hard * 0.16) / 2) / (0.6 + hard * 0.35)); w.up() }
      wait(w, 3)
      return w
    },
    dismantling: (seed, hard) => {
      const w = new Dismantling(tools(seed, hard), 'oldradio', ITEMS.oldradio.parts!)
      for (const s of w.screws) { w.down(s.x + 20, s.y); for (let i = 1; s.state === 'in' && i < 4000; i++) { const a = i * 0.012; w.move(s.x + Math.cos(a) * 20, s.y + Math.sin(a) * 20); w.step(1 / 120) } w.up() }
      wait(w, 1)
      for (const p of w.parts) { for (const c of [...p.cables]) w.down(c.x, c.y); w.down(p.x, p.y); w.move(p.x * 0 + 180, 0); w.up() }
      wait(w, 2)
      return w
    },
    still: (seed, hard) => {
      const w = new Still(tools(seed, hard))
      wait(w, 30, () => { if (w.pressure > 0.7) w.down(104, -120); if (w.heat < w.want) w.down(0, 0); else w.up() })
      return w
    },
    scale: (seed, hard) => {
      const w = new Scale(tools(seed, hard))
      while (!w.grinding) { w.down(120, -100); while (w.grams < w.wants[w.now] - 0.4) w.step(1 / 120); w.up(); w.down(0, 100) }
      w.down(40, 90); for (let i = 0; w.score === null; i++) w.move(Math.cos(i * 0.1) * 40, 90 + Math.sin(i * 0.1) * 30)
      return w
    },
    anvil: (seed, hard) => {
      const w = new Anvil(tools(seed, hard))
      for (let n = 0; n < 200; n++) {
        if (w.heat < 0.45) { w.down(-100, 150); wait(w, 1.5) }
        const i = w.bar.map((h, i) => h - w.wants[i]).reduce((best, d, i, all) => (d > all[best] ? i : best), 0), over = w.bar[i] - w.wants[i]
        if (over < 2.5) break
        w.down((i - 3) * 40, -30); wait(w, Math.min(0.66, Math.max(0, over - 6) / 15)); w.up(); wait(w, 0.1)
      }
      w.down(100, 150)
      return w
    },
    needle: (seed, hard) => {
      const w = new Needle(tools(seed, hard)), l = w.line
      w.down(l[0].x, l[0].y)
      for (let i = 0; i < l.length; i++) { w.move(l[i].x, l[i].y + 2); wait(w, 0.09) }
      return w
    },
    pans: (seed, hard) => {
      const w = new Pans(tools(seed, hard), ['meat', 'mushrooms'])
      wait(w, 40, () => { for (const b of w.bits) if (!b.out && w.now(b) > 0.8) w.down(b.x, b.y) })
      return w
    },
  }
  for (const [name, play] of Object.entries(hands)) test(`${name} can be done well, however hard it is`, () => {
    for (const hard of [0, 0.5, 1]) for (let seed = 1; seed < 9; seed++) { const { score } = play(seed * 31, hard); expect([hard, seed, score! >= 0.85]).toEqual([hard, seed, true]) }
  })
  test('and badly', () => {
    const still = new Still(tools(1, 0.5)); wait(still, 30); expect(still.score!).toBeLessThan(0.3)
    const pans = new Pans(tools(1, 0.5), ['meat']); wait(pans, 40); expect(pans.score!).toBeLessThan(0.3)
    const anvil = new Anvil(tools(1, 0.5)); anvil.down(100, 150); expect(anvil.score!).toBeLessThan(0.3)
    const d = new Dismantling(tools(1, 1), 'clock', ITEMS.clock.parts!)
    for (const s of d.screws) { d.down(s.x + 20, s.y); for (let i = 1; s.state === 'in' && i < 400; i++) { d.move(s.x + Math.cos(i * 0.3) * 20, s.y + Math.sin(i * 0.3) * 20); d.step(1 / 120) } d.up() }
    expect(d.screws.some((s) => s.state === 'broken')).toBe(true)
  })
})
