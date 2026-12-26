import { alpha, button, column, fade, heading, live, row, Scene, signal, stack, swap, text, when, type Child, type Pen, type Pointer } from 'glyde'
import { Bench, WORK_NAMES, workOf } from './bench'
import { askPrice, bidPrice, burglary, buyDark, clean, cleanPrice, dirty, GUARD_DAYS, GUARD_WAGE, guarded, hireGuard, invited, report, sellDark, trouble, type Encounter } from './crime'
import { ALL_GUILDS, GUILDS, LEVELS, needsOf, recipeOf, TITLES, type GuildId, type RecipeId } from './guilds'
import { ALL_WORKS, batch, build, canBuild, canPreserve, hide, preserve, roomLeft, roomOf, timesBuilt, unhide, WORKS, worksNeeds } from './home'
import { icon } from './icons'
import { count, FOODS, illegal, ITEMS, nameOf, processed, PUMP, QUALITY, worth, type ItemId, type Quality, type Tag } from './items'
import { donatable, donate, ILLS, mingle, mood, TRENDS } from './life'
import { person, stranger } from './folk'
import { AMBER, DARK, DIM, dust, GREEN, INK, PAPER, pool, RED, tiles as tiled, wood } from './look'
import { loupe, type Look } from './loupe'
import { kindOf, newsOf, TRAITS } from './people'
import { SITES, type PlaceId } from './places'
import {
  agrees, appraise, asks, canGo, canMake, canScrap, canSend, canSpend, chances, chilled, counter, deliver, emptyOffer, enough, feeOf, feeToday, friendOf, GEAR, giveToPump, goOn, guestsToday, hardness, has, hoursLeft, inspect, joinGuild, judgeOwn, judgeWare,
  knownSites, LAST_DAY, learnRecipe, LESSON_HOURS, lessonPrice, levelOf, offer, orderable, orderIt, orderPrice, ready, recipePrice, recipesOf, send, SHOP_HOURS, shown, sides, sleep, spend, stormy, tabLimit, takeLesson, takeOut, talk as chat, usable, use, wageOf,
  type Guest, type Hand, type Offer, type Stack, type State,
} from './rules'
import { allSounds, playMusic, sound, type sounds } from './sounds'
import { changed, keep, life } from './store'
import { bar, chip, choice, colorOf, entry, Options, panel, picture, plain, section, small, strong, talk, tight, tiles, title, type Tile } from './ui'
import { Up } from './up'

type Page = 'hub' | 'shop' | 'craft' | 'guilds' | 'guild' | 'up' | 'site' | 'booth' | 'board' | 'stock' | 'dark' | 'night' | 'over' | 'pause' | 'news'
const TAGS: Partial<Record<Tag, string>> = { metal: 'Metal', electric: 'Electronics', cloth: 'Cloth', chemical: 'Chemistry', food: 'Food', water: 'Water', medicine: 'Medicine', weapon: 'Weapons', gear: 'Gear', warm: 'Warm things', luxury: 'Luxuries' }
const clock = (hour: number) => `${Math.floor(hour)}:00`
const keyOf = (k: Stack) => `${k.id}-${k.q}-${k.hot ? 'h' : ''}${k.seen ? 'f' : ''}`
const likes = (tags: readonly Tag[]) => tags.map((t) => (TAGS[t] ?? t).toLowerCase()).join(', ')

/** The menu, which this file cannot import, because the menu begins this scene. */
export const front: { menu: (new () => Scene) | null } = { menu: null }

/** The booth, and everything that can be done from it. */
export class Station extends Scene {
  background = INK as '#fff'
  assets = allSounds
  page = signal<Page>('hub')
  guest = signal<Guest | null>(null)
  encounter = signal<Encounter | null>(null)
  offer = signal<Offer>(emptyOffer())
  said = signal(''); private words = signal('')
  private queue: Guest[] = []
  private touched = signal(-1)
  private inShift = signal(false)
  private guildId: GuildId = 'junkers'
  private place: PlaceId = 'kettle'
  private lent = signal<ItemId[]>([])
  private chosenItem = signal<string | null>(null)
  private look = signal<(Look & { done: (real: boolean) => void }) | null>(null)
  private glass = { x: 60, y: 40 }
  /** From 0, outside, to 1, at the counter. */
  private here = 0; private leaving = false; private face: Guest | null = null; private stranger: string | null = null
  private pleased = 0
  private toast = signal(''); private toasted = 0
  constructor(private greeting: string[] = [], private first: Page = 'hub') { super() }
  enter() {
    playMusic(this.audio, 'below')
    const s = life()
    this.page.value = s.over ? 'over' : this.greeting.length ? 'news' : this.first
  }
  private act(fn: () => unknown, name: keyof typeof sounds = 'tap') { const r = fn(); sound(this.audio, r === false ? 'no' : name); if (this.inShift.peek()) changed(); else keep(); if (life().over) this.page.value = 'over' }
  private open(page: Page) { sound(this.audio, 'move'); this.page.value = page }
  private tell(t: string) { this.toast.value = t; this.toasted = 3.5 }

  // --------------------------------------------------------------- a shift

  startShift() {
    const s = life()
    if (!canSpend(s, SHOP_HOURS)) return
    this.inShift.value = true
    spend(s, SHOP_HOURS)
    this.queue = guestsToday(s)
    this.page.value = 'shop'
    sound(this.audio, 'bell')
    this.next()
  }
  private next() {
    const s = life(), was = this.guest.peek() || this.stranger
    if (s.over) return this.endShift()
    const go = () => {
      if (!this.queue.length) return this.endShift()
      const e = trouble(s)
      this.offer.value = emptyOffer(); this.touched.value = -1; this.words.value = ''
      if (e) { this.guest.value = null; this.stranger = e.face; this.encounter.value = e; this.leaving = false; this.here = 0; sound(this.audio, 'no') } else {
        const g = this.queue.shift()!
        mingle(s)
        this.stranger = null
        this.face = g; this.leaving = false; this.here = 0; this.pleased = 0
        const f = friendOf(s, g), hello = kindOf(g.kind).hello
        this.said.value = g.asks ? `I was told you have an eye for things. ${g.asks.pay} chits, if you tell me whether this is real.` : f && f.trust > 0 ? `Me again. ${hello[g.seed % hello.length]}` : hello[g.seed % hello.length]
        this.guest.value = g
        sound(this.audio, 'bell')
      }
      changed()
    }
    this.guest.value = null; this.encounter.value = null; this.look.value = null
    if (was) { this.leaving = true; this.play(this.wait(0.45, go)) } else go()
  }
  private *wait(seconds: number, then: () => void) { yield seconds; then() }
  private endShift() {
    this.inShift.value = false; this.stranger = null; this.face = null; this.guest.value = null
    keep()
    this.page.value = life().over ? 'over' : 'hub'
  }
  private propose() {
    const s = life(), g = this.guest.peek()!, o = this.offer.peek(), r = offer(s, g, o)
    const line = (list: string[]) => list[Math.floor(Math.random() * list.length)]
    if (r === 'deal') { this.offer.value = emptyOffer(); this.touched.value = -1; this.pleased = 1; this.said.value = line(['Done. Pleasure.', 'A fair trade. Rare these days.', 'Good. Anything else?', 'Take it before I change my mind.']); sound(this.audio, 'deal') }
    else if (r === 'no') { this.pleased = -1; this.said.value = line(['Do I look that hungry?', 'No. Put something on top.', 'My grandmother would laugh, if she could.', 'That is not enough, and you know it.']); sound(this.audio, 'no') }
    else {
      this.pleased = -1; sound(this.audio, 'bad')
      this.tell(r === 'leaves' ? `${g.name} has had enough, and leaves.` : r === 'fake' ? `"This is an imitation!" ${g.name} shouts it, so that everyone hears.` : g.kind === 'guard' ? '"Where do you have this from?" The Wardens will hear of it.' : `"This belongs to my neighbor!" ${g.name} walks out.`)
      this.offer.value = emptyOffer()
      this.next()
    }
    changed()
  }
  /** Moves one piece on or off the table. */
  private give(k: Stack, by: number) {
    const o = this.offer.peek(), give = o.give.map((x) => ({ ...x })), at = give.find((x) => keyOf(x) === keyOf(k)), all = shown(life().stock).find((x) => keyOf(x) === keyOf(k))?.n ?? 0
    if (by > 0 && (at?.n ?? 0) >= all) return
    if (at) at.n += by; else give.push({ ...k, n: 1 })
    this.offer.value = { ...o, give: give.filter((x) => x.n > 0) }
    sound(this.audio, 'take')
  }
  private get(ware: number, by: number) {
    const o = this.offer.peek(), get = o.get.map((x) => ({ ...x })), at = get.find((x) => x.ware === ware), g = this.guest.peek()!
    this.touched.value = ware
    if (by > 0 && (at?.n ?? 0) >= g.wares[ware].n) return
    if (at) at.n += by; else get.push({ ware, n: 1 })
    this.offer.value = { ...o, get: get.filter((x) => x.n > 0) }
    sound(this.audio, 'take')
  }
  /** Above 0 they pay, below 0 you do. */
  private chits(by: number) {
    const o = this.offer.peek(), g = this.guest.peek()!, now = Math.max(-life().chits, Math.min(g.chits, o.chitsGot - o.chitsGiven + by))
    this.offer.value = { ...o, chitsGot: Math.max(0, now), chitsGiven: Math.max(0, -now) }
    sound(this.audio, 'move')
  }

