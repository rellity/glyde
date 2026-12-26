// The Wardens, the Nightline, and those who belong to nobody. What happens at the counter besides trade is an `Encounter`: somebody says
// something, and you choose.

import { timesBuilt, unhide } from './home'
import { count, illegal, nameOf, PUMP, withTag, worth } from './items'
import { newsOf } from './people'
import { add, between, end, has, hurt, pick, put, roll, strength, take, tell, type Stack, type State } from './rules'

export interface Choice { label: string; /** What it takes. */ note?: string; can?: boolean; do: () => string }
export interface Encounter { who: string; face: 'warden' | 'boss' | 'robber' | 'stranger' | 'dogs' | 'none'; text: string; choices: Choice[] }
export interface Package { until: number; pay: number }

const warm = (s: State, by: number) => { s.heat = Math.max(0, Math.min(100, s.heat + by)) }
const like = (s: State, by: number) => { s.cartel = Math.max(-5, Math.min(5, s.cartel + by)) }
export const dirty = (k: Stack): boolean => !!k.hot || illegal(k.id)

// ------------------------------------------------------- your own four walls

export const GUARD_DAYS = 3, GUARD_WAGE = 18
export function hireGuard(s: State): boolean {
  if (s.chits < GUARD_WAGE) return false
  s.chits -= GUARD_WAGE
  s.guarded = Math.max(s.day - 1, s.guarded) + GUARD_DAYS
  return true
}
export const guarded = (s: State): boolean => s.guarded >= s.day

// ---------------------------------------------------------------- the Wardens

function caught(s: State, what: readonly Stack[]): string {
  const fine = Math.min(s.chits, 12 + Math.round(what.reduce((sum, k) => sum + worth(k.id, k.q) * k.n, 0) * 0.5))
  for (const k of what) s.stock = s.stock.filter((x) => x !== k)
  s.chits -= fine
  s.strikes++
  s.fame = Math.max(0, s.fame - 4)
  s.heat = 30
  tell(s, `The Wardens found ${what.map((k) => count(k.id, k.n)).join(', ')} in your shop.`)
  if (s.strikes >= 3) { end(s, 'exile'); return '"Three times is enough, trader. You will leave through the gate."' }
  return `They take it all, and ${fine} chits. "${s.strikes === 1 ? 'That was the first time.' : 'One more time, and you are out of this station.'}"`
}
function search(s: State): Encounter {
  const found = () => s.stock.filter(dirty), bribe = 14 + Math.round(s.heat * 0.35)
  const look = (): string => {
    const what = found()
    if (what.length) return caught(s, what)
    warm(s, -30)
    return 'They lift every lid, and find a shop. "Good day, trader."'
  }
  return {
    who: 'Constable Marsh', face: 'warden', text: newsOf(s.news).raid ? '"We open every bag today. Yours too."' : '"People talk about you, trader. We would like to have a look around."',
    choices: [
      { label: 'Let them look', note: found().length ? `They will find ${count(found()[0].id, found()[0].n)}${found().length > 1 ? ' and more' : ''}` : 'There is nothing to find', do: look },
      { label: 'Offer them something for their trouble', note: `${bribe} chits`, can: s.chits >= bribe, do: () => {
        s.chits -= bribe
        if (roll(s) < 0.75) { warm(s, -20); return '"A very clean shop. Anyone can see that from here."' }
        warm(s, 15)
        return `"Are you buying a Warden?" ${look()}`
      } },
      { label: 'Tell them about the Nightline', note: 'The Nightline will hear of it', do: () => {
        warm(s, -45); like(s, -3)
        s.chits += 15
        return '"Names. Good." They leave 15 chits on the counter, and do not look at anything.'
      } },
    ],
  }
}
/** To tell the Wardens about something stolen, instead of buying it. */
export function report(s: State): string {
  warm(s, -15); like(s, -1)
  s.chits += 8
  s.fame += 1
  return 'The Wardens take them away, and leave you 8 chits for it.'
}

// -------------------------------------------------------------- the Nightline

