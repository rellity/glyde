// The whole game without pictures. Everything changes one State, which is also what is saved. Chance comes from `roll`, whose place is
// saved as well, so that loading a game does not change what happens next.

import { nightCrime, type Package } from './crime'
import { overnight, type EquipId, type WorkId } from './home'
import { cured, dirtyWound, fallIll, helps, ill, ILLS, mood, nightDemand, nightIll, shaking, sold, treats, type Ill } from './life'
import { ALL_GUILDS, ALL_RECIPES, GUILDS, LEVELS, needsOf, recipeOf, type GuildId, type RecipeId } from './guilds'
import { ALL_ITEMS, canBeFake, count, DRINKS, FAKE_WORTH, illegal, ITEMS, MEALS, nameOf, PUMP, withTag, worth, type ItemId, type Quality, type Tag } from './items'
import { ALL_KINDS, kindOf, NAMES, newsOf, NEWS, START, TRAITS, type KindId, type NewsId, type TraitId } from './people'
import { ALL_SITES, SITES, type PlaceId } from './places'

/** `hot`: it was stolen, and has the mark of its owner. */
export interface Stack { id: ItemId; q: Quality; n: number; hot?: boolean; /** An imitation, and if you know it. */ fake?: boolean; seen?: boolean }
/** `looks` is how good it seems, and `q` how good it is. */
export interface Ware { id: ItemId; q: Quality; looks: Quality; n: number; hot?: boolean; /** You know that it is stolen. */ seen?: boolean; fake?: boolean; /** You know that too. */ known?: boolean }
export interface Guest {
  key: number; kind: KindId; name: string; seed: number
  wants: Tag[]
  /** One thing that they came for. */
  need: ItemId | null
  wares: Ware[]
  chits: number
  patience: number
  greed: number
  talked: boolean
  /** Wants to know if this is real, and pays for it. */
  asks?: { id: ItemId; fake: boolean; pay: number }
}
/** `owes`: put on the tab, until the day `due`. */
export interface Friend { name: string; kind: KindId; seed: number; /** From -3 to 5. */ trust: number; owes: number; due: number }
export interface Job { key: number; guild: GuildId; id: ItemId; n: number; pay: number; until: number }
export interface Hand { key: number; name: string; trait: TraitId; skill: number; wage: number }
export interface Trip { key: number; hand: Hand; to: PlaceId; back: number; gear: Stack[] }
export interface Order { key: number; recipe: RecipeId; ready: number }
export interface State {
  seed: number; keys: number
  day: number
  /** Of the day, from 6 to 22. */
  hour: number
  chits: number
  health: number; rads: number
  stock: Stack[]
  /** Practice in each trade. */
  practice: Record<GuildId, number>
  member: GuildId[]
  /** How well a guild thinks of you, from 0 to 5. */
  standing: Record<GuildId, number>
  recipes: RecipeId[]
  beds: number
  news: NewsId
  /** Tomorrow's, for those who listen. */
  next: NewsId
  jobs: Job[]
  hands: Hand[]
  trips: Trip[]
  orders: Order[]
  /** Fees that were not paid. */
  debt: number
  given: ItemId[]
  /** What there is to tell in the morning. */
  report: string[]
  log: { day: number; text: string }[]
  fame: number
  ills: Ill[]
  /** Imitations that left your shop, and that nobody has noticed yet. */
  whispers: number
  /** Safe from coughs until then, thanks to soap. */
  washed: number
  /** How many in the station are ill, of about 200. */
  sick: number
  /** Worth of what the White Door got since it last thanked you. */
  gifts: number
  /** What people want at the moment, 1 being as always, and what they have had enough of. */
  trend: Partial<Record<Tag, number>>
  glut: Partial<Record<ItemId, number>>
  built: WorkId[]
  /** In the equipment until the morning. */
  cooking: { on: EquipId; ready: number; out: Stack; recipe?: RecipeId }[]
  /** People that were here before. */
  friends: Friend[]
  /** How closely the Wardens look at you, from 0 to 100. */
  heat: number
  /** What the Nightline thinks of you, from -5 to 5. */
  cartel: number
  /** Times that you were caught. */
  strikes: number
  /** Under the floor. */
  hidden: Stack[]
  /** The last day of the guard at your door. */
  guarded: number
  /** When the Nightline wants its money again. */
  dues: number
  parcel: Package | null
  market: Stack[]
  stats: { deals: number; made: number; trips: number; earned: number }
  over: null | 'won' | 'thirst' | 'dead' | 'debt' | 'exile'
  /** Goes on after it was won. */
  free: boolean
}

export const WAKE = 6, SLEEP = 22, LAST_DAY = 34, FEE_DAYS = 4
export const SHOP_HOURS = 4, LESSON_HOURS = 2
const zero = (): Record<GuildId, number> => Object.fromEntries(ALL_GUILDS.map((g) => [g, 0])) as Record<GuildId, number>