  // --------------------------------------------------------------- picture

  private get tall() { return this.camera.width < 860 }
  /** Part of the screen for the interface: of its height on a phone, and in points beside it otherwise. */
  private get side() { return Math.min(620, Math.max(430, this.camera.width * 0.47)) }
  frame() {
    const { camera } = this
    camera.x = 0; camera.y = -128
    if (this.tall) { camera.fit(420, 330, camera.width, camera.height * 0.4); camera.shiftY = 0.27 }
    else { camera.fit(560, 460, camera.width - this.side, camera.height); camera.zoom = Math.max((camera.width - this.side) / 760, camera.zoom); camera.shiftY = 0.02 }
    camera.shiftX = this.tall ? 0 : this.side / camera.width / 2
  }
  step(dt: number) {
    this.here += ((this.leaving ? 0 : this.face || this.stranger ? 1 : 0) - this.here) * Math.min(1, dt * 5)
    this.pleased *= 1 - dt * 0.4
    if (this.toasted > 0 && (this.toasted -= dt) <= 0) this.toast.value = ''
  }
  pointerDown(p: Pointer) { this.pointerMove(p) }
  pointerMove(p: Pointer) { if (this.look.peek()) { this.glass.x = Math.max(-110, Math.min(110, p.x)); this.glass.y = Math.max(-110, Math.min(110, p.y + 150)) } }
  actions = { left: ['ArrowLeft', 'StickLeft'], right: ['ArrowRight', 'StickRight'], up: ['ArrowUp', 'StickUp'], down: ['ArrowDown', 'StickDown'] }
  keyDown(code: string) {
    if (this.look.peek()) { const { glass } = this, by = 14; if (code === 'ArrowLeft') glass.x -= by; if (code === 'ArrowRight') glass.x += by; if (code === 'ArrowUp') glass.y -= by; if (code === 'ArrowDown') glass.y += by }
    if (code !== 'Escape' && code !== 'PadB' && code !== 'PadStart') return
    if (this.look.peek()) { this.look.value = null; return }
    const p = this.page.peek()
    if (p === 'shop' || p === 'over') return
    this.open(p === 'hub' ? 'pause' : p === 'guild' ? 'guilds' : p === 'site' ? 'up' : 'hub')
  }
  draw(g: Pen) {
    const time = this.steps / this.stepRate, s = life(), b = this.camera.bounds, cx = (b.left + b.right) / 2, dark = s.news === 'dark' ? 0.55 : 1
    const flicker = dark * (0.9 + 0.1 * Math.sin(time * 1.3) - (Math.sin(time * 0.7) > 0.985 ? 0.35 : 0))
    // The platform
    g.rect(cx, -190, b.right - b.left + 4, 420, '#7f9a8c', { shader: tiled, value: 26 })
    g.rect(cx, -330, b.right - b.left + 4, 36, '#7a3a2c'); g.rect(cx, -310, b.right - b.left + 4, 5, '#c9b27a')
    g.rect(cx, 0, b.right - b.left + 4, 150, '#1f1a17')
    // The tunnel
    g.polygon([-330, 10, -330, -150, -296, -210, -240, -232, -184, -210, -150, -150, -150, 10], '#0a0807'); g.line([-330, 10, -330, -150, -296, -210, -240, -232, -184, -210, -150, -150, -150, 10], '#4a4038', { width: 9 })
    g.circle(-240 + Math.sin(time * 0.3) * 10, -110, 3, '#f2a93b'); g.circle(-240 + Math.sin(time * 0.3) * 10, -110, 14, '#f2a93b22')
    // Others on the platform
    for (let i = 0; i < 4; i++) { const f = ((time * (0.012 + i * 0.004) + i * 0.27) % 1) * 900 - 450, x = i % 2 ? f : -f, y = -34 - i * 5; g.at({ x, y: y + Math.abs(Math.sin(time * 5 + i)) * -2, scale: 0.5 }, (g) => { g.polygon([-34, 80, -28, -60, 0, -84, 28, -60, 34, 80], '#241e1a'); g.circle(0, -100, 21, '#241e1a') }) }
    // The name of the station
    g.rect(52, -262, 232, 56, INK, { radius: 5 }); g.rect(52, -262, 222, 46, '#1f3a3a', { radius: 3 }); g.rect(52, -262, 212, 36, '#264848', { radius: 2 }); g.text('LAST STOP', 52, -262, { size: 25, color: '#efe0b8', weight: 800 })
    for (const x of [-30, 134]) g.line([x, -290, x, -340], '#120d0a', { width: 5 })
    g.blend('add', (g) => g.rect(52, -190, 700, 480, alpha('#ffb85a', 0.2 * flicker), { shader: pool }))

    // Whoever is there
    if (this.here > 0.01 && (this.face || this.stranger)) g.at({ x: (1 - this.here) * (this.leaving ? 260 : -260), y: 6 + Math.abs(Math.sin(this.here * 14)) * (1 - this.here) * -12 }, (g) => {
      if (this.stranger) stranger(g, this.stranger, time)
      else if (this.face) person(g, this.face.kind, this.face.seed, time, this.pleased || (this.face.patience > 2 ? 0.25 : -0.4), s.sick > 30 && this.face.seed % 100 < s.sick)
    })
    // The booth around it
    const L = Math.min(b.left, -300), R = Math.max(b.right, 300)
    for (const [from, to] of [[L - 2, -198], [198, R + 2]]) {
      const x = (from + to) / 2, w = to - from
      g.rect(x, -160, w, 420, '#4a3426', { shader: wood }); g.rect(from < 0 ? to : from, -160, 9, 420, INK)
      for (const y of [-232, -154, -76]) { g.rect(x, y, w, 11, INK); g.rect(x, y - 1, w, 6, '#8a5f3c') }
    }
    g.rect(cx, -338, b.right - b.left + 4, 40, '#3a281d', { shader: wood }); g.rect(cx, -318, b.right - b.left + 4, 6, INK)
    // Your own things on the shelves
    let n = 0
    for (const k of s.stock) for (let i = 0; i < Math.min(2, k.n); i++) { const left = n % 2 === 0, col = Math.floor(n / 6), shelf = Math.floor(n / 2) % 3; n++; const x = left ? -230 - col * 42 : 230 + col * 42; if (x < L + 12 || x > R - 12) continue; icon(g, k.id, x, -256 + shelf * 78, 40) }
    // Counter
    g.rect(cx, (b.bottom + 2) / 2, b.right - b.left + 4, b.bottom + 2, '#6b4a2f', { shader: wood }); g.rect(cx, 2, b.right - b.left + 4, 8, INK); g.rect(cx, 9, b.right - b.left + 4, 9, '#a8794c')
    const o = this.offer.peek(), gu = this.guest.peek()
    if (gu) {
      o.get.flatMap((x) => Array<ItemId>(Math.min(3, x.n)).fill(gu.wares[x.ware].id)).slice(0, 6).forEach((id, i) => icon(g, id, -150 + i * 25, 34 + (i % 2) * 11, 50))
      o.give.flatMap((x) => Array<ItemId>(Math.min(3, x.n)).fill(x.id)).slice(0, 6).forEach((id, i) => icon(g, id, 30 + i * 25, 34 + (i % 2) * 11, 50))
    } else { g.rect(-120, 30, 70, 9, INK, { rotation: -0.1 }); g.rect(-120, 28, 64, 7, '#eadcbc', { rotation: -0.1 }); g.circle(130, 26, 17, INK); g.circle(130, 24, 14, '#8e959a'); g.circle(130, 20, 5, '#e0bb5a') }
    // The lamp
    const sway = Math.sin(time * 0.9) * 0.04
    g.at({ x: -122, y: -330, rotation: sway }, (g) => { g.line([0, 0, 0, 52], INK, { width: 4 }); g.polygon([-32, 74, -15, 50, 15, 50, 32, 74], INK); g.polygon([-26, 71, -13, 53, 13, 53, 26, 71], '#4a6a5a'); g.circle(0, 75, 9, '#fff3c4'); g.blend('add', (g) => { g.rect(0, 80, 260, 200, alpha('#ffd27a', 0.5 * flicker), { shader: pool }); g.rect(100, 270, 860, 640, alpha('#ffb85a', 0.2 * flicker), { shader: pool }) }) })
    g.rect(cx, -140, b.right - b.left, 500, alpha('#ffe9c0', 0.12), { shader: dust })
    if (dark < 1) g.rect(cx, (b.top + b.bottom) / 2, b.right - b.left + 4, b.bottom - b.top + 4, '#0a080755')
    const look = this.look.peek()
    if (look) { g.rect(cx, (b.top + b.bottom) / 2, b.right - b.left + 4, b.bottom - b.top + 4, '#120d0acc'); g.at({ y: -150 }, (g) => loupe(g, look, this.glass.x, this.glass.y, time)) }
  }

