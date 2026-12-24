// The battle itself: who acts, what it does, who has won. No timing, no
// drawing, so it can be tested alone. Signals let the UI follow it.

import { signal, type World } from 'glyde'
import { attack, items, party, type Item, type Kind, type Skill, type StatusName } from './data'

export interface Hit {
  target: Fighter
  kind: 'damage' | 'heal' | 'mana' | 'miss' | 'none'
  amount: number
  crit: boolean
  /** Above 1 for a weakness, below 1 for a resistance. */
  factor: number
  status: StatusName | null
  fell: boolean
  rose: boolean
}
export interface Order { actor: Fighter; skill: Skill; targets: Fighter[]; item?: Item }

let nextId = 1

export class Fighter {
  readonly id = nextId++
  readonly hp = signal(0)
  readonly mp = signal(0)
  /** From 0 to 100. Full means the ultimate is ready. */
  readonly gauge = signal(0)
  /** Turns left for each status. */
  readonly statuses = signal<Partial<Record<StatusName, number>>>({})
  /** Time until the next turn. */
  wait = 0
  turns = 0
  constructor(readonly name: string, readonly kind: Kind, readonly isHero: boolean, public level = 1) {
    this.hp.value = this.max.hp
    this.mp.value = this.max.mp
  }
  get alive(): boolean { return this.hp.value > 0 }
  get max() {
    const grow = 1 + (this.level - 1) * 0.12
    const s = this.kind.stats
    return { ...s, hp: Math.round(s.hp * grow), mp: Math.round(s.mp * grow), attack: s.attack * grow, magic: s.magic * grow, defense: s.defense * grow, spirit: s.spirit * grow }
  }
  has(name: StatusName): boolean { return (this.statuses.value[name] ?? 0) > 0 }
  charge(amount: number): void { if (this.isHero && this.alive) this.gauge.value = Math.min(100, this.gauge.value + amount) }
  give(name: StatusName, turns: number): void {
    const { haste, slow, ...rest } = this.statuses.peek()
    // Haste and slow replace each other.
    const base = name === 'haste' || name === 'slow' ? rest : this.statuses.peek()
    this.statuses.value = { ...base, [name]: turns }
  }
  get delay(): number { return 1000 / this.kind.stats.speed * (this.has('haste') ? 0.6 : this.has('slow') ? 1.6 : 1) }
}

export class Battle {
  readonly heroes = party.map((k) => new Fighter(k.name, k, true))
  readonly foes = signal<Fighter[]>([])
  readonly items = signal<Item[]>(items.map((i) => ({ ...i })))
  /** The next turns, soonest first. */
  readonly order = signal<Fighter[]>([])

  constructor(private random: World['random']) {}

  get all(): Fighter[] { return [...this.heroes, ...this.foes.value] }
  get won(): boolean { return this.foes.value.every((f) => !f.alive) }
  get lost(): boolean { return this.heroes.every((f) => !f.alive) }

  /** Bring in the next enemies. */
  begin(kinds: Kind[]): void {
    this.foes.value = kinds.map((k, i) => {
      const same = kinds.filter((o) => o === k).length > 1
      return new Fighter(same ? `${k.name} ${'ABC'[kinds.slice(0, i).filter((o) => o === k).length]}` : k.name, k, false)
    })
    for (const f of this.all) f.wait = f.delay * (0.6 + this.random() * 0.4)
    this.forecast()
  }

  /** Between waves: grow, and recover some. */
  rest(): void {
    for (const h of this.heroes) {
      h.level++
      h.statuses.value = {}
      h.hp.value = Math.min(h.max.hp, Math.max(h.hp.value, 0) + Math.round(h.max.hp * 0.5))
      h.mp.value = Math.min(h.max.mp, h.mp.value + Math.round(h.max.mp * 0.5))
    }
  }

  /** Move time to the next turn. Returns who acts, and the damage their burns and poison did first. */
  next(): { actor: Fighter; hits: Hit[] } {
    const actor = this.all.filter((f) => f.alive).sort((a, b) => a.wait - b.wait || a.id - b.id)[0]
    const passed = actor.wait
    for (const f of this.all) f.wait -= passed
    const hits: Hit[] = []
    for (const name of ['burn', 'poison'] as const) {
      if (actor.has(name) && actor.alive) hits.push(this.damage(actor, Math.max(1, Math.round(Math.min(actor.max.hp * 0.06, 40)))))
    }
    const left = { ...actor.statuses.peek() }
    for (const n of Object.keys(left) as StatusName[]) if (--left[n]! <= 0) delete left[n]
    if (actor.alive) actor.statuses.value = left
    actor.turns++
    actor.wait = actor.delay
    this.forecast(actor)
    return { actor, hits }
  }