const DUES = 5
export const dueOf = (s: State): number => 12 + Math.floor(s.day / 6) * 5
function collector(s: State): Encounter {
  const due = dueOf(s)
  const later = () => { s.dues = s.day + DUES }
  return {
    who: 'Silk, of the Nightline', face: 'boss', text: `"A shop like this burns so easily. For ${due} chits, it will not. We are your friends."`,
    choices: [
      { label: 'Pay', note: `${due} chits`, can: s.chits >= due, do: () => { s.chits -= due; like(s, 1); later(); return '"See? Friends." Nobody will rob you for a while.' } },
      { label: 'Give goods instead', note: 'They choose', can: s.stock.some((k) => worth(k.id, k.q) >= 12), do: () => {
        const k = [...s.stock].sort((a, b) => worth(b.id, b.q) - worth(a.id, a.q)).find((k) => worth(k.id, k.q) <= due * 2.5 && worth(k.id, k.q) >= 12)
        if (!k) return '"There is nothing here that I would carry. Next time, then."'
        take(s, k.id, 1, k.q, !!k.hot); like(s, 1); later()
        return `Silk takes ${count(k.id, 1)}, and is content.`
      } },
      { label: 'Refuse', do: () => { like(s, -2); later(); return '"Brave." Silk looks at your door for a long time, as if to remember it.' } },
      { label: 'Call the Wardens', note: 'They have to believe you', do: () => {
        later()
        if (s.heat < 40) { like(s, -3); warm(s, -10); return 'Marsh is there in a minute. Silk smiles, and leaves without the money.' }
        like(s, -2); warm(s, 5)
        return '"You, calling us?" Marsh does not even come.'
      } },
    ],
  }
}
function parcel(s: State): Encounter {
  const pay = 26 + between(s, 0, 3) * 6
  return {
    who: 'Silk, of the Nightline', face: 'boss', text: `"Keep this for two days. It is not large. Do not open it. ${pay} chits when we fetch it."`,
    choices: [
      { label: 'Take the package', note: 'If the Wardens find it, it is yours', do: () => { s.parcel = { until: s.day + 2, pay }; add(s, 'dust', 2, 1); like(s, 1); return '"In the floor would be a good place. If you had such a floor."' } },
      { label: 'No, thank you', do: () => '"Nobody heard anything, then."' },
      { label: 'Take it, and bring it to the Wardens', do: () => { like(s, -3); warm(s, -35); s.chits += 20; s.fame += 2; return 'The Wardens pay 20 chits. By evening, everyone knows, and also the wrong ones.' } },
    ],
  }
}
function fetched(s: State): Encounter {
  const { pay } = s.parcel!
  const all = () => {
    const inFloor = s.hidden.find((k) => k.id === 'dust')
    let need = 2
    while (need && inFloor && inFloor.n > 0 && s.hidden.includes(inFloor)) { unhide(s, inFloor); need-- }
    return take(s, 'dust', 2)
  }
  const there = has(s, 'dust') + s.hidden.reduce((n, k) => n + (k.id === 'dust' ? k.n : 0), 0) >= 2
  return {
    who: 'Silk, of the Nightline', face: 'boss', text: '"You have something of ours."',
    choices: [
      { label: 'Give it back', note: `${pay} chits for you`, can: there, do: () => { all(); s.parcel = null; s.chits += pay; like(s, 1); return '"We will remember that. We remember everything."' } },
      { label: 'It is gone', do: () => { s.parcel = null; like(s, -3); return '"Then you owe us. Do not worry about how. We will find something."' } },
    ],
  }
}
/** The black market is for friends. */
export const invited = (s: State): boolean => s.cartel >= 1
export const askPrice = (s: State, k: Stack): number => Math.round(worth(k.id, k.q) * (PUMP.includes(k.id) ? 1.5 : 1.15) * (1 - Math.max(0, s.cartel - 1) * 0.04))
/** For an imitation too: they know who to sell it to. */
export const bidPrice = (s: State, k: Stack): number => Math.max(1, Math.floor(worth(k.id, k.q) * (k.seen ? 0.5 : 1) * (illegal(k.id) ? 0.85 : 0.55) * (1 + s.cartel * 0.02)))
export function buyDark(s: State, k: Stack): boolean {
  const price = askPrice(s, k)
  if (!invited(s) || !s.market.includes(k) || s.chits < price) return false
  s.chits -= price
  s.market = s.market.filter((x) => x !== k)
  add(s, k.id, k.n, k.q, k.hot)
  warm(s, 3)
  return true
}
export function sellDark(s: State, k: Stack): boolean {
  if (!invited(s) || !take(s, k.id, 1, k.q, !!k.hot, !!k.seen)) return false
  s.chits += bidPrice(s, k)
  s.stats.earned += bidPrice(s, k)
  warm(s, 2)
  return true
}
/** They take off the marks of an owner. */
export const cleanPrice = (k: Stack): number => Math.max(1, Math.round(worth(k.id, k.q) * 0.2))
export function clean(s: State, k: Stack): boolean {
  if (!k.hot || !invited(s) || s.chits < cleanPrice(k) || !take(s, k.id, 1, k.q, true)) return false
  s.chits -= cleanPrice(k)
  add(s, k.id, 1, k.q)
  return true
}
function stockMarket(s: State): void {
  s.market = []
  for (let i = 0; i < 4; i++) {
    const id = pick(s, withTag(pick(s, ['illegal', 'weapon', 'medicine', 'gear', 'electric'] as const)))
    if (!PUMP.includes(id)) put(s.market, { id, q: 1, n: 1, hot: !illegal(id) && roll(s) < 0.5 })
  }
  const open = PUMP.filter((id) => !s.given.includes(id))
  if (open.length && s.cartel >= 3 && roll(s) < 0.25) put(s.market, { id: pick(s, open), q: 1, n: 1 })
  for (const k of s.market) k.n = 1
}