  // ------------------------------------------------------------- interface

  ui(): Child {
    const narrow = live(() => this.tall), size = live(() => `${this.camera.width} ${this.camera.height}`)
    return stack({ width: 'grow', height: 'grow' }, [
      swap(() => narrow.value, (tall) => column(() => (size.value, {
        place: tall ? 'bottom' : 'right', width: tall ? 'grow' : this.side, height: tall ? Math.round(this.camera.height * 0.6) : 'grow', padding: tall ? [0, 6, 6, 6] : 10,
      }), column([panel, { width: 'grow', height: 'grow', padding: 0, gap: 0 }], [this.head(tall), column({ width: 'grow', height: 'grow', scroll: true, padding: tall ? 13 : 18, gap: 12 }, swap(() => this.look.value ?? this.page.value, (p) => (typeof p === 'object' ? this.examine(p) : this.show(p)))),
        swap(() => (this.page.value === 'shop' && !this.look.value && !this.encounter.value ? this.guest.value : null), (g) => g && this.scales(g))]))),
      when(() => this.toast.value, () => column(() => (size.value, { place: 'top-left', width: this.tall ? 'grow' : this.camera.width - this.side, align: 'center', padding: 12 }), text(() => this.toast.value, { fill: INK, color: PAPER, radius: 8, padding: [10, 14], border: { width: 2, color: AMBER }, maxWidth: 420, lineHeight: 1.35, weight: 700 }))),
    ])
  }
  private show(p: Page): Child {
    const pages: Record<Page, () => Child> = {
      hub: () => this.hub(), shop: () => this.shop(), craft: () => this.craft(), guilds: () => this.guilds(), guild: () => this.guild(), up: () => this.up(), site: () => this.site(), booth: () => this.live((s) => this.booth(s)),
      board: () => this.board(), stock: () => this.stock(), dark: () => this.dark(), night: () => this.night(), over: () => this.end(), pause: () => this.pause(), news: () => this.news(),
    }
    return pages[p]()
  }
  private head(tall: boolean): Child {
    return row({ width: 'grow', padding: tall ? [8, 12] : [10, 18], gap: tall ? 10 : 16, align: 'center', justify: 'between', fill: DARK, radius: 8 }, [
      column({ gap: 1 }, [text(() => `Day ${life().day}`, { weight: 800, size: 17, lineHeight: 1.1 }), text(() => clock(life().hour), { size: 14, color: DIM, lineHeight: 1.1 })]),
      text(() => `${life().chits} chits`, { weight: 800, size: 17, color: AMBER }),
      column({ gap: 4 }, [text(() => (life().ills.length ? ILLS[life().ills[0].id].name : 'Health'), () => ({ size: 13, weight: 700, lineHeight: 1.1, color: life().ills.length ? '#ff8a70' : PAPER })), bar(() => life().health / 100, () => colorOf(life().health / 100), 78)]).label(() => `Health: ${Math.round(life().health)} percent`),
      column({ gap: 4 }, [text('Dose', { size: 13, weight: 700, lineHeight: 1.1 }), bar(() => life().rads / 100, () => (life().rads > 50 ? RED : '#b8ee4a'), 54)]).label(() => `Radiation: ${Math.round(life().rads)} percent`),
      row({}, when(() => !this.inShift.value && !life().over, () => button([choice, tight, { padding: [7, 10] }], () => this.open(this.page.peek() === 'pause' ? 'hub' : 'pause'), 'Menu'))),
    ])
  }
  private toPage(to: Page = 'hub', name = 'Back'): Child { return button(choice, () => this.open(to), name) }
  private top(name: string, about: string | null = null): Child { return column({ width: 'grow', gap: 4 }, [heading(1, name, title), about && text(about, small)]) }
  /** Built again whenever the life changes. */
  private live(render: (s: State) => Child): Child { return swap(() => ({ s: life() }), ({ s }) => column({ width: 'grow', gap: 12 }, render(s))) }