  /** Everyone this skill could be aimed at. */
  candidates(actor: Fighter, skill: Skill): Fighter[] {
    const friends = actor.isHero ? this.heroes : this.foes.value
    const enemies = actor.isHero ? this.foes.value : this.heroes
    switch (skill.target) {
      case 'self': return [actor]
      case 'enemy': case 'enemies': return enemies.filter((f) => f.alive)
      case 'ally': case 'allies': return friends.filter((f) => f.alive)
      case 'fallen': return friends.filter((f) => !f.alive)
    }
  }

  canUse(actor: Fighter, skill: Skill): boolean {
    return (skill.cost ?? 0) <= actor.mp.value && (!skill.ultimate || actor.gauge.value >= 100) && this.candidates(actor, skill).length > 0
  }

  /** Carry out an order. Skills with several hits call this for each one, and pay with the first. */
  act({ actor, skill, targets, item }: Order, part = 0): Hit[] {
    if (part > 0) {
      const more = targets.filter((t) => t.alive).map((t) => this.apply(actor, skill, t, false))
      this.forecast()
      return more
    }
    if (!this.canUse(actor, skill)) throw new Error(`${actor.name} cannot use ${skill.name}`)
    if (item) {
      if (item.count < 1) throw new Error(`No ${skill.name} left`)
      this.items.value = this.items.value.map((i) => (i === item ? { ...i, count: i.count - 1 } : i))
    }
    actor.mp.value -= skill.cost ?? 0
    if (skill.ultimate) actor.gauge.value = 0
    else actor.charge(12)
    const hits = targets.map((t) => this.apply(actor, skill, t, item !== undefined))
    this.forecast()
    return hits
  }

  /** An ally who joins in after this hit, if one does. Weak points and critical hits invite it. */
  followUp({ actor, skill, targets }: Order, hits: Hit[], already: Fighter[]): Order | null {
    const target = targets[0]
    if (!actor.isHero || targets.length !== 1 || skill.ultimate || target.isHero || !target.alive || hits[0]?.kind !== 'damage') return null
    const opening = hits[0].crit || hits[0].factor > 1
    const ready = this.heroes.filter((h) => h.alive && h !== actor && !already.includes(h))
    if (!ready.length || this.random() > (opening ? 0.7 : 0.25)) return null
    return { actor: ready[Math.floor(this.random() * ready.length)], targets, skill: { ...attack, name: 'Follow-up', power: 0.65 } }
  }

  private apply(actor: Fighter, skill: Skill, target: Fighter, isItem: boolean): Hit {
    const hit: Hit = { target, kind: 'none', amount: 0, crit: false, factor: 1, status: null, fell: false, rose: false }
    const from = actor.max
    const to = target.max
    const vary = 0.9 + this.random() * 0.2
    if (skill.kind === 'physical' || skill.kind === 'magic') {
      if (skill.kind === 'physical' && this.random() < 0.05) return { ...hit, kind: 'miss' }
      const [power, block] = skill.kind === 'physical' ? [from.attack, to.defense] : [from.magic, to.spirit]
      hit.crit = skill.kind === 'physical' && this.random() < 0.1
      if (skill.element) hit.factor = target.kind.weak?.includes(skill.element) ? 1.6 : target.kind.resist?.includes(skill.element) ? 0.5 : 1
      const amount = (power * 1.6 * (skill.power ?? 1)) * (30 / (30 + block)) * vary * hit.factor * (hit.crit ? 1.7 : 1) * (target.has('guard') ? 0.5 : 1)
      Object.assign(hit, this.damage(target, Math.max(1, Math.round(amount))), { crit: hit.crit, factor: hit.factor })
    } else if (skill.kind === 'heal') {
      const amount = Math.round(isItem ? skill.power! : from.magic * 1.6 * skill.power! * vary)
      hit.kind = 'heal'
      hit.amount = Math.min(amount, to.hp - target.hp.value)
      target.hp.value += hit.amount
    } else if (skill.kind === 'mana') {
      hit.kind = 'mana'
      hit.amount = Math.min(skill.power!, to.mp - target.mp.value)
      target.mp.value += hit.amount
    } else if (skill.kind === 'revive') {
      hit.kind = 'heal'
      hit.rose = true
      hit.amount = target.hp.value = Math.round(to.hp * skill.power!)
      target.wait = target.delay
    }
    if (skill.status && target.alive && this.random() < skill.status.chance) {
      target.give(skill.status.name, skill.status.turns)
      hit.status = skill.status.name
    }
    return hit
  }