/** From 0 to 1. */
export function roll(s: State): number {
  s.seed = (s.seed + 0x6d2b79f5) >>> 0
  let t = s.seed
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
export const between = (s: State, from: number, to: number): number => from + Math.floor(roll(s) * (to - from + 1))
export const pick = <T>(s: State, list: readonly T[]): T => list[Math.floor(roll(s) * list.length)]
const key = (s: State) => ++s.keys

export function newGame(seed: number): State {
  const s: State = {
    seed, keys: 0, day: 1, hour: WAKE, chits: 30, health: 90, rads: 5, stock: [], practice: zero(), member: [], standing: zero(), recipes: ['boil', 'bandage'], beds: 1, news: 'quiet', next: 'quiet',
    jobs: [], hands: [], trips: [], orders: [], debt: 0, given: [], report: [], log: [], fame: 0, heat: 0, cartel: 0, strikes: 0, hidden: [], ills: [], whispers: 0, washed: 0, sick: 12, gifts: 0, trend: {}, glut: {}, built: [], cooking: [], friends: [], guarded: 0, dues: 6, parcel: null, market: [], stats: { deals: 0, made: 0, trips: 0, earned: 0 }, over: null, free: false,
  }
  for (const [id, n] of START) add(s, id, n)
  nightDemand(s)
  s.next = pickNews(s)
  for (let i = 0; i < 2; i++) postJob(s)
  findHands(s)
  return s
}

// ------------------------------------------------------------------ things

export const has = (s: State, id: ItemId): number => s.stock.reduce((n, k) => n + (k.id === id && !k.seen ? k.n : 0), 0)
export function add(s: State, id: ItemId, n = 1, q: Quality = 1, hot = false): void { put(s.stock, { id, n, q, hot }) }
export function put(to: Stack[], { id, n, q, hot = false, fake = false, seen = false }: Stack): void {
  if (n <= 0) return
  const known = to.find((k) => k.id === id && k.q === q && !k.hot === !hot && !k.fake === !fake && !k.seen === !seen)
  if (known) known.n += n
  else { to.push({ id, q, n, ...(hot && { hot }), ...(fake && { fake }), ...(seen && { seen }) }); to.sort((a, b) => ALL_ITEMS.indexOf(a.id) - ALL_ITEMS.indexOf(b.id) || b.q - a.q || +!!a.hot - +!!b.hot) }
}
/** What is on the shelf as you see it: an imitation that you do not know about looks like all the others. */
export function shown(list: readonly Stack[]): Stack[] {
  const out: Stack[] = []
  for (const { fake, ...k } of list) put(out, k.seen ? { ...k, fake } : k)
  return out
}
/** The worst ones first, and stolen ones before others, or only those of one kind. Null if there are not enough. Known imitations only if asked for. */
export function takeOut(s: State, id: ItemId, n = 1, q?: Quality, hot?: boolean, seen = false): Stack[] | null {
  const mine = s.stock.filter((k) => k.id === id && !k.seen === !seen && (q === undefined || k.q === q) && (hot === undefined || !k.hot === !hot)).sort((a, b) => a.q - b.q || +!!b.hot - +!!a.hot)
  if (mine.reduce((sum, k) => sum + k.n, 0) < n) return null
  const out: Stack[] = []
  for (; n > 0; n--) {
    // Among those that look the same, it is chance which one it is.
    const same = mine.filter((k) => k.n > 0).filter((k, _, all) => k.q === all[0].q && !k.hot === !all[0].hot)
    let at = same.length > 1 ? Math.floor(roll(s) * same.reduce((sum, k) => sum + k.n, 0)) : 0
    const k = same.find((k) => (at -= k.n) < 0) ?? same[0]
    k.n--
    put(out, { ...k, n: 1 })
  }
  s.stock = s.stock.filter((k) => k.n > 0)
  return out
}
export const take = (s: State, id: ItemId, n = 1, q?: Quality, hot?: boolean, seen = false): boolean => takeOut(s, id, n, q, hot, seen) !== null
export const best = (s: State, id: ItemId): Quality | null => s.stock.reduce<Quality | null>((q, k) => (k.id === id && !k.seen && (q === null || k.q > q) ? k.q : q), null)

export const levelOf = (s: State, g: GuildId): number => LEVELS.reduce((l, need, i) => (s.practice[g] >= need ? i : l), 0)
/** Practice. Says if a level was reached. */
export function learn(s: State, g: GuildId, points: number): boolean {
  const before = levelOf(s, g)
  s.practice[g] += Math.round(points)
  const now = levelOf(s, g)
  if (g === 'greenway' && now > before) s.beds += now - before
  return now > before
}
export const hoursLeft = (s: State): number => SLEEP - s.hour
export const canSpend = (s: State, hours: number): boolean => !s.over && s.hour + hours <= SLEEP
export function spend(s: State, hours: number): void { s.hour += hours }
export const tell = (s: State, text: string): void => { s.log.unshift({ day: s.day, text }); s.log.length = Math.min(s.log.length, 60) }
export function hurt(s: State, by: number, why: string): void {
  s.health = Math.min(100, s.health - by)
  if (s.health <= 0) { s.health = 0; end(s, 'dead'); tell(s, why) }
}
export const end = (s: State, how: NonNullable<State['over']>) => { s.over ??= how }

/** Medicine for yourself. Says what it did, or null if it would do nothing. */
export function use(s: State, id: ItemId): string | null {
  if (!usable(s, id)) return null
  const real = s.stock.some((k) => k.id === id && k.fake && !k.seen) ? takeOut(s, id)![0] : null
  if (real?.fake) return id === 'soap' ? 'It does not foam. It is a painted piece of wax.' : 'Nothing happens. It was chalk and sugar.'
  if (real) put(s.stock, real)

  const heal: Partial<Record<ItemId, number>> = { bandage: 14, painkiller: 10, antibiotic: 30, stim: 22 }
  if (id === 'soap' && s.washed < s.day && take(s, id)) { s.washed = s.day + 4; return 'Clean. For some days, no cough will get you.' }
  const what = helps(s, id)
  if (what && take(s, id)) { cured(s, what); s.health = Math.min(100, s.health + (heal[id] ?? 0) / 2); return `${ILLS[what].name}: gone.` }
  if (id === 'radtabs' && s.rads > 0 && take(s, id)) { s.rads = Math.max(0, s.rads - 35); return 'The taste of iron goes away.' }
  if (heal[id] && s.health < 100 && take(s, id)) { s.health = Math.min(100, s.health + heal[id]); return 'Better.' }
  return null
}
/** If there is a reason to use it on yourself now. */
export const usable = (s: State, id: ItemId): boolean =>
  helps(s, id) !== null || (id === 'soap' && s.washed < s.day) || (id === 'radtabs' && s.rads > 0) || (['bandage', 'painkiller', 'antibiotic', 'stim'].includes(id) && s.health < 100)

// ------------------------------------------------------------------- barter

function wareFor(s: State, tag: Tag, shady = false): ItemId {
  // Cheap things are more common.
  for (;;) { const id = pick(s, withTag(tag)); if (!PUMP.includes(id) && (shady || !illegal(id)) && roll(s) < 12 / (8 + ITEMS[id].value)) return id }
}
export function newGuest(s: State): Guest {
  const news = newsOf(s.news), known = roll(s) < 0.4 && s.friends.length ? pick(s, s.friends) : null, id = known?.kind ?? (news.only && roll(s) < 0.35 ? news.only : pick(s, ALL_KINDS)), kind = kindOf(id)
  const wares: Ware[] = []
  for (let i = between(s, 2, 4 + Math.min(2, Math.floor(s.fame / 12))); i > 0; i--) {
    const what = wareFor(s, kind.shady && roll(s) < 0.12 ? 'illegal' : pick(s, kind.brings), kind.shady), raw = ITEMS[what].value < 9
    if (wares.some((w) => w.id === what)) continue
    const looks: Quality = raw ? 1 : roll(s) < 0.2 ? 2 : roll(s) < 0.25 ? 0 : 1
    wares.push({ id: what, looks, q: looks && !raw && roll(s) < kind.tricks ? looks - 1 as Quality : looks, n: raw ? between(s, 1, 4) : 1, ...(kind.shady && !raw && !illegal(what) && roll(s) < 0.3 ? { hot: true } : {}) })
  }
  const wanted = pick(s, kind.wants)
  for (const w of wares) if (canBeFake(w.id) && roll(s) < 0.03 + kind.tricks * 0.9) w.fake = true
  // Nobody asks somebody without a monocle.
  let asks: Guest['asks']
  if (s.member.includes('appraisers') && roll(s) < 0.3) { const what = pick(s, ['ring', 'record', 'antibiotic', 'smokes', 'shine', 'cola', 'stim', 'radtabs'] as const); asks = { id: what, fake: roll(s) < 0.5, pay: 6 + levelOf(s, 'appraisers') * 3 + Math.round(ITEMS[what].value * 0.15) } }
  return {
    ...(asks && { asks }), key: key(s), kind: id, name: known?.name ?? pick(s, NAMES), seed: known?.seed ?? between(s, 1, 99_999), wants: [...kind.wants], need: roll(s) < 0.75 ? wareFor(s, wanted) : null,
    wares, chits: Math.round(between(s, ...kind.chits) * 1.3) + Math.min(40, s.fame), patience: kind.patience, greed: kind.greed + roll(s) * 0.12 - (known?.trust ?? 0) * 0.03, talked: false,
  }
}
export function guestsToday(s: State): Guest[] {
  return Array.from({ length: 3 + (newsOf(s.news).guests ?? 0) - (s.sick > 90 ? 1 : 0) + (s.built.includes('sign') ? 1 : 0) + (s.fame >= 15 ? 1 : 0) }, () => newGuest(s))
}

/** Out of the cool box. */
export const chilled = (s: State, id: ItemId): boolean => s.built.includes('cooler') && ITEMS[id].tags.includes('drink')
/** For the customer, one more piece of something of yours when they get `before` already. */
export function wantIt(s: State, g: Guest, id: ItemId, q: Quality, before = 0): number {
  if (illegal(id) && !kindOf(g.kind).shady) return 0
  const base = worth(id, q) * mood(s, id) * (chilled(s, id) ? 1.33 : 1)
  const eager = id === g.need ? 1.7 : illegal(id) || ITEMS[id].tags.some((t) => g.wants.includes(t)) ? 1.2 : 0.65
  // Nobody needs five knives.
  return base * eager * Math.max(0.35, 1 - before * (ITEMS[id].value < 9 ? 0.08 : 0.22))
}
export interface Offer { /** Of yours. */ give: Stack[]; chitsGiven: number; /** Of theirs, by its number in `wares`. */ get: { ware: number; n: number }[]; chitsGot: number; /** Chits that they will bring later. */ tab: number }
export const emptyOffer = (): Offer => ({ give: [], chitsGiven: 0, get: [], chitsGot: 0, tab: 0 })
export function sides(s: State, g: Guest, o: Offer): { theirs: number; yours: number; ratio: number } {
  const seen = new Map<ItemId, number>()
  let yours = o.chitsGiven, theirs = o.chitsGot + o.tab
  for (const { id, q, n } of o.give) for (let i = 0; i < n; i++) { const before = seen.get(id) ?? 0; yours += wantIt(s, g, id, q, before); seen.set(id, before + 1) }
  for (const { ware, n } of o.get) { const w = g.wares[ware]; theirs += worth(w.id, w.looks) * mood(s, w.id) * (w.hot ? 0.6 : 1) * (w.known ? FAKE_WORTH : 1) * n }
  return { theirs, yours, ratio: theirs ? yours / theirs : yours ? 9 : 0 }
}
/** What they have to get for each chit that they give. */
export const asks = (s: State, g: Guest): number => 1 + Math.max(-0.2, g.greed - levelOf(s, 'ledger') * 0.045 - Math.min(0.08, s.fame * 0.003))
export const agrees = (s: State, g: Guest, o: Offer): boolean => { const { theirs, ratio } = sides(s, g, o); return theirs > 0 && ratio >= asks(s, g) }

/** Offers it. If they say no, they lose patience, and leave with none of it. */
export function offer(s: State, g: Guest, o: Offer): 'deal' | 'no' | 'leaves' | 'caught' | 'fake' {
  // Honest people know the marks of their neighbors.
  const { shady } = kindOf(g.kind)
  if (!shady && o.give.some((k) => (g.kind === 'guard' && illegal(k.id)) || (k.hot && roll(s) < (g.kind === 'guard' ? 0.7 : 0.3)))) {
    s.heat = Math.min(100, s.heat + (g.kind === 'guard' ? 35 : 15))
    s.fame = Math.max(0, s.fame - 3)
    return 'caught'
  }
  if (!agrees(s, g, o)) return --g.patience <= 0 ? 'leaves' : 'no'
  const { ratio } = sides(s, g, o)
  const before = value(s)
  const handed = o.give.map((k) => takeOut(s, k.id, k.n, k.q, !!k.hot, !!k.seen) ?? [])
  const fakes = handed.flat().filter((k) => k.fake)
  // Who knows the thing sees it sooner.
  if (fakes.some((k) => roll(s) < (g.kind === 'gambler' || (g.kind === 'medic' && ITEMS[k.id].tags.includes('medicine')) ? 0.6 : 0.22))) {
    for (const k of handed.flat()) put(s.stock, k.fake ? { ...k, seen: true } : k)
    s.fame = Math.max(0, s.fame - 4)
    s.heat = Math.min(100, s.heat + 6)
    return 'fake'
  }
  s.whispers += fakes.reduce((n, k) => n + k.n, 0)
  for (const { id, n, hot } of o.give) { if (illegal(id) || hot) s.heat = Math.min(100, s.heat + (illegal(id) ? 5 : 3)); sold(s, id, n); treats(s, id, n) }
  const friend = befriend(s, g, ratio > asks(s, g) * 1.12 ? 1 : 0.4)
  if (o.tab) { friend.owes += o.tab; friend.due = s.day + 4 }
  s.chits += o.chitsGot - o.chitsGiven
  g.chits += o.chitsGiven - o.chitsGot
  for (const { ware, n } of o.get) { const w = g.wares[ware]; w.n -= n; put(s.stock, { id: w.id, n, q: w.q, hot: w.hot, fake: w.fake, seen: w.known }); if (illegal(w.id)) s.heat = Math.min(100, s.heat + 4) }
  // Nobody leaves a good deal without telling others.
  s.fame = Math.max(0, s.fame + (ratio > asks(s, g) * 1.15 ? 2 : 1))
  s.stats.deals++
  s.stats.earned += Math.round(value(s) - before)
  learn(s, 'ledger', 3)
  g.need = null
  return 'deal'
}
export const friendOf = (s: State, g: Guest): Friend | undefined => s.friends.find((f) => f.name === g.name && f.kind === g.kind)
function befriend(s: State, g: Guest, by: number): Friend {
  let f = friendOf(s, g)
  if (!f) { f = { name: g.name, kind: g.kind, seed: g.seed, trust: 0, owes: 0, due: 0 }; s.friends.push(f); if (s.friends.length > 16) s.friends.splice(s.friends.findIndex((x) => !x.owes), 1) }
  f.trust = Math.min(5, f.trust + by)
  return f
}
/** How much they may take now and pay later. Nobody gets two loans. */
export const tabLimit = (s: State, g: Guest): number => (friendOf(s, g)?.owes ? 0 : 10 + Math.round((friendOf(s, g)?.trust ?? 0) * 6))
function nightTabs(s: State): void {
  for (const f of s.friends) if (f.owes && f.due <= s.day) {
    if (roll(s) < 0.88 - kindOf(f.kind).tricks + f.trust * 0.05) { const back = Math.round(f.owes * 1.15); s.chits += back; f.trust = Math.min(5, f.trust + 1); s.report.push(`${f.name} paid the tab, with a little extra: ${back} chits.`) }
    else { f.trust = -3; s.report.push(`${f.name} was to pay ${f.owes} chits today, and is nowhere to be found.`) }
    f.owes = 0
  }
}
export const value = (s: State): number => s.chits + s.stock.reduce((sum, k) => sum + worth(k.id, k.q) * k.n, 0)

/** What of yours, or how many chits, would make it a deal. Null if nothing small would. */
export function counter(s: State, g: Guest, o: Offer): { add: Stack } | { chits: number } | null {
  const { theirs, yours } = sides(s, g, o), missing = theirs * asks(s, g) - yours
  if (theirs <= 0 || missing <= 0) return null
  let found: { stack: Stack; much: number } | null = null
  for (const k of shown(s.stock)) {
    if (k.seen) continue
    const used = o.give.reduce((n, x) => n + (x.id === k.id && x.q === k.q && !x.hot === !k.hot && !x.seen ? x.n : 0), 0), all = o.give.reduce((n, x) => n + (x.id === k.id ? x.n : 0), 0)
    if (used >= k.n || (k.hot && !kindOf(g.kind).shady)) continue
    const much = wantIt(s, g, k.id, k.q, all)
    // Rather something that they want than something that only has the right price.
    const cost = much - (k.id === g.need ? 8 : 0)
    if (much >= missing && (!found || cost < found.much)) found = { stack: { ...k, n: 1 }, much: cost }
  }
  if (found) return { add: found.stack }
  return missing <= s.chits - o.chitsGiven ? { chits: Math.ceil(missing) } : null
}
/** Looks closely at one of their things. Not for free: they notice. */
export function inspect(s: State, g: Guest, ware: number): 'bad' | 'stolen' | 'fine' {
  const w = g.wares[ware]
  if (roll(s) > levelOf(s, 'ledger') * 0.18) g.patience = Math.max(1, g.patience - 1)
  const bad = w.looks > w.q
  if (bad) { w.looks = w.q; g.greed = Math.max(-0.1, g.greed - 0.12) }
  learn(s, 'ledger', 2)
  if (w.hot) w.seen = true
  return bad ? 'bad' : w.hot ? 'stolen' : 'fine'
}
/** What you say about something after looking through the monocle. For their wares that is also what you think of it from now on. */
export function judge(s: State, real: boolean, fake: boolean): boolean {
  const right = real !== fake
  learn(s, 'appraisers', right ? 9 : 4)
  return right
}
export function judgeWare(s: State, g: Guest, ware: number, real: boolean): 'right' | 'wrong' | 'content' {
  const w = g.wares[ware]
  const right = judge(s, real, !!w.fake)
  if (real) return 'content'
  if (right) { w.known = true; g.greed = Math.max(-0.1, g.greed - 0.1); return 'right' }
  g.patience = Math.max(1, g.patience - 2)
  return 'wrong'
}
/** For those who asked you to. */
export function appraise(s: State, g: Guest, real: boolean): boolean {
  const { fake, pay } = g.asks!, right = judge(s, real, fake)
  g.asks = undefined
  if (right) { s.chits += pay; s.stats.earned += pay; s.fame += 2; learn(s, 'appraisers', 6) } else { s.fame = Math.max(0, s.fame - 3); g.patience = Math.max(1, g.patience - 2) }
  return right
}
/** One of your own. If you call it an imitation, it is put aside. */
export function judgeOwn(s: State, k: Stack, real: boolean): Stack | null {
  const one = takeOut(s, k.id, 1, k.q, !!k.hot)?.[0]
  if (!one) return null
  judge(s, real, !!one.fake)
  put(s.stock, real || !one.fake ? one : { ...one, seen: true })
  return one
}
/** A little talk. Tells something, and often helps. */
export function talk(s: State, g: Guest): string {
  if (g.talked) return 'We talked already.'
  g.talked = true
  g.greed -= 0.05 + roll(s) * 0.08
  return pick(s, kindOf(g.kind).chat)
}

// ------------------------------------------------------------------ guilds

export const discount = (s: State, g: GuildId): number => 1 - s.standing[g] * 0.05
export const feeOf = (s: State, g: GuildId): number => Math.round(GUILDS[g].fee * discount(s, g))
export const lessonPrice = (s: State, g: GuildId): number => Math.round(GUILDS[g].lesson * (1 + levelOf(s, g) * 0.3) * discount(s, g))
export const recipePrice = (s: State, r: RecipeId): number => Math.round(recipeOf(r).price * discount(s, recipeOf(r).guild))
const pay = (s: State, n: number): boolean => (s.chits < n ? false : ((s.chits -= n), true))

export function joinGuild(s: State, g: GuildId): boolean {
  if (s.member.includes(g) || !pay(s, feeOf(s, g))) return false
  s.member.push(g)
  // So that the first recipe can be learned right away.
  if (s.practice[g] < LEVELS[1]) learn(s, g, LEVELS[1] - s.practice[g])
  tell(s, `You are now with ${GUILDS[g].name}.`)
  return true
}
export function takeLesson(s: State, g: GuildId): boolean {
  if (!s.member.includes(g) || levelOf(s, g) >= 5 || !canSpend(s, LESSON_HOURS) || !pay(s, lessonPrice(s, g))) return false
  spend(s, LESSON_HOURS)
  if (learn(s, g, 36)) tell(s, `${GUILDS[g].trade}: level ${levelOf(s, g)}.`)
  return true
}
export const recipesOf = (g: GuildId): RecipeId[] => ALL_RECIPES.filter((r) => recipeOf(r).guild === g)
export function learnRecipe(s: State, r: RecipeId): boolean {
  const { guild, level } = recipeOf(r)
  if (s.recipes.includes(r) || !s.member.includes(guild) || levelOf(s, guild) < level || !pay(s, recipePrice(s, r))) return false
  s.recipes.push(r)
  learn(s, guild, 14)
  return true
}
/** Somebody of the guild makes it, until tomorrow. You bring what it takes. */
/** The great parts they make only for friends. */
export const orderable = (s: State, r: RecipeId): boolean => s.member.includes(recipeOf(r).guild) && (!PUMP.includes(recipeOf(r).makes) || s.standing[recipeOf(r).guild] >= 2)
export const orderPrice = (s: State, r: RecipeId): number => Math.round((10 + ITEMS[recipeOf(r).makes].value * recipeOf(r).n * 0.4) * discount(s, recipeOf(r).guild))
export function orderIt(s: State, r: RecipeId): boolean {
  if (!orderable(s, r) || !enough(s, r) || !pay(s, orderPrice(s, r))) return false
  for (const [id, n] of needsOf(r)) take(s, id, n)
  s.orders.push({ key: key(s), recipe: r, ready: s.day + (recipeOf(r).hours > 2 ? 2 : 1) })
  return true
}

function postJob(s: State): void {
  const guild = pick(s, ALL_GUILDS)
  const wanted: Record<GuildId, readonly ItemId[]> = {
    junkers: ['toaster', 'oldradio', 'clock', 'accu', 'scrap'], engineers: ['circuit', 'wire', 'cell', 'bulb', 'pack'], stillhouse: ['charcoal', 'bottle', 'salts', 'rubber', 'spirit'],
    whitedoor: ['bandage', 'herbs', 'mold', 'painkiller', 'spirit', 'soap'], hammerhall: ['scrap', 'leather', 'charcoal', 'pot'], needlerow: ['cloth', 'thread', 'leather', 'case'],
    greenway: ['dirty', 'water', 'meat', 'pot'], watch: ['torch', 'boots', 'can', 'filter', 'knife', 'flare', 'jerky'], ledger: ['book', 'cards', 'smokes', 'tea', 'shine', 'ring'], appraisers: ['ring', 'record', 'book', 'toy'],
  }
  const id = pick(s, wanted[guild]), n = ITEMS[id].value < 5 ? between(s, 3, 6) : ITEMS[id].value < 12 ? between(s, 2, 3) : 1
  if (s.jobs.some((j) => j.id === id)) return
  s.jobs.push({ key: key(s), guild, id, n, pay: Math.round(ITEMS[id].value * n * (1.35 + roll(s) * 0.4)) + 3, until: s.day + between(s, 3, 6) })
}
export function deliver(s: State, job: Job): boolean {
  if (!s.jobs.includes(job) || !take(s, job.id, job.n)) return false
  s.jobs = s.jobs.filter((j) => j !== job)
  s.chits += job.pay
  s.stats.earned += job.pay
  s.standing[job.guild] = Math.min(5, s.standing[job.guild] + 1)
  s.fame += 2
  if (s.member.includes(job.guild)) learn(s, job.guild, 8)
  tell(s, `${GUILDS[job.guild].name}: ${count(job.id, job.n)} for ${job.pay} chits.`)
  return true
}

// ---------------------------------------------------------------- the bench

export const enough = (s: State, r: RecipeId): boolean => needsOf(r).every(([id, n]) => has(s, id) >= n)
/** The equipment for it is there, and empty. */
export const ready = (s: State, r: RecipeId): boolean => { const { on } = recipeOf(r); return !on || (s.built.includes(on) && !s.cooking.some((c) => c.on === on)) }
export const canMake = (s: State, r: RecipeId): boolean => s.recipes.includes(r) && enough(s, r) && ready(s, r) && canSpend(s, recipeOf(r).hours)
/** How hard the work is for you, from 0 to 1. */
export const hardness = (s: State, r: RecipeId): number => Math.max(0, Math.min(1, 0.3 + shaking(s) * 0.4 + recipeOf(r).level * 0.16 - levelOf(s, recipeOf(r).guild) * 0.09))
/** `score` is how well the hands did it, from 0 to 1. Says what came out, or null if it is ruined. */
export function make(s: State, r: RecipeId, score: number): { id: ItemId; n: number; q: Quality; tomorrow: boolean } | null {
  if (!canMake(s, r)) return null
  const { guild, makes, n, level, hours, on } = recipeOf(r)
  // Something in it that was not what it said: the result can only be bad.
  if (needsOf(r).map(([id, m]) => takeOut(s, id, m)!).flat().some((k) => k.fake)) score = Math.min(score, 0.4)
  spend(s, hours)
  s.stats.made++
  learn(s, guild, (8 + level * 5) * (0.4 + score * 0.8))
  if (score < 0.25) return null
  const q: Quality = score >= 0.85 ? 2 : score >= 0.5 ? 1 : 0
  // Raw things are all the same.
  const out = { id: makes, n, q: (ITEMS[makes].value < 9 || PUMP.includes(makes) ? 1 : q) as Quality }
  const tomorrow = on !== undefined && overnight(on)
  if (tomorrow) s.cooking.push({ on, ready: s.day + 1, out, recipe: r })
  else add(s, out.id, out.n, out.q)
  return { ...out, tomorrow }
}
export const canScrap = (s: State, id: ItemId): boolean => ITEMS[id].parts !== undefined && has(s, id) > 0 && canSpend(s, 1)
/** `whole` says which of its parts came out in one piece. */
export function scrap(s: State, id: ItemId, whole: readonly boolean[]): ItemId[] {
  const parts = ITEMS[id].parts
  if (!parts || !canScrap(s, id)) return []
  take(s, id)
  spend(s, 1)
  const out = parts.filter((_, i) => whole[i])
  if (roll(s) < levelOf(s, 'junkers') * 0.14) out.push(pick(s, parts))
  for (const p of out) add(s, p)
  learn(s, 'junkers', 4 + out.length * 2)
  return out
}

// ------------------------------------------------------------- the surface

export const knownSites = (s: State): PlaceId[] => ALL_SITES.filter((p) => SITES[p].level <= levelOf(s, 'watch'))
export const stormy = (s: State): boolean => newsOf(s.news).storm === true
export const canGo = (s: State, to: PlaceId): boolean => !stormy(s) && s.health > 15 && canSpend(s, SITES[to].hours) && knownSites(s).includes(to)
/** How much you can carry home. */
export const loadOf = (s: State): number => 9 + levelOf(s, 'watch') * 2 + (has(s, 'bag') ? 8 + (best(s, 'bag') ?? 0) * 2 : 0)
/** Seconds of air. */
export const airOf = (s: State): number => (ill(s, 'cough') ? 0.75 : 1) * (75 + levelOf(s, 'watch') * 10 + (has(s, 'mask') ? 40 + (best(s, 'mask') ?? 0) * 10 : 0))
/** What part of the radiation reaches you. */
export const shield = (s: State): number => (has(s, 'suit') ? 0.3 : has(s, 'coat') ? 0.85 : 1)
export const strength = (s: State): number => (has(s, 'crossbow') ? 3 : has(s, 'knife') || has(s, 'crowbar') ? 1.5 : 0.5) + (has(s, 'vest') ? 1.5 : 0)
/** You are home again. */
export function comeHome(s: State, to: PlaceId, loot: Stack[], rads: number, wounds: number): void {
  spend(s, SITES[to].hours)
  s.stats.trips++
  for (const { id, q, n } of loot) add(s, id, n, q)
  s.rads = Math.min(100, s.rads + rads)
  learn(s, 'watch', 10 + SITES[to].danger * 20)
  if (wounds) { hurt(s, wounds, `You did not come back from ${SITES[to].name}.`); dirtyWound(s, wounds) }
}
export function lootFor(s: State, to: PlaceId, good = 0): Stack {
  const site = SITES[to], id = roll(s) < 0.04 + good * 0.04 ? pick(s, site.prize.filter((p) => !PUMP.includes(p)).concat(site.loot.slice(-2))) : pick(s, site.loot)
  return { id, n: 1, q: ITEMS[id].value < 9 || ITEMS[id].parts ? 1 : pick(s, [0, 0, 1, 1, 1, 2] as const) }
}

function findHands(s: State): void {
  s.hands = Array.from({ length: 3 }, () => {
    const trait = pick(s, Object.keys(TRAITS) as TraitId[]), skill = between(s, 1, 4)
    return { key: key(s), name: pick(s, NAMES), trait, skill, wage: Math.max(5, 7 + skill * 3 + TRAITS[trait].wage) }
  })
}
export const wageOf = (s: State, h: Hand, to: PlaceId): number => Math.round((h.wage + SITES[to].danger * 22) * (1 - levelOf(s, 'watch') * 0.05))
/** What they can be lent. Those who do not come back take it along. */
export const GEAR: readonly ItemId[] = ['knife', 'crossbow', 'vest', 'mask', 'suit', 'torch', 'bag', 'flare', 'bandage']
/** Out of 100. */
export function chances(h: Hand, to: PlaceId, gear: readonly Stack[]): { back: number; hurt: number; load: number } {
  const site = SITES[to], t = TRAITS[h.trait], with_ = (id: ItemId) => gear.some((g) => g.id === id)
  const safe = h.skill * 0.7 + t.care + (with_('crossbow') ? 2 : with_('knife') ? 1 : 0) + (with_('vest') ? 1.5 : 0) + (with_('mask') ? 1 : 0) + (with_('suit') ? 2 * site.rads : 0) + (with_('flare') ? 0.7 : 0) + (with_('bandage') ? 0.8 : 0)
  const risk = Math.max(0.01, site.danger * 0.75 - safe * 0.075)
  return { back: Math.round((1 - risk) * 100), hurt: Math.round(Math.min(0.9, risk * 1.5) * 100), load: Math.max(2, 4 + h.skill + t.load + (with_('bag') ? 4 : 0) + (with_('torch') ? 1 : 0)) }
}
export const canSend = (s: State, h: Hand, to: PlaceId): boolean => !s.over && !stormy(s) && s.chits >= wageOf(s, h, to) && s.hands.includes(h) && knownSites(s).includes(to)
export function send(s: State, h: Hand, to: PlaceId, gear: readonly ItemId[]): boolean {
  if (!canSend(s, h, to)) return false
  s.chits -= wageOf(s, h, to)
  const lent: Stack[] = []
  for (const id of gear) { const q = best(s, id), k = q !== null && takeOut(s, id, 1, q); if (k) lent.push(k[0]) }
  s.hands = s.hands.filter((x) => x !== h)
  s.trips.push({ key: key(s), hand: h, to, back: s.day + (SITES[to].hours > 5 ? 2 : 1), gear: lent })
  learn(s, 'watch', 5)
  return true
}
function returnOf(s: State, { hand, to, gear }: Trip): void {
  const { back, hurt: wound, load } = chances(hand, to, gear), site = SITES[to]
  if (roll(s) * 100 >= back) {
    s.report.push(`${hand.name} did not come back from ${site.name}.${gear.length ? ' Neither did what you lent.' : ''}`)
    s.fame = Math.max(0, s.fame - 2)
    return
  }
  const found = new Map<ItemId, number>(), luck = TRAITS[hand.trait].luck
  let room = load - (roll(s) * 100 < wound ? Math.ceil(load / 2) : 0)
  const hurtNow = room < load
  if (hand.trait === 'greedy') room -= 1
  while (room > 0) {
    const l = lootFor(s, to, luck)
    room -= Math.max(1, ITEMS[l.id].weight * 0.6)
    add(s, l.id, 1, l.q)
    found.set(l.id, (found.get(l.id) ?? 0) + 1)
  }
  // The great find. For the parts of the pump, almost nobody dares to go deep enough.
  if (roll(s) < 0.1 + luck * 0.03 + hand.skill * 0.02) {
    const id = pick(s, site.prize), rare = PUMP.includes(id)
    if (!rare || (roll(s) < 0.45 && !s.given.includes(id))) { add(s, id); found.set(id, (found.get(id) ?? 0) + 1) }
  }
  for (const g of gear) if (g.id !== 'flare' && g.id !== 'bandage') put(s.stock, g)
  s.report.push(`${hand.name} is back from ${site.name}${hurtNow ? ', bleeding,' : ''} with ${[...found].map(([id, n]) => count(id, n)).join(', ')}.`)
}

// -------------------------------------------------------------------- nights

function pickNews(s: State): NewsId {
  if (roll(s) < 0.3) return 'quiet'
  return pick(s, (Object.keys(NEWS) as NewsId[]).filter((n) => n !== s.news))
}
export const feeToday = (s: State): number => (s.day % FEE_DAYS === 0 ? 14 + Math.floor(s.day / 8) * 6 : 0)
/** The station needs these three. Says if that was the last one. */
export function giveToPump(s: State, id: ItemId): boolean {
  if (!PUMP.includes(id) || s.given.includes(id) || !take(s, id)) return false
  s.given.push(id)
  s.chits += 80
  s.fame += 10
  tell(s, `The pump has a new part: ${nameOf(id).toLowerCase()}.`)
  if (s.given.length < PUMP.length) return false
  end(s, 'won')
  return true
}
export function goOn(s: State): void { if (s.over === 'won') { s.over = null; s.free = true } }

/** The best thing to eat and drink that is not too good for it. */
export function sleep(s: State): void {
  if (s.over) return
  s.report = []
  const consume = (list: readonly [ItemId, number][], missing: number, what: string) => {
    const found = [...list].sort((a, b) => ITEMS[a[0]].value - ITEMS[b[0]].value).filter(([id]) => id !== 'dirty').concat(list.filter(([id]) => id === 'dirty')).find(([id]) => has(s, id) > 0)
    if (!found) { s.report.push(`Nothing to ${what}. You are weaker.`); hurt(s, missing, `There was nothing left to ${what}.`); return }
    if (takeOut(s, found[0])![0].fake) { s.report.push(`The ${ITEMS[found[0]].name.toLowerCase()} was not what it said on the label.`); hurt(s, 6, 'The label lied.'); if (roll(s) < 0.6) fallIll(s, 'gut'); return }
    if (found[1] < 0) { s.report.push('You drank dirty water. It was a long night.'); if (roll(s) < 0.5) fallIll(s, 'gut'); hurt(s, -found[1], 'The water was bad.') } else if (!ill(s, 'gut')) s.health = Math.min(100, s.health + found[1])
  }
  consume(MEALS, 16, 'eat')
  consume(DRINKS, 22, 'drink')
  if (s.over) return
  // Radiation eats what sleep gives.
  const heal = (ill(s, 'glow') ? 0 : 6) + (s.built.includes('bed') ? 4 : 0) + levelOf(s, 'whitedoor') * 2 - Math.floor(s.rads / 12)
  if (heal < 0) { s.report.push('The glow in your bones keeps you awake. You need rad tablets.'); hurt(s, -heal, 'It was the radiation, in the end.') } else s.health = Math.min(100, s.health + heal)
  s.rads = Math.max(0, s.rads - 3)

  const fee = feeToday(s)
  if (fee) {
    if (s.chits >= fee) { s.chits -= fee; s.report.push(`The council took its fee: ${fee} chits.`); if (s.debt) s.debt-- } else {
      s.debt++
      s.report.push(s.debt > 2 ? 'You could not pay the council again. They have given the booth to somebody else.' : `You could not pay the council. ${s.debt === 1 ? 'They wrote it down.' : 'One more time, and the booth is gone.'}`)
      if (s.debt > 2) end(s, 'debt')
    }
  }
  nightIll(s)
  if (s.over) return
  nightTabs(s)
  if (s.whispers && roll(s) < 0.6) { s.report.push('Somebody found out that what you sold was an imitation. Now everybody talks about it.'); s.fame = Math.max(0, s.fame - 2 - s.whispers); s.whispers = 0 }
  nightCrime(s)
  if (s.over) return
  s.day++
  s.hour = WAKE
  if (!s.free && s.day > LAST_DAY) end(s, 'thirst')
  if (s.over) return

  const grown = s.beds + (levelOf(s, 'greenway') > 2 ? 1 : 0)
  add(s, 'mushrooms', grown)
  s.report.push(`Your mushroom beds gave ${count('mushrooms', grown)}.`)
  // As long as the pump gives something, there is water for everyone. Later only every other day.
  if (s.free || s.day <= 10 || s.day % 2) { add(s, 'water'); s.report.push('The council gave out water: one for each.') } else s.report.push('No water from the council today. The pump did not run.')
  for (const o of s.orders.filter((o) => o.ready <= s.day)) { const { makes, n } = recipeOf(o.recipe); add(s, makes, n); s.report.push(`Your order is ready: ${count(makes, n)}.`) }
  s.orders = s.orders.filter((o) => o.ready > s.day)
  for (const c of s.cooking.filter((c) => c.ready <= s.day)) { add(s, c.out.id, c.out.n, c.out.q); s.report.push(`Ready this morning: ${count(c.out.id, c.out.n)}.`) }
  s.cooking = s.cooking.filter((c) => c.ready > s.day)
  const home = s.trips.filter((t) => t.back <= s.day)
  s.trips = s.trips.filter((t) => t.back > s.day)
  for (const t of home) returnOf(s, t)

  nightDemand(s)
  s.news = s.next
  s.next = pickNews(s)
  s.jobs = s.jobs.filter((j) => j.until >= s.day)
  while (s.jobs.length < 4) { const before = s.jobs.length; postJob(s); if (s.jobs.length === before && roll(s) < 0.3) break }
  findHands(s)
  for (const r of s.report) tell(s, r)
}