  private hub(): Child {
    return this.live((s) => {
      const news = newsOf(s.news), fee = feeToday(s), open = canSpend(s, SHOP_HOURS), pump = PUMP.filter((id) => s.given.includes(id)).length
      return [
        column({ width: 'grow', gap: 4 }, [heading(1, news.title, title), text(news.about, small)]),
        s.free ? null : column({ width: 'grow', gap: 7, fill: DARK, radius: 8, padding: 11 }, [
          row({ width: 'grow', justify: 'between' }, [text('The water pump', { weight: 800, size: 15 }), text(`${LAST_DAY - s.day + 1} days left`, { size: 15, color: LAST_DAY - s.day < 8 ? '#ff8a70' : DIM })]),
          row({ gap: 7, align: 'center' }, PUMP.map((id) => {
            const done = s.given.includes(id), can = !done && has(s, id) > 0
            return button([choice, { width: 'fit', padding: 5, align: 'center', gap: 4 }, can ? strong : { fill: done ? '#3a4a2f' : DARK }], () => this.act(() => { if (!can) { this.tell(done ? 'It is in the pump already.' : `${nameOf(id)}: ${ITEMS[id].about}`); return } if (giveToPump(s, id)) sound(this.audio, 'won'); else this.tell('It turns more quietly now. 80 chits from the council.') }, can ? 'good' : 'move'),
              [picture(id, 40), text(done ? 'In place' : can ? 'Build in' : 'Missing', { size: 12, lineHeight: 1.1 })]).label(`${nameOf(id)}: ${done ? 'in place' : can ? 'build it in' : 'missing'}`)
          })),
          pump === 0 && s.day < 4 ? text('Without these three parts it stops for good. A guild can make them, or you, or somebody finds or sells one.', small) : null,
        ]),
        fee > 0 && text(`The council takes ${fee} chits tonight.`, { size: 15, color: s.chits < fee ? '#ff8a70' : PAPER, weight: 700 }),
        column({ width: 'grow', gap: 7 }, [
          entry('Open the shop', open ? `${SHOP_HOURS} hours` : 'Too late for today', null, () => this.startShift(), strong).disabled(!open).autoFocus(),
          entry('Workbench', 'Make things, or take them apart', null, () => this.open('craft')),
          entry('Go up, or send someone', stormy(s) ? 'The gate is shut today' : s.trips.length ? `${s.trips.map((t) => t.hand.name).join(' and ')} ${s.trips.length > 1 ? 'are' : 'is'} up there` : 'What lies in the houses above', null, () => this.open('up')),
          entry('Guilds', 'Learn a trade, buy recipes, order work', null, () => this.open('guilds')),
          entry('Notice board', `${s.jobs.length} jobs, and what people want`, null, () => this.open('board')),
          entry('Your things', s.ills.length ? 'You are ill: something here may help' : `${s.stock.reduce((n, k) => n + k.n, 0)} pieces`, null, () => this.open('stock')),
          entry('The booth', s.cooking.length ? `${s.cooking.length} at work until tomorrow` : 'Build equipment, hide things', null, () => this.open('booth')),
          invited(s) && entry('The Nightline', 'Buys and sells what nobody else does', null, () => this.open('dark'), { border: { width: 2, color: '#7a9a3a' } }),
          entry('Sleep until morning', `${hoursLeft(s)} hours left today`, null, () => { this.act(() => sleep(s), 'sleep'); if (!s.over) this.page.value = 'night' }),
        ]).role('navigation').label('What to do').arrows(),
      ]
    })
  }
  private news(): Child { return [this.top('Home again'), ...this.greeting.map((t) => text(t, plain)), button([choice, strong], () => { this.greeting = []; this.open('hub') }, 'Go on').autoFocus()] }
  private night(): Child {
    const s = life()
    return [
      this.top(`Day ${s.day}`, newsOf(s.news).title),
      column({ width: 'grow', gap: 8 }, s.report.map((r) => text(r, plain))),
      s.next !== 'quiet' && levelOf(s, 'ledger') > 1 ? text(`The Ledger says for tomorrow: ${newsOf(s.next).title.toLowerCase()}.`, small) : null,
      button([choice, strong], () => this.open('hub'), 'Get up').autoFocus(),
    ]
  }
  private end(): Child {
    const s = life(), won = s.over === 'won'
    const words = { won: ['The water runs', 'The pump starts, coughs once, and then it hums as it did when you were a child. On the platform somebody begins to clap. The council hangs a sign on your booth: open for as long as there is a station.'], thirst: ['The last drop', 'The pump stopped in the night. By noon, people carry what they own up the stairs and through the gate. You lock the booth, although nobody will come.'], dead: ['Closed', s.log[0]?.text ?? 'You did not wake up.'], debt: ['Under new management', 'The council gives the booth to somebody who pays. You may keep one bag.'], exile: ['Through the gate', 'Three times the Wardens found what must not be here. The gate opens for you, and then it closes.'] } as const
    const [head, body] = words[s.over ?? 'dead']
    return [
      heading(1, head, [title, { size: 32, color: won ? AMBER : PAPER }]), text(body, { size: 17, lineHeight: 1.5 }),
      row({ gap: 7 }, [text(`Day ${s.day}`, chip), text(`${s.stats.deals} trades`, chip), text(`${s.stats.made} made`, chip), text(`${s.stats.trips} trips`, chip)]),
      column({ width: 'grow', gap: 7 }, [
        won && button([choice, strong], () => { goOn(s); keep(); this.page.value = 'hub' }, 'Go on with the shop').autoFocus(),
        won ? button(choice, () => this.leave(), 'To the menu') : button([choice, strong], () => this.leave(), 'To the menu').autoFocus(),
      ]).arrows(),
    ]
  }
  private leave() { if (front.menu) void this.game?.go(front.menu, fade({ color: INK, seconds: 0.5 })) }
  private pause(): Child {
    const options = signal(false)
    return swap(() => options.value, (o) => (o ? Options(this.game, () => { options.value = false }) : [
      this.top('Last Stop', 'The game is kept after everything that you do here.'),
      column({ width: 'grow', gap: 7 }, [button([choice, strong], () => this.open('hub'), 'Go on').autoFocus(), button(choice, () => { options.value = true }, 'Options'), button(choice, () => this.leave(), 'To the menu')]).arrows(),
    ]))
  }

  // ------------------------------------------------------------------ shop