  private damage(target: Fighter, amount: number): Hit {
    target.hp.value = Math.max(0, target.hp.value - amount)
    target.charge(8 + amount / target.max.hp * 70)
    if (!target.alive) target.statuses.value = {}
    return { target, kind: 'damage', amount, crit: false, factor: 1, status: null, fell: !target.alive, rose: false }
  }

  /** What the computer does with this fighter. Also plays for the heroes when Auto is on. */
  decide(actor: Fighter): Order {
    const pick = <T>(list: T[]): T => list[Math.floor(this.random() * list.length)]
    const aim = (skill: Skill, target?: Fighter, item?: Item): Order => {
      const c = this.candidates(actor, skill)
      return { actor, skill, item, targets: ['enemies', 'allies'].includes(skill.target) ? c : [target ?? pick(c)] }
    }
    if (!actor.isHero) {
      const { skills, pattern } = actor.kind
      return aim(pattern ? skills[pattern[(actor.turns - 1) % pattern.length]] : this.random() < 0.7 ? skills[0] : skills[1])
    }
    const { ultimate } = actor.kind
    if (ultimate && this.canUse(actor, ultimate) && (ultimate.kind !== 'heal' || this.heroes.some((h) => h.alive && h.hp.value < h.max.hp * 0.6))) {
      return aim(ultimate)
    }
    const usable = actor.kind.skills.filter((s) => this.canUse(actor, s))
    const hurt = this.heroes.filter((h) => h.alive).sort((a, b) => a.hp.value / a.max.hp - b.hp.value / b.max.hp)
    const share = (f: Fighter) => f.hp.value / f.max.hp
    const item = (kind: Skill['kind']) => this.items.value.find((i) => i.skill.kind === kind && i.count > 0)
    const feather = item('revive')
    if (feather && this.canUse(actor, feather.skill)) return aim(feather.skill, undefined, feather)
    const heals = usable.filter((s) => s.kind === 'heal')
    if (heals.length && hurt.filter((h) => share(h) < 0.6).length > 1) return aim(heals.find((s) => s.target === 'allies') ?? heals[0], hurt[0])
    if (share(hurt[0]) < 0.45) {
      if (heals.length) return aim(heals[0], hurt[0])
      const potion = item('heal')
      if (potion && share(hurt[0]) < 0.3) return aim(potion.skill, hurt[0], potion)
    }
    const tonic = item('mana')
    if (tonic && actor.max.mp > 50 && actor.mp.value < 6) return aim(tonic.skill, actor, tonic)
    const foes = this.foes.value.filter((f) => f.alive).sort((a, b) => a.hp.value - b.hp.value)
    const summon = usable.find((s) => s.summon)
    if (summon && (foes.length > 1 || foes[0].hp.value > 400) && this.random() < 0.5) return aim(summon)
    const wide = usable.find((s) => s.target === 'enemies')
    if (wide && foes.length > 2) return aim(wide)
    const strikes = usable.filter((s) => s.target === 'enemy')
    for (const s of strikes) for (const f of foes) if (s.element && f.kind.weak?.includes(s.element)) return aim(s, f)
    const useful = strikes.filter((s) => !s.element || !foes[0].kind.resist?.includes(s.element))
    if (useful.length && (actor.max.magic > actor.max.attack || this.random() < 0.6)) return aim(pick(useful), foes[0])
    return aim(attack, foes[0])
  }

  /** Play the coming turns forward on paper. */
  private forecast(now?: Fighter): void {
    const line = this.all.filter((f) => f.alive).map((f) => ({ f, wait: f.wait }))
    const out: Fighter[] = now?.alive ? [now] : []
    while (line.length && out.length < 8) {
      const next = line.reduce((a, b) => (b.wait < a.wait || (b.wait === a.wait && b.f.id < a.f.id) ? b : a))
      out.push(next.f)
      next.wait += next.f.delay
    }
    this.order.value = out
  }
}