// ----------------------------------------------------------------- robbers

const wealth = (s: State) => s.chits + s.stock.reduce((sum, k) => sum + worth(k.id, k.q) * k.n, 0)
function holdup(s: State): Encounter {
  const wants = Math.min(s.chits, 12 + Math.round(s.chits * 0.4)), mine = strength(s) + (guarded(s) ? 3 : 0) + (has(s, 'pistol') ? 4 : 0)
  return {
    who: 'A man with a pipe', face: 'robber', text: '"The box with the chits. Slowly." His hands shake.',
    choices: [
      { label: 'Give him the money', note: `${wants} chits`, do: () => { s.chits -= wants; return 'He runs before he has counted it.' } },
      { label: guarded(s) ? 'Nod to your guard' : 'Reach under the counter', note: mine >= 3 ? 'You are ready for this' : mine >= 1.5 ? 'It could go either way' : 'With bare hands', do: () => {
        if (has(s, 'pistol')) warm(s, 12)
        if (roll(s) * 5 < mine) { s.fame += 2; s.chits += 5; return 'He sees it, drops the pipe, and is gone. In his bag there are 5 chits.' }
        s.chits -= wants
        hurt(s, 18, 'It was a robber, and a pipe.')
        return 'He is faster. When you get up again, the box is empty.'
      } },
      { label: 'Set off the alarm', note: 'A trip alarm', can: has(s, 'alarm') > 0, do: () => { s.fame += 1; warm(s, 4); return 'The whole platform turns around. He does not stay to be looked at.' } },
      { label: '"When did you last eat?"', note: has(s, 'can') || has(s, 'stew') ? 'Food from your shelf' : 'You have nothing to give', can: has(s, 'can') + has(s, 'stew') > 0, do: () => {
        take(s, has(s, 'can') ? 'can' : 'stew')
        if (roll(s) < 0.7) { s.fame += 3; return 'He puts the pipe down. He eats standing up, crying a little, and thanks you.' }
        s.chits -= wants
        return 'He takes the food. Then he takes the money too.'
      } },
    ],
  }
}
/** Out of 100, for this night. */
export function burglary(s: State): number {
  if (guarded(s)) return 1
  const rich = Math.min(22, wealth(s) / 28), angry = s.cartel < 0 ? -s.cartel * 5 : 0, friends = s.cartel >= 2 ? 0.4 : 1
  return Math.round((4 + rich + angry) * friends * (1 - timesBuilt(s, 'lock') * 0.22))
}
/** Called while you sleep. */
export function nightCrime(s: State): void {
  if (s.day > 2 && roll(s) * 100 < burglary(s)) {
    if (has(s, 'alarm') && roll(s) < 0.8) s.report.push('Your alarm screamed in the night. Whoever it was left a shoe behind.')
    else {
      const gone: Stack[] = []
      for (let i = between(s, 2, 4); i > 0 && s.stock.length; i--) {
        // They know what is worth something.
        const k = [...s.stock].sort((a, b) => worth(b.id, b.q) - worth(a.id, a.q))[Math.floor(roll(s) ** 2 * s.stock.length)]
        if (PUMP.includes(k.id)) continue
        take(s, k.id, 1, k.q, !!k.hot, !!k.seen)
        put(gone, { ...k, n: 1 })
      }
      const chits = Math.round(s.chits * 0.2)
      s.chits -= chits
      s.report.push(`${s.cartel < -1 ? 'The Nightline was here' : 'Thieves were here'}. They took ${[...gone.map((k) => count(k.id, k.n)), `${chits} chits`].join(', ')}.`)
    }
  }
  warm(s, -7)
  stockMarket(s)
}

// ------------------------------------------------------------- at the counter

/** What comes between the customers of a shift, if anything. */
export function trouble(s: State): Encounter | null {
  if (s.parcel && s.day >= s.parcel.until) return fetched(s)
  if (newsOf(s.news).raid && s.heat < 95 && !s.log.some((l) => l.day === s.day && l.text === 'The Wardens were here.')) { tell(s, 'The Wardens were here.'); return search(s) }
  if (roll(s) * 130 < s.heat - 10) return search(s)
  if (s.day >= s.dues) return collector(s)
  if (!s.parcel && s.day > 3 && s.cartel >= 0 && roll(s) < 0.12) return parcel(s)
  if (s.day > 3 && s.cartel < 3 && roll(s) < 0.05 + Math.min(0.08, s.chits / 1500)) return holdup(s)
  return null
}