  private shop(): Child {
    return swap(() => this.encounter.value ?? this.guest.value, (who) => {
      if (!who) return text('The door closes. The next one is already waiting.', small)
      if ('choices' in who) { this.said.value = ''; return swap(() => this.said.value, () => talk(who, this.said, () => this.next(), (t) => { this.said.value = t; changed() })) }
      return column({ width: 'grow', gap: 11 }, this.barter(who))
    })
  }
  private across(size = 83) { return Math.max(3, Math.floor(((this.tall ? this.camera.width - 12 : this.side - 20) - 40) / size)) }
  private barter(g: Guest): Child {
    const s = life(), kind = kindOf(g.kind), { offer: o } = this
    const mine = (): Tile[] => { const giving = o.value.give; return shown(life().stock).map((k) => ({ ...k, key: keyOf(k), n: k.n - (giving.find((x) => keyOf(x) === keyOf(k))?.n ?? 0) })).filter((k) => k.n > 0).map((k) => { const want = k.id === g.need ? 2 : ITEMS[k.id].tags.some((t) => g.wants.includes(t)) ? 1 : 0; return { ...k, lit: want === 2, note: want === 2 ? 'wanted' : want ? 'likes' : ' ' } }).sort((a, b) => +(b.note === 'wanted') * 2 + +(b.note === 'likes') - +(a.note === 'wanted') * 2 - +(a.note === 'likes')) }
    const theirs = (): Tile[] => { life(); const got = o.value.get; return g.wares.map((w, i) => ({ key: `${i}`, id: w.id, q: w.looks, n: w.n - (got.find((x) => x.ware === i)?.n ?? 0), hot: w.hot && w.seen, fake: w.known, lit: this.touched.value === i })).filter((w) => w.n > 0) }
    const onTable = (list: () => Tile[], press: (t: Tile) => void) => tiles(list, press, () => Math.max(2, Math.floor(this.across() / 2)), 'Nothing yet.', 74)
    const picked = () => (this.touched.value >= 0 ? g.wares[this.touched.value] : null)
    return [
      column({ width: 'grow', gap: 5 }, [
        row({ width: 'grow', justify: 'between', align: 'center' }, [heading(1, `${g.name}, ${kind.name.toLowerCase()}`, title), text(() => { life(); return '●'.repeat(Math.max(0, g.patience)) + '○'.repeat(Math.max(0, kind.patience - g.patience)) }, { size: 14, color: AMBER, letterSpacing: 2 }).label(() => { life(); return `Patience: ${g.patience}` })]),
        text(() => `"${this.said.value}"`, { size: 17, lineHeight: 1.4 }),
        text(() => { life(); return `${g.need ? `Needs ${count(g.need, 1)}. ` : ''}Likes ${likes(g.wants)}. Has ${g.chits} chits.` }, small),
      ]),
      when(() => { life(); return g.asks }, () => {
        const a = g.asks!
        return entry(`Look at the ${ITEMS[a.id].name.toLowerCase()}`, `${a.pay} chits, if you are right`, null, () => this.examining({ id: a.id, fake: a.fake, seed: g.seed, skill: levelOf(s, 'appraisers'), done: (real) => { const right = appraise(s, g, real); this.said.value = right ? 'I thought so. Here, as promised.' : 'My cousin says something else, and my cousin was right.'; sound(this.audio, right ? 'deal' : 'bad') } }), strong, picture(a.id, 40))
      }),
      section('THEIRS'), tiles(theirs, (t) => this.get(+t.key, 1), () => this.across(), 'All of it is on the table.'),
      when(() => picked(), () => row({ width: 'grow', gap: 8, align: 'center' }, [
        text(() => { const w = picked()!; life(); return `${ITEMS[w.id].name}, ${w.known ? 'an imitation' : QUALITY[w.looks]}${w.hot && w.seen ? ', stolen' : ''}. Worth about ${Math.round(worth(w.id, w.looks) * mood(s, w.id))}.` }, [small, { width: 'grow' }]),
        button([choice, tight], () => this.act(() => { const r = inspect(s, g, this.touched.peek()); this.said.value = r === 'bad' ? 'Well. It has been used a little.' : r === 'stolen' ? 'Where it comes from? From a friend.' : 'Satisfied?'; if (r === 'stolen') this.tell('There is the mark of somebody else on it.') }), 'Check'),
        s.member.includes('appraisers') && button([choice, tight], () => { const i = this.touched.peek(), w = g.wares[i]; this.examining({ id: w.id, fake: !!w.fake, seed: g.seed + i * 7, skill: levelOf(s, 'appraisers'), done: (real) => { const r = judgeWare(s, g, i, real); this.said.value = r === 'right' ? 'All right, all right. Not so loud.' : r === 'wrong' ? 'An imitation? How dare you!' : 'You see? As I said.' } }) }, 'Monocle'),
      ])),
      when(() => { life(); return g.wares.some((w) => w.hot && w.seen && w.n) }, () => entry('Call the Wardens', 'For what is stolen here', null, () => this.act(() => { this.tell(report(s)); for (const w of g.wares) if (w.hot && w.seen) w.n = 0; this.next() }))),
      section('YOURS'), tiles(mine, (t) => this.give({ id: t.id, q: t.q as Quality, n: 1, hot: t.hot, ...(t.fake && { seen: true, fake: true }) }, 1), () => this.across(), 'Your shelves are empty.'),
      column({ width: 'grow', gap: 9, fill: DARK, radius: 8, padding: 11 }, [
        row({ width: 'grow', gap: 10 }, [
          column({ width: '50%', gap: 5 }, [text('You get', { size: 14, weight: 800 }), onTable(() => o.value.get.map((x) => ({ key: `${x.ware}`, id: g.wares[x.ware].id, q: g.wares[x.ware].looks, n: x.n })), (t) => this.get(+t.key, -1))]),
          column({ width: '50%', gap: 5 }, [text('You give', { size: 14, weight: 800 }), onTable(() => o.value.give.map((k) => ({ ...k, key: keyOf(k) })), (t) => this.give({ id: t.id, q: t.q as Quality, n: 1, hot: t.hot, ...(t.key.endsWith('f') && { seen: true, fake: true }) }, -1))]),
        ]),
        when(() => { life(); return tabLimit(life(), g) > 0 && (o.value.give.length > 0 || o.value.tab > 0) }, () => row({ width: 'grow', gap: 6, align: 'center', justify: 'between' }, [
          text(() => (o.value.tab ? `${o.value.tab} on the tab, in four days` : `They could pay up to ${tabLimit(life(), g)} later`), [small, { width: 'grow' }]),
          button([choice, tight, { padding: [6, 10] }], () => { const n = o.peek().tab + 5; o.value = { ...o.peek(), tab: n > tabLimit(s, g) ? 0 : n } }, () => (o.value.tab + 5 > tabLimit(life(), g) ? 'No tab' : '+5 later')),
        ])),
      ]),
    ]
  }
  /** Stays in view while the goods scroll. */
  private scales(g: Guest): Child {
    const s = life(), { offer: o } = this
    const state = () => { life(); const v = sides(life(), g, o.value); return { ...v, part: v.theirs || v.yours ? v.ratio / asks(life(), g) : 0 } }
    return column({ width: 'grow', gap: 8, fill: DARK, radius: 8, padding: this.tall ? [10, 12] : [12, 18] }, [
        row({ width: 'grow', gap: 6, align: 'center', justify: 'between' }, [
          row({ gap: 5 }, [-5, -1].map((n) => button([choice, tight, { padding: [8, 10] }], () => this.chits(n), `${n}`).label(`${-n} chits for them`))),
          text(() => { const n = o.value.chitsGot - o.value.chitsGiven; return n > 0 ? `They pay ${n}` : n < 0 ? `You pay ${-n}` : 'No chits' }, { size: 15, weight: 700, textAlign: 'center' }),
          row({ gap: 5 }, [1, 5].map((n) => button([choice, tight, { padding: [8, 10] }], () => this.chits(n), `+${n}`).label(`${n} chits for you`))),
        ]),
        bar(() => state().part / 1.25, () => (state().part >= 1 ? GREEN : state().part > 0.7 ? AMBER : RED), 'grow', 10),
        text(() => { const { part, theirs, yours } = state(); return !theirs && !yours ? 'Tap what you want, and what you give for it.' : !theirs ? 'You ask for nothing.' : part >= 1.3 ? 'They would be glad. Very glad.' : part >= 1 ? 'They would agree.' : part > 0.8 ? 'Almost.' : 'Not enough.' }, [small, { color: PAPER }]),
        button([choice, strong], () => this.propose(), 'Offer it').disabled(() => { const { theirs } = state(); return !theirs }),
        row({ width: 'grow', gap: 6 }, [
          button([choice, tight, { width: 'grow' }], () => { const c = counter(s, g, o.peek()); if (!c) return this.tell(sides(s, g, o.peek()).theirs ? agrees(s, g, o.peek()) ? 'This is enough already.' : 'Nothing small would be enough.' : 'First say what you want.'); if ('add' in c) this.give(c.add, 1); else this.chits(-c.chits) }, 'Make it fair'),
          button([choice, tight, { width: 'grow' }], () => { this.said.value = chat(s, g); sound(this.audio, 'tap'); changed() }, 'Talk'),
          button([choice, tight, { width: 'grow' }], () => this.next(), 'Goodbye'),
        ]),
    ])
  }
  private examining(look: Look & { done: (real: boolean) => void }) { this.glass = { x: 60, y: 40 }; sound(this.audio, 'take'); this.look.value = look }
  private examine(look: Look & { done: (real: boolean) => void }): Child {
    const say = (real: boolean) => { this.look.value = null; look.done(real); if (this.inShift.peek()) changed(); else keep() }
    return [
      this.top('Through the monocle', `${ITEMS[look.id].name}. Drag the glass over it, and find its three marks.`),
      column({ width: 'grow', gap: 6 }, [
        text('On a real piece:', { weight: 800, size: 15 }),
        ...['The star has five points.', 'The label says GENUINE, with every letter in its place.', 'The seven lines are all the same, at the same distance.'].map((t) => text(t, small)),
        text('One wrong mark is enough.', small),
      ]),
      column({ width: 'grow', gap: 7 }, [button([choice, strong], () => say(true), 'It is real').autoFocus(), button([choice, strong], () => say(false), 'It is an imitation'), button(choice, () => { this.look.value = null }, 'Not now')]),
    ]
  }

  // ------------------------------------------------------------- workbench

  private craft(): Child {
    return this.live((s) => {
      const junk = s.stock.filter((k) => ITEMS[k.id].parts && !k.seen)
      return [
        this.top('Workbench', `${hoursLeft(s)} hours left today. Whatever you do here, you do with your own hands.`),
        junk.length > 0 && [section('TAKE APART'), ...[...new Set(junk.map((k) => k.id))].map((id) => entry(nameOf(id), `Holds ${[...new Set(ITEMS[id].parts!)].map((p) => nameOf(p).toLowerCase()).join(', ')}`, text(`${has(s, id)}`, { color: AMBER }), () => this.toBench({ scrap: id }), null, picture(id, 42)).disabled(!canScrap(s, id)))],
        section('MAKE'),
        ...ALL_GUILDS.flatMap((g) => recipesOf(g).filter((r) => s.recipes.includes(r))).map((r) => this.recipe(s, r, canMake(s, r), () => this.toBench({ recipe: r }))),
        s.recipes.length < 6 ? text('You learn more recipes from the guilds.', small) : null,
        this.toPage(),
      ]
    })
  }
  private toBench(job: { recipe: RecipeId } | { scrap: ItemId }) { const { game } = this; sound(this.audio, 'tap'); void game?.go(new Bench(job, () => { void game.go(new Station([], 'craft')) })) }
  private recipe(s: State, r: RecipeId, can: boolean, press: () => void, end: Child = null): Child {
    const x = recipeOf(r), why = !enough(s, r) ? null : x.on && !ready(s, r) ? (s.built.includes(x.on) ? `The ${WORKS[x.on].name.toLowerCase()} is in use` : `Needs a ${WORKS[x.on].name.toLowerCase()}`) : !canSpend(s, x.hours) ? 'Too late for today' : null
    const hard = hardness(s, r)
    return button([choice, { gap: 11, align: 'center' }], press, [
      picture(x.makes, 46),
      column({ width: 'grow', gap: 3 }, [
        text(`${nameOf(x.makes, x.n)}${x.n > 1 ? `, ${x.n}` : ''}`),
        row({ gap: 8 }, needsOf(r).map(([id, n]) => row({ gap: 1, align: 'center' }, [picture(id, 23), text(`${has(s, id)}/${n}`, { size: 13, color: has(s, id) >= n ? '#b5d690' : '#ff8a70' })]))),
        text(why ?? `${WORK_NAMES[workOf(r)]}, ${x.hours} ${x.hours > 1 ? 'hours' : 'hour'}${x.on ? ', ready tomorrow' : ''}. ${hard < 0.3 ? 'Easy' : hard < 0.55 ? 'Not easy' : hard < 0.8 ? 'Hard' : 'Very hard'}.`, { size: 13.5, weight: 400, color: why ? '#ffb090' : '#d6c6a4', lineHeight: 1.3 }),
      ]), end,
    ]).disabled(!can)
  }

  // ---------------------------------------------------------------- guilds

  private guilds(): Child {
    return this.live((s) => [
      this.top('Guilds', 'Each has a trade. Pay to join, then learn. Whoever does jobs for them pays less for everything.'),
      column({ width: 'grow', gap: 7 }, ALL_GUILDS.map((g, i) => {
        const l = levelOf(s, g), m = s.member.includes(g)
        const b = entry(GUILDS[g].name, `${GUILDS[g].trade}. ${m ? TITLES[l] : `${feeOf(s, g)} chits to join`}`, m ? row({ gap: 3 }, [0, 1, 2, 3, 4].map((k) => column({ width: 8, height: 16, radius: 2, fill: k < l ? GUILDS[g].color : INK }, []))) : null, () => { this.guildId = g; this.open('guild') }, null, column({ width: 9, height: 34, radius: 3, fill: GUILDS[g].color }, []))
        return i ? b : b.autoFocus()
      })).arrows(), this.toPage(),
    ])
  }
  private guild(): Child {
    return this.live((s) => {
      const g = this.guildId, { name, about, brings, keeper, trade } = GUILDS[g], l = levelOf(s, g), member = s.member.includes(g), late = !canSpend(s, LESSON_HOURS)
      return [
        this.top(name, `${keeper}. ${about}`),
        column({ width: 'grow', gap: 5 }, [
          row({ width: 'grow', justify: 'between' }, [text(`${trade}: ${TITLES[l]}`, { weight: 700 }), text(l < 5 ? `Level ${l}` : 'Level 5, the last', { color: DIM, size: 15 })]),
          bar(() => (l < 5 ? (s.practice[g] - LEVELS[l]) / (LEVELS[l + 1] - LEVELS[l]) : 1), () => GUILDS[g].color, 'grow', 9),
          text(`Each level: ${brings}`, small),
          s.standing[g] > 0 ? text(`They trust you: ${Math.round(s.standing[g] * 5)} percent off.`, small) : null,
        ]),
        !member ? button([choice, strong], () => this.act(() => joinGuild(s, g), 'good'), `Join for ${feeOf(s, g)} chits`).disabled(s.chits < feeOf(s, g)).autoFocus()
          : l < 5 && entry('Take a lesson', late ? 'Too late for today' : `${LESSON_HOURS} hours, ${lessonPrice(s, g)} chits`, null, () => this.act(() => { const before = levelOf(s, g), ok = takeLesson(s, g); if (levelOf(s, g) > before) this.tell(`${trade}: level ${levelOf(s, g)}!`); return ok }, 'good'), strong).disabled(late || s.chits < lessonPrice(s, g)).autoFocus(),
        recipesOf(g).length > 0 && section('RECIPES'),
        ...recipesOf(g).map((r) => {
          const x = recipeOf(r), known = s.recipes.includes(r), can = member && !known && l >= x.level && s.chits >= recipePrice(s, r)
          return column({ width: 'grow', gap: 4 }, [
            entry(nameOf(x.makes, x.n), known ? 'You know how to make it' : `${needsOf(r).map(([id, n]) => count(id, n)).join(', ')}. ${l < x.level ? `Takes level ${x.level}.` : ''}`, text(known ? '✓' : `${recipePrice(s, r)}`, { color: known ? GREEN : AMBER }), () => this.act(() => learnRecipe(s, r), 'good'), null, picture(x.makes, 42)).disabled(!can && !known),
            orderable(s, r) && enough(s, r) ? button([choice, tight, { width: 'grow' }], () => this.act(() => { const ok = orderIt(s, r); if (ok) this.tell(`${keeper} takes your things. It will be brought to you.`); return ok }), `Let them make it for ${orderPrice(s, r)} chits`).disabled(s.chits < orderPrice(s, r)) : null,
          ])
        }),
        member && recipesOf(g).some((r) => PUMP.includes(recipeOf(r).makes) && !orderable(s, r)) ? text('Their greatest work they only make for friends: do two jobs for them.', small) : null,
        this.toPage('guilds'),
      ]
    })
  }