// ------------------------------------------------------------- the surface

/** What stands in your way up there. `cost` takes seconds of air. */
export function menace(s: State, kind: 'dogs' | 'raider' | 'stranger' | 'floor' | 'cache', cost: (air: number) => void, find: (n: number) => string, wound: (by: number) => void): Encounter {
  const might = strength(s) + (has(s, 'pistol') ? 4 : 0)
  if (kind === 'dogs') return {
    who: 'Dogs', face: 'dogs', text: 'Five of them. The ribs show. They have seen you first.',
    choices: [
      { label: 'Throw them some food', note: 'Meat or a can', can: has(s, 'meat') + has(s, 'can') > 0, do: () => { take(s, has(s, 'meat') ? 'meat' : 'can'); return 'They fight over it, and you walk past, very slowly.' } },
      { label: 'Light a flare', note: 'Uses it up', can: has(s, 'flare') > 0, do: () => { take(s, 'flare'); return 'Red light, white smoke, and the sound of many feet running away.' } },
      { label: 'Fight', note: might >= 3 ? 'You are armed' : might >= 1.5 ? 'With what you have' : 'With bare hands', do: () => { if (roll(s) * 5 < might) return 'The first one yelps. The others think again.'; wound(14 + between(s, 0, 10)); return 'You win, in a way. Your arm is torn open.' } },
      { label: 'Back away', note: 'It takes time', do: () => { cost(22); return 'Step by step, without turning around. It takes forever.' } },
    ],
  }
  if (kind === 'raider') return {
    who: 'A raider', face: 'robber', text: '"That is my house. Whatever is in your bag, half of it is mine."',
    choices: [
      { label: 'Pay', note: '12 chits', can: s.chits >= 12, do: () => { s.chits -= 12; return '"Pleasure." He even holds the door.' } },
      { label: 'Fight', note: might >= 3 ? 'You are armed' : might >= 1.5 ? 'With what you have' : 'With bare hands', do: () => { if (roll(s) * 6 < might) return `He runs, and leaves his things. ${find(2)}`; wound(20 + between(s, 0, 10)); return 'He hits first, and laughs, and is gone.' } },
      { label: '"I know Silk."', note: s.cartel >= 2 ? 'It is even true' : 'It is a lie', do: () => { if (s.cartel >= 2 || roll(s) < 0.3) return '"Why did you not say so?" He steps aside.'; wound(12); return '"Nobody knows Silk." It hurts.' } },
      { label: 'Run', note: 'It takes breath', do: () => { cost(28); return 'Down, around, up, and behind a door. He swears, somewhere.' } },
    ],
  }
  if (kind === 'stranger') return {
    who: 'A stranger', face: 'stranger', text: 'She sits against the wall and holds her leg. "I am not dead yet. Do not take my shoes."',
    choices: [
      { label: 'Give her a bandage', can: has(s, 'bandage') > 0, do: () => { take(s, 'bandage'); s.fame += 3; return `"Look behind the wall there. I hid it for myself." ${find(3)}` } },
      { label: 'Give her water', can: has(s, 'water') > 0, do: () => { take(s, 'water'); s.fame += 2; return `She drinks, and points at a loose board. ${find(1)}` } },
      { label: 'Take her bag', do: () => { s.fame = Math.max(0, s.fame - 4); return `She does not say anything. That is the worst part. ${find(2)}` } },
      { label: 'Go on', do: () => 'You leave her a little of your light.' },
    ],
  }
  if (kind === 'floor') return {
    who: 'The floor', face: 'none', text: 'The boards are black and soft. Under them it is a long way down.',
    choices: [
      { label: 'Feel your way along the wall', note: 'It takes time', do: () => { cost(14); return 'It creaks. It holds.' } },
      { label: 'Just go', do: () => { if (roll(s) < 0.55) return 'Three quick steps, and you are over.'; wound(12); return 'One leg goes through, up to the hip.' } },
    ],
  }
  return {
    who: 'A steel locker', face: 'none', text: 'Locked. Somebody wanted to come back for it.',
    choices: [
      { label: 'Use a crowbar', can: has(s, 'crowbar') > 0, note: 'Loud, but quick', do: () => { cost(5); return find(3) } },
      { label: 'Pick the lock', can: has(s, 'picks') > 0, note: 'Quiet', do: () => { cost(10); return find(3) } },
      { label: 'Kick it', note: 'It takes breath', do: () => { cost(16); return roll(s) < 0.4 ? find(2) : 'It has a dent now. Nothing else.' } },
      { label: 'Leave it', do: () => 'Not today.' },
    ],
  }
}
export const describe = (k: Stack): string => `${nameOf(k.id)}${k.hot ? ', stolen' : illegal(k.id) ? ', forbidden' : ''}`