  // --------------------------------------------------------------- surface

  private up(): Child {
    return this.live((s) => [
      this.top('The surface', stormy(s) ? 'A radiation storm. The gate stays shut today.' : 'Go yourself, or pay someone who does.'),
      column({ width: 'grow', gap: 7 }, knownSites(s).map((p, i) => {
        const t = SITES[p], b = entry(t.name, `${t.hours} hours. Danger: ${t.danger < 0.2 ? 'low' : t.danger < 0.38 ? 'some' : t.danger < 0.5 ? 'high' : 'very high'}. Radiation: ${t.rads < 0.2 ? 'low' : t.rads < 0.45 ? 'some' : 'high'}.`, null, () => { this.place = p; this.lent.value = []; this.open('site') })
        return i ? b : b.autoFocus()
      })).arrows(),
      knownSites(s).length < 8 ? text('The Surface Watch knows more places. They open with your skill as a scout.', small) : null,
      s.trips.length ? [section('UP THERE'), ...s.trips.map((t) => text(`${t.hand.name}, at ${SITES[t.to].name}. Back on day ${t.back}.`, plain))] : null,
      this.toPage(),
    ])
  }
  private site(): Child {
    return this.live((s) => {
      const p = this.place, t = SITES[p], late = !canSpend(s, t.hours)
      return [
        this.top(t.name, t.about),
        row({ gap: 4 }, [...new Set(t.loot)].slice(0, 7).map((id) => picture(id, 36))),
        entry('Go yourself', stormy(s) ? 'Not in this storm' : late ? 'Too late for today' : s.health <= 15 ? 'You are too weak' : `${t.hours} hours`, null, () => { sound(this.audio, 'bell'); this.toUp(p) }, strong).disabled(!canGo(s, p)).autoFocus(),
        section('SEND SOMEONE'),
        swap(() => this.lent.value, (lent) => {
          const gear = lent.map((id): Stack => ({ id, q: 1, n: 1 }))
          return column({ width: 'grow', gap: 7 }, [
            ...s.hands.map((h: Hand) => { const c = chances(h, p, gear); return entry(`${h.name}, ${TRAITS[h.trait].name}`, `${TRAITS[h.trait].about.replace(/^./, (x) => x.toUpperCase())}. Comes back: ${c.back} of 100. Carries about ${Math.round(c.load)}.`, text(`${wageOf(s, h, p)}`, { color: AMBER }), () => this.act(() => { const ok = send(s, h, p, lent); if (ok) { this.lent.value = []; this.tell(`${h.name} nods, and goes.`) } return ok }, 'deal')).disabled(!canSend(s, h, p)) }),
            GEAR.some((id) => has(s, id)) && text('What you lend them:', small),
            tiles(() => GEAR.filter((id) => has(s, id) > 0).map((id) => ({ key: id, id, n: has(s, id), lit: lent.includes(id) })), (x) => { this.lent.value = lent.includes(x.id) ? lent.filter((y) => y !== x.id) : [...lent, x.id] }, () => this.across()),
          ])
        }),
        this.toPage('up'),
      ]
    })
  }
  private toUp(p: PlaceId) { const { game } = this, dark = () => fade({ color: INK, seconds: 0.6 }); void game?.go(new Up(p, (words) => { void game.go(new Station(words), dark()) }), dark()) }

  // ---------------------------------------------------------------- others

  private board(): Child {
    return this.live((s) => [
      this.top('Notice board'),
      section('THEY ARE LOOKING FOR'),
      ...s.jobs.map((j) => entry(count(j.id, j.n).replace(/^./, (c) => c.toUpperCase()), `${GUILDS[j.guild].name}, until day ${j.until}. You have ${has(s, j.id)}.`, text(`${j.pay}`, { color: AMBER }), () => this.act(() => deliver(s, j), 'deal'), has(s, j.id) >= j.n ? strong : null, picture(j.id, 42)).disabled(has(s, j.id) < j.n)),
      section('WHAT PEOPLE WANT'),
      ...TRENDS.map((t) => { const now = (s.trend[t] ?? 1) * (newsOf(s.news).prices?.[t] ?? 1) * (t === 'medicine' ? 1 + s.sick / 220 : 1); return { t, now } }).sort((a, b) => b.now - a.now).map(({ t, now }) => row({ width: 'grow', gap: 10, align: 'center' }, [text(TAGS[t]!, { size: 15, width: 110 }), bar(() => now / 2.2, () => (now > 1.15 ? GREEN : now < 0.92 ? RED : AMBER)), text(`${Math.round(now * 100)}`, { size: 14, color: DIM, width: 32, textAlign: 'right' })])),
      section('THE WHITE DOOR'),
      text(s.sick < 15 ? 'A few coughs. Nothing more.' : s.sick < 45 ? `About ${Math.round(s.sick)} are ill. Medicine is worth more.` : s.sick < 90 ? `${Math.round(s.sick)} are ill. The beds are full.` : `${Math.round(s.sick)} are ill. People stay at home, and some die.`, plain),
      s.stock.some((k) => donatable(k.id) && !k.seen) && [text('Give them something, for nothing:', small), tiles(() => shown(s.stock).filter((k) => donatable(k.id) && !k.seen).map((k) => ({ ...k, key: keyOf(k) })), (t) => this.act(() => { const w = donate(s, t.id); if (w) this.tell(w); return w !== null }, 'good'), () => this.across())],
      s.friends.some((f) => f.owes) && [section('ON THE TAB'), ...s.friends.filter((f) => f.owes).map((f) => text(`${f.name}, ${kindOf(f.kind).name.toLowerCase()}: ${f.owes} chits, on day ${f.due}.`, plain))],
      s.log.length > 0 && [section('LATELY'), ...s.log.slice(0, 8).map((l) => text(`Day ${l.day}: ${l.text}`, small))],
      this.toPage(),
    ])
  }
  private stock(): Child {
    return [
      this.top('Your things', 'Tap one to see what it is for.'),
      ...illnesses(),
      tiles(() => shown(life().stock).map((k) => ({ ...k, key: keyOf(k), lit: this.chosenItem.value === keyOf(k) })), (t) => { sound(this.audio, 'move'); this.chosenItem.value = this.chosenItem.peek() === t.key ? null : t.key }, () => this.across(), 'Nothing at all.'),
      swap(() => { const k = shown(life().stock).find((k) => keyOf(k) === this.chosenItem.value); return k ? { k } : null }, (at) => {
        if (!at) return null
        const { k } = at, s = life(), it = ITEMS[k.id]
        return column({ width: 'grow', gap: 8, fill: DARK, radius: 8, padding: 12 }, [
          text(`${nameOf(k.id)}${k.q === 1 ? '' : `, ${QUALITY[k.q]}`}`, { weight: 800, size: 18 }), text(it.about, plain),
          text(`Worth about ${Math.round(worth(k.id, k.q) * mood(s, k.id) * (chilled(s, k.id) ? 1.33 : 1) * (k.seen ? 0.15 : 1))} chits. Weighs ${it.weight}.${chilled(s, k.id) ? ' Cold, so worth a third more.' : ''}${(s.glut[k.id] ?? 0) > 1 ? ' You sold many of these lately, so it is worth less.' : ''}${k.hot ? ' Stolen: honest people may know its owner.' : ''}${illegal(k.id) ? ' Forbidden in the station.' : ''}${k.seen ? ' An imitation.' : ''}`, small),
          !k.seen && usable(s, k.id) && button([choice, strong], () => this.act(() => { const w = use(s, k.id); if (w) this.tell(w); return w !== null }, 'good'), 'Use it on yourself'),
          s.member.includes('appraisers') && !k.seen && button(choice, () => { const [one] = takeOut(s, k.id, 1, k.q, !!k.hot)!; s.stock.push(one); this.examining({ id: k.id, fake: !!one.fake, seed: s.seed % 1000, skill: levelOf(s, 'appraisers'), done: (real) => { const at = s.stock.indexOf(one); if (at >= 0) s.stock.splice(at, 1); s.stock.unshift(one); judgeOne(s, one, real) } }) }, 'Look through the monocle'),
          roomLeft(s) > 0 && button(choice, () => this.act(() => hide(s, k)), `Hide one under the floor, room for ${roomLeft(s)}`),
          button(choice, () => this.act(() => takeOut(s, k.id, 1, k.q, !!k.hot, !!k.seen)), 'Throw one away'),
        ])
      }),
      this.live((s) => s.hidden.length ? [section('UNDER THE FLOOR'), tiles(() => s.hidden.map((k) => ({ ...k, fake: k.seen, key: keyOf(k) })), (t) => this.act(() => { const k = s.hidden.find((k) => keyOf(k) === t.key); if (k) unhide(s, k) }), () => this.across())] : null),
      this.toPage(),
    ]
  }
  private booth(s: State): Child {
    const risk = burglary(s)
    return [
      this.top('The booth', `${roomOf(s) - roomLeft(s)} of ${roomOf(s)} places under the floor are taken. A break-in tonight: ${risk < 6 ? 'not likely' : risk < 16 ? 'possible' : 'likely'}. The Wardens ${s.heat < 15 ? 'do not think of you' : s.heat < 45 ? 'know your name' : 'watch you'}.`),
      s.cooking.length || s.orders.length ? [section('READY TOMORROW'), ...s.cooking.map((c) => row({ gap: 9, align: 'center' }, [picture(c.out.id, 34), text(`${count(c.out.id, c.out.n).replace(/^./, (x) => x.toUpperCase())}, in the ${WORKS[c.on].name.toLowerCase()}`, plain)])), ...s.orders.map((o) => text(`${GUILDS[recipeOf(o.recipe).guild].name} makes: ${nameOf(recipeOf(o.recipe).makes).toLowerCase()}, day ${o.ready}.`, plain))] : null,
      ...(['fried', 'dried'] as const).map((way) => s.built.includes(way === 'fried' ? 'fryer' : 'dryer') && [
        section(way === 'fried' ? 'FRY' : 'FREEZE-DRY'),
        text(way === 'fried' ? `Any food, at once. An hour, and cooking fat: you have ${has(s, 'fat')}.` : 'Any food, until tomorrow.', small),
        tiles(() => FOODS.filter((f) => has(s, f)).map((f) => ({ key: f, id: processed(f, way), n: batch(s, f), lit: canPreserve(s, f, way) })), (t) => this.act(() => { const n = preserve(s, t.key as (typeof FOODS)[number], way); if (n && way === 'fried') this.tell(`${count(t.id, n).replace(/^./, (x) => x.toUpperCase())}.`); return n > 0 }, way === 'fried' ? 'sizzle' : 'hiss'), () => this.across(), 'You have no food for it.'),
      ]),
      section('BUILD'),
      ...ALL_WORKS.filter((w) => timesBuilt(s, w) < WORKS[w].times).map((w) => button([choice, { gap: 11, align: 'center' }], () => this.act(() => build(s, w), 'hammer'), [
        column({ width: 'grow', gap: 3 }, [text(WORKS[w].name), text(WORKS[w].about, { size: 14, weight: 400, color: '#d6c6a4', lineHeight: 1.3 }), row({ gap: 8 }, worksNeeds(w).map(([id, n]) => row({ gap: 1, align: 'center' }, [picture(id, 23), text(`${has(s, id)}/${n}`, { size: 13, color: has(s, id) >= n ? '#b5d690' : '#ff8a70' })])))]),
        text(`${WORKS[w].chits}`, { color: s.chits >= WORKS[w].chits ? AMBER : '#ff8a70' }),
      ]).disabled(!canBuild(s, w))),
      section('AT THE DOOR'),
      entry('Hire a guard', guarded(s) ? `There is one until day ${s.guarded}` : `For ${GUARD_DAYS} days. Keeps thieves out, and helps with robbers.`, text(`${GUARD_WAGE}`, { color: AMBER }), () => this.act(() => hireGuard(s), 'deal')).disabled(s.chits < GUARD_WAGE),
      this.toPage(),
    ]
  }
  private dark(): Child {
    return this.live((s) => [
      this.top('The Nightline', 'Behind the third ventilation shaft. Silk nods. "Buy, sell, or lose a mark. No names."'),
      section('FOR SALE'),
      s.market.length ? s.market.map((k) => entry(nameOf(k.id), `${k.hot ? 'Stolen. ' : ''}${ITEMS[k.id].about}`, text(`${askPrice(s, k)}`, { color: AMBER }), () => this.act(() => buyDark(s, k), 'deal'), null, picture(k.id, 42)).disabled(s.chits < askPrice(s, k))) : text('Nothing tonight.', small),
      section('THEY BUY ANYTHING'),
      tiles(() => shown(s.stock).filter((k) => !PUMP.includes(k.id)).sort((a, b) => +dirty(b) - +dirty(a)).map((k) => ({ ...k, key: keyOf(k), note: `${bidPrice(s, k)}` })), (t) => this.act(() => { const k = shown(s.stock).find((k) => keyOf(k) === t.key); return k ? sellDark(s, k) : false }, 'deal'), () => this.across()),
      s.stock.some((k) => k.hot) && [section('TAKE THE MARK OFF'), ...shown(s.stock).filter((k) => k.hot).map((k) => entry(nameOf(k.id), 'Then nobody can say whose it was', text(`${cleanPrice(k)}`, { color: AMBER }), () => this.act(() => clean(s, k), 'spark'), null, picture(k.id, 42)).disabled(s.chits < cleanPrice(k)))],
      this.toPage(),
    ])
  }
}
const illnesses = (): Child[] => life().ills.map((i) => text(`${ILLS[i.id].name}: ${ILLS[i.id].about}`, { color: '#ffb090', size: 15, lineHeight: 1.4 }))
/** This very piece, and not one that looks like it. */
function judgeOne(s: State, one: Stack, real: boolean): void { s.stock = s.stock.filter((k) => k !== one); const rest = s.stock; s.stock = [one]; judgeOwn(s, one, real); const done = s.stock; s.stock = rest; for (const k of done) { const known = s.stock.find((x) => keyOf(x) === keyOf(k) && !x.fake === !k.fake); if (known) known.n += k.n; else s.stock.push(k) } }
