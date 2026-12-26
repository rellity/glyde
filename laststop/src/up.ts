import { alpha, button, column, lerp, row, Scene, signal, stack, swap, text, when, type Child, type Pen, type Pointer } from 'glyde'
import { menace, type Encounter } from './crime'
import { icon } from './icons'
import { ITEMS, nameOf, type ItemId } from './items'
import { form, rope, stranger, stroke } from './folk'
import { AMBER, dust, INK, PAPER, pool, RED } from './look'
import { SITES, type PlaceId } from './places'
import { airOf, comeHome, has, loadOf, lootFor, roll, shield, type Stack, type State } from './rules'
import { allSounds, playMusic, sound } from './sounds'
import { changed, keep, life } from './store'
import { bar, choice, colorOf, panel, strong, talk, tiles, tight, title } from './ui'

const W = 230, H = 150
interface Chest { x: number; kind: number; items: Stack[]; done: number; locked: boolean }
interface Room { col: number; floor: number; seen: boolean; hot: number; chests: Chest[]; danger: (typeof SITES)[PlaceId]['menaces'][number] | null; stairs: 'up' | null; color: number }

/** A house on the surface, cut open. You look for things as long as there is air. */
export class Up extends Scene {
  background = '#0f1311' as const
  assets = allSounds
  readonly rooms: Room[] = []
  readonly s: State
  readonly site
  private cols: number; private floors: number
  hero = { x: -150, floor: 0, face: 1, walk: 0, climbing: null as null | { from: number; to: number; at: number } }
  /** Where the feet are asked to go. */
  goal: { x: number; floor: number; chest: Chest | null; leave?: boolean } | null = null
  air = signal(1); private seconds: number; readonly lungs: number
  bag = signal<Stack[]>([])
  wounds = signal(0); rads = 0
  private searching: Chest | null = null
  encounter = signal<Encounter | null>(null)
  private said = signal('')
  private note = signal(''); private noted = 0
  private asking = signal(false)
  private click = 0
  private over = false
  private light = 0
  private inBag = signal(false)
  constructor(readonly to: PlaceId, private home: (report: string[]) => void) {
    super()
    const s = this.s = life(), site = this.site = SITES[to]
    ;[this.cols, this.floors] = site.rooms
    this.lungs = this.seconds = airOf(s)
    const stairs = Array.from({ length: this.floors - 1 }, () => Math.floor(roll(s) * this.cols))
    for (let floor = 0; floor < this.floors; floor++) for (let col = 0; col < this.cols; col++) {
      const chests: Chest[] = Array.from({ length: roll(s) < 0.3 ? 1 : roll(s) < 0.75 ? 2 : 3 }, (_, i, ) => ({ x: 0, kind: Math.floor(roll(s) * 5), locked: false, done: 0, items: Array.from({ length: roll(s) < 0.14 ? 0 : roll(s) < 0.7 ? 1 : 2 }, () => lootFor(s, to, i)) }))
      chests.forEach((c, i) => { c.x = (i + 0.5) / chests.length * (W - 76) - (W - 76) / 2 + (stairs[floor] === col ? 26 : 0) })
      this.rooms.push({ col, floor, seen: false, hot: roll(s) < site.rads * 0.6 ? 0.4 + roll(s) * 0.6 : 0, chests, danger: null, stairs: stairs[floor] === col ? 'up' : null, color: Math.floor(roll(s) * 3) })
    }
    // What stands in the way, never right behind the door.
    const free = this.rooms.filter((r) => r.floor || r.col)
    for (let n = Math.round(1 + site.danger * 3.4); n > 0 && free.length; n--) free.splice(Math.floor(roll(s) * free.length), 1)[0].danger = site.menaces[Math.floor(roll(s) * site.menaces.length)]
    // The best is behind a lock, as far away as it gets.
    const last = this.rooms.filter((r) => r.floor === this.floors - 1), far = last[roll(s) < 0.5 ? 0 : last.length - 1]
    const prize = site.prize.filter((id) => !s.given.includes(id as never))
    far.chests = [{ x: far.stairs ? 40 : 0, kind: 5, locked: true, done: 0, items: [{ id: prize[Math.floor(roll(s) * prize.length)] ?? 'antibiotic', n: 1, q: 1 }, lootFor(s, to, 3)] }]
  }
  enter() { playMusic(this.audio, 'above'); this.look(1); this.say(this.camera.width < 600 ? 'Tap a room to go there, and furniture to search it.' : 'Click a room or furniture, or walk with the arrow keys and search with Space.'); this.noted = 7 }
  room(x = this.hero.x, floor = this.hero.floor): Room | null { return this.rooms.find((r) => r.floor === floor && Math.abs(x - this.mid(r)) <= W / 2) ?? null }
  mid(r: Room) { return r.col * W + W / 2 }
  private y(floor: number) { return -floor * H }
  get load() { return this.bag.peek().reduce((n, k) => n + ITEMS[k.id].weight * k.n, 0) }
  get busy() { return this.over || this.encounter.peek() !== null || this.asking.peek() }
  actions = { left: ['ArrowLeft', 'KeyA', 'StickLeft', 'PadLeft'], right: ['ArrowRight', 'KeyD', 'StickRight', 'PadRight'] }

  private say(t: string) { this.note.value = t; this.noted = 3 }
  private wound = (by: number) => { this.wounds.value += by; sound(this.audio, 'hurt'); this.camera.shake(9, 0.3) }
  /** Something from up here goes into the bag. */
  private find = (n: number): string => {
    const got = Array.from({ length: n }, () => lootFor(this.s, this.to, 1)).filter((k) => this.pack(k))
    return got.length ? `You find ${got.map((k) => nameOf(k.id).toLowerCase()).join(', ')}.` : 'There is no room left in your bag for what you find.'
  }
  pack(k: Stack): boolean {
    if (this.load + ITEMS[k.id].weight > loadOf(this.s) + 0.001) return false
    const bag = this.bag.peek().map((x) => ({ ...x })), known = bag.find((x) => x.id === k.id && x.q === k.q)
    if (known) known.n++; else bag.push({ ...k, n: 1 })
    this.bag.value = bag
    return true
  }
  step(dt: number) {
    const { hero, input, s } = this
    if ((this.noted -= dt) < 0 && this.note.peek()) this.note.value = ''
    if (this.busy) return
    this.seconds -= dt
    if (this.seconds < 0) { this.seconds = 0; this.wounds.value += dt * 6; if (s.health - this.wounds.peek() <= 6) return this.collapse() }
    this.air.value = Math.round(this.seconds / this.lungs * 200) / 200
    if (this.wounds.peek() >= s.health) return this.collapse()

    const here = this.room(), hot = (here ? this.site.rads * 0.1 + here.hot * (0.5 + this.site.rads) : this.site.rads * 0.12) * shield(s)
    this.rads += hot * dt
    if ((this.click -= dt * (0.6 + hot * 22)) < 0) { this.click = 0.4 + Math.random(); if (has(s, 'geiger') || hot > 0.3) sound(this.audio, 'click', { volume: 0.5 }) }

    if (hero.climbing) {
      hero.climbing.at += dt * 1.15; hero.walk += dt * 9
      if (hero.climbing.at >= 1) { hero.floor = hero.climbing.to; hero.climbing = null; this.arrive() }
      return
    }
    const way = input.axis('left', 'right')
    if (way) { this.goal = null; this.searching = null; this.walk(way * dt * 118) } else if (this.goal) this.follow(dt)
    if (this.searching) this.search(this.searching, dt)
  }
  private walk(by: number) {
    const { hero } = this, before = Math.floor(hero.walk / Math.PI), from = this.room()
    hero.face = by < 0 ? -1 : 1
    hero.x = Math.max(hero.floor ? 24 : -190, Math.min(this.cols * W - 24, hero.x + by))
    hero.walk += Math.abs(by) * 0.085
    if (Math.floor(hero.walk / Math.PI) !== before) sound(this.audio, 'step', { volume: 0.5, rate: 0.9 + Math.random() * 0.2 })
    if (this.room() !== from) this.arrive()
  }
  private follow(dt: number) {
    const { hero, goal } = this
    if (!goal) return
    let to = goal.x
    if (goal.floor !== hero.floor) {
      const up = goal.floor > hero.floor, r = this.rooms.find((r) => r.floor === (up ? hero.floor : hero.floor - 1) && r.stairs)!
      to = this.stairsAt(r)
      if (Math.abs(hero.x - to) < 3) { hero.climbing = { from: hero.floor, to: hero.floor + (up ? 1 : -1), at: 0 }; return }
    }
    const d = to - hero.x
    if (Math.abs(d) > 2) return this.walk(Math.sign(d) * Math.min(Math.abs(d), dt * 118))
    if (goal.leave) { this.goal = null; this.asking.value = true } else { this.searching = goal.chest; this.goal = null; if (this.searching) this.open(this.searching) }
  }
  private stairsAt(r: Room) { return this.mid(r) - W / 2 + 34 }
  private arrive() {
    const r = this.room()
    if (!r || r.seen) return
    r.seen = true
    if (r.hot > 0.4) this.say('The air tastes of metal here. Do not stay.')
    if (r.danger) {
      const { danger } = r
      r.danger = null; this.goal = null; this.searching = null
      sound(this.audio, danger === 'dogs' ? 'growl' : 'no')
      this.said.value = ''
      this.encounter.value = menace(this.s, danger, (sec) => { this.seconds = Math.max(0, this.seconds - sec) }, this.find, this.wound)
    }
  }
  private open(c: Chest) {
    if (!c.locked || c.done >= 1) return
    this.searching = null
    const { s } = this, open = (sec: number, words: string) => ({ do: () => { this.seconds = Math.max(0, this.seconds - sec); c.locked = false; this.searching = c; return words } })
    this.said.value = ''
    this.encounter.value = {
      who: 'A safe', face: 'none', text: 'Behind this door is the reason why people come here. It is locked.',
      choices: [
        { label: 'Use a crowbar', note: 'Loud, but quick', can: has(s, 'crowbar') > 0, ...open(6, 'It gives way with a scream.') },
        { label: 'Pick the lock', note: 'Quiet', can: has(s, 'picks') > 0, ...open(12, 'The last pin falls. It opens as if it was new.') },
        { label: 'Hit it until it opens', note: 'Takes a lot of breath, and hurts', do: () => { this.seconds = Math.max(0, this.seconds - 24); this.wound(6); c.locked = false; this.searching = c; return 'Your hand is bleeding. The door is open.' } },
        { label: 'Leave it', do: () => 'Another day, with the right tool.' },
      ],
    }
  }
  private search(c: Chest, dt: number) {
    if (c.done >= 1 && !c.items.length) { this.searching = null; return }
    const before = Math.floor(c.done * 3)
    c.done += dt / (has(this.s, 'torch') ? 1.3 : 2.1)
    if (Math.floor(c.done * 3) !== before && c.done < 1) sound(this.audio, 'rummage', { volume: 0.5 })
    if (c.done < 1) return
    c.done = 1
    this.searching = null
    this.takeFrom(c)
  }
  private takeFrom(c: Chest) {
    if (!c.items.length) return this.say('Empty. Somebody was faster.')
    const got = c.items.filter((k) => this.pack(k))
    c.items = c.items.filter((k) => !got.includes(k))
    if (got.length) sound(this.audio, 'take')
    this.say(c.items.length ? `Too heavy: ${c.items.map((k) => nameOf(k.id).toLowerCase()).join(', ')}. Drop something first.` : `Found: ${got.map((k) => nameOf(k.id).toLowerCase()).join(', ')}.`)
  }
  drop(id: ItemId, q: number) {
    this.bag.value = this.bag.peek().map((k) => (k.id === id && k.q === q ? { ...k, n: k.n - 1 } : k)).filter((k) => k.n > 0)
    const here = this.room()
    // It lies in whatever stands next to you, and can be taken again.
    here?.chests[0]?.items.push({ id, q: q as 0, n: 1 })
    sound(this.audio, 'step')
  }
  private collapse() {
    if (this.over) return
    // Somebody from the Watch finds you. They do not carry your bag as well.
    const half = this.bag.peek().map((k) => ({ ...k, n: Math.floor(k.n / 2) })).filter((k) => k.n > 0)
    this.leave(half, Math.max(1, this.s.health - (roll(this.s) < 0.25 ? 0 : 5)), 'The next thing you see is the ceiling of the White Door. The Watch found you, and only half of what you had.')
  }
  leave(loot = this.bag.peek(), wounds = this.wounds.peek(), words = '') {
    if (this.over) return
    this.over = true
    const { s, site } = this
    comeHome(s, this.to, loot, Math.round(this.rads), Math.round(wounds))
    keep()
    const n = loot.reduce((n, k) => n + k.n, 0)
    this.home([words || `You are back from ${site.name}, with ${n ? `${n} ${n === 1 ? 'thing' : 'things'}` : 'empty hands'}.`, ...(this.rads >= 1 ? [`The dose: ${Math.round(this.rads)}.`] : []), ...(s.ills.some((i) => i.id === 'wound' && i.since === s.day) ? ['One of the wounds looks bad.'] : [])])
  }
  keyDown(code: string) {
    if (this.busy) return
    const r = this.room(), { hero } = this
    if (['Space', 'KeyE', 'Enter', 'PadA', 'ArrowUp', 'KeyW', 'PadUp', 'ArrowDown', 'KeyS', 'PadDown', 'StickUp', 'StickDown'].includes(code)) {
      const up = ['ArrowUp', 'KeyW', 'PadUp', 'StickUp'].includes(code), down = ['ArrowDown', 'KeyS', 'PadDown', 'StickDown'].includes(code)
      if (up || down) {
        const st = this.rooms.find((r) => r.stairs && r.floor === (up ? hero.floor : hero.floor - 1))
        if (st && Math.abs(hero.x - this.stairsAt(st)) < 60) this.goal = { x: hero.x, floor: hero.floor + (up ? 1 : -1), chest: null }
        return
      }
      if (hero.x < -110 && !hero.floor) { this.asking.value = true; return }
      const c = r && [...r.chests].filter((c) => c.done < 1 || c.items.length).sort((a, b) => Math.abs(this.mid(r) + a.x - hero.x) - Math.abs(this.mid(r) + b.x - hero.x))[0]
      if (r && c) this.goal = { x: this.mid(r) + c.x, floor: r.floor, chest: c }
    }
  }
  pointerDown(p: Pointer) {
    if (this.busy) return
    const floor = Math.max(0, Math.min(this.floors - 1, Math.floor(-p.y / H)))
    if (p.x < -60) { this.goal = { x: -150, floor: 0, chest: null, leave: p.x < -110 }; return }
    const r = this.rooms.find((r) => r.floor === floor && Math.abs(this.mid(r) - p.x) <= W / 2)
    if (!r) return
    const c = r.seen ? r.chests.find((c) => Math.abs(this.mid(r) + c.x - p.x) < 34 && p.y > this.y(floor) - 84) : undefined
    this.goal = { x: c ? this.mid(r) + c.x : Math.max(20, Math.min(this.cols * W - 20, p.x)), floor, chest: c ?? null }
    this.searching = null
  }
  private heroY() { const c = this.hero.climbing; return c ? lerp(this.y(c.from), this.y(c.to), c.at) : this.y(this.hero.floor) }
  private look(smooth: number) {
    const { camera } = this, tall = camera.height > camera.width
    camera.zoom = Math.max(0.55, Math.min(camera.width / (tall ? 330 : 760), camera.height / (tall ? 520 : 400)))
    camera.x += (this.hero.x + this.hero.face * 20 - camera.x) * smooth
    camera.y += (this.heroY() - (tall ? 130 : 78) - camera.y) * smooth
  }
  frame(dt: number) { this.look(1 - Math.exp(-dt * 5)); this.light += dt }

  draw(g: Pen) {
    const { site, cols, floors, hero } = this, time = this.steps / this.stepRate, b = this.camera.bounds, wide = cols * W, top = -floors * H
    g.rect((b.left + b.right) / 2, (b.top + b.bottom) / 2, b.right - b.left + 4, b.bottom - b.top + 4, '#4a4a35', { to: '#6b4a2a' })
    g.circle(wide * 0.75 + this.camera.x * 0.6, top - 40 + this.camera.y * 0.4, 46, '#d98a4a66')
    // Ruins far away
    for (let i = -8; i < 22; i++) { const x = i * 96 + this.camera.x * 0.55, h = 130 + ((i * 7919) % 13 + 13) % 13 * 17; g.polygon([x - 42, 40, x - 42, -h, x - 14, -h - 18, x + 4, -h + 24, x + 42, -h + 8, x + 42, 40], '#3a3428'); for (let k = 0; k < 6; k++) g.rect(x - 22 + (k % 3) * 20, -h + 50 + Math.floor(k / 3) * 34, 9, 15, '#2a251d') }
    g.rect((b.left + b.right) / 2, (b.top + b.bottom) / 2, b.right - b.left, b.bottom - b.top, '#c9b27a26', { shader: dust })
    g.rect(wide / 2, 150, 5000, 300, '#1c1815'); g.rect(wide / 2, 3, 5000, 8, '#3a332b')
    // The way down
    g.rect(-150, -2, 74, 12, '#120d0a', { radius: 4 }); g.rect(-150, -4, 62, 7, '#f2a93b33', { radius: 3 }); g.line([-168, 2, -168, -34], '#8e959a', { width: 5 }); g.line([-132, 2, -132, -34], '#8e959a', { width: 5 }); g.line([-168, -20, -132, -20], '#8e959a', { width: 4 })
    g.at({ x: -210 }, (g) => { g.rect(0, -50, 6, 100, '#2a251f'); g.rect(0, -108, 64, 30, '#1f3a3a', { radius: 4, border: '#c9b27a', borderWidth: 2 }); g.text('METRO', 0, -108, { size: 15, color: '#c9b27a', weight: 800 }) })
    g.blend('add', (g) => g.rect(-150, -12, 150, 110, '#ffb85a66', { shader: pool }))

    // The house
    g.rect(wide / 2, top / 2 - 4, wide + 26, -top + 20, INK)
    const now = this.room()
    for (const r of this.rooms) {
      const x = this.mid(r), y = this.y(r.floor), wall = [site.wall, `${site.wall}`, site.back][r.color] as '#fff'
      if (!r.seen) { g.rect(x, y - H / 2, W - 8, H - 10, '#0b0a09'); if (has(this.s, 'geiger') && r.hot) { g.circle(x, y - H / 2, 16, '#0b0a09'); g.text('☢', x, y - H / 2, { size: 26, color: r.hot > 0.7 ? RED : AMBER }) } continue }
      g.rect(x, y - H / 2, W - 8, H - 10, wall, { to: site.back })
      g.rect(x, y - H / 2 - 20, W - 8, H - 50, '#00000030', { shader: dust })
      g.rect(x, y - 26, W - 8, 4, '#00000055'); g.rect(x, y - 8, W - 8, 12, '#3a2a20'); g.rect(x, y - 13, W - 8, 3, '#5a4433')
      if (r.color === 0) { g.rect(x + 40, y - 96, 50, 44, INK); g.rect(x + 40, y - 96, 42, 36, '#8a7a4a', { to: '#6b4a2a' }); g.rect(x + 40, y - 96, 3, 36, INK); g.line([x + 22, y - 110, x + 40, y - 92, x + 34, y - 80], INK, { width: 2 }) }
      if (r.color === 1) { g.rect(x + 30, y - 98, 36, 28, '#2a1f18', { rotation: 0.12 }); g.rect(x + 30, y - 98, 28, 20, '#8a9a8a', { rotation: 0.12 }) }
      if (r.color === 2) { g.line([x - W / 2 + 8, y - 122, x + 20, y - 122, x + 20, y - 100], '#5a4a3a', { width: 6 }); g.circle(x + 20, y - 96 + (time * 40 % 80), 2, '#9fc0ae') }
      if (r.hot) g.blend('add', (g) => g.rect(x, y - 40, W * 0.9, 120, alpha('#a8e04a', 0.1 + r.hot * 0.16 + Math.sin(time * 2 + r.col) * 0.02), { shader: pool }))
      if (r.stairs) { const sx = this.stairsAt(r); for (const k of [-11, 11]) g.line([sx + k, y - 6, sx + k, y - H - 34], INK, { width: 7 }); for (const k of [-11, 11]) g.line([sx + k, y - 6, sx + k, y - H - 34], '#a8875a', { width: 3.6 }); for (let s = 0; s < 11; s++) g.line([sx - 11, y - 14 - s * 16, sx + 11, y - 14 - s * 16], '#a8875a', { width: 3.6 }) }
      for (const c of r.chests) this.chest(g, c, x + c.x, y - 12)
    }
    // Doors between them
    for (let f = 0; f < floors; f++) for (let c = 0; c <= cols; c++) { const y = this.y(f); g.rect(c * W, y - 104, 9, 82, INK); if (c > 0 || f > 0) { if ((c === 0 && f > 0) || c === cols) g.rect(c * W, y - 36, 9, 66, INK) } else g.rect(0, y - 40, 5, 52, '#5a4433') }

    const y = this.heroY()
    this.person(g, hero.x, y - 11, time)
    for (const c of this.rooms.flatMap((r) => r.chests.map((c) => ({ c, r })))) if (c.c === this.searching) { const x = this.mid(c.r) + c.c.x, cy = this.y(c.r.floor) - 92; g.rect(x, cy, 50, 9, INK, { radius: 4 }); g.rect(x - 23 + c.c.done * 23, cy, Math.max(1, c.c.done * 46), 5, AMBER, { radius: 2 }) }

    // Darkness, with a hole where the lamp is
    const lamp = has(this.s, 'torch') ? 300 : 205
    g.mask((g) => { g.rect(hero.x + hero.face * 34, y - 52, lamp * 1.7, lamp * 1.25, '#fff', { shader: pool }); if (now) g.rect(this.mid(now), this.y(now.floor) - H / 2, W - 8, H - 10, '#ffffff55'); g.rect(-190, -60, 320, 300, '#ffffffcc', { shader: pool }) }, (g) => g.rect(wide / 2, top / 2 - 3, wide + 22, -top + 14, '#050706c4'), { outside: true })
    g.blend('add', (g) => g.rect(hero.x + hero.face * 40, y - 50, lamp * 1.5, lamp, '#ffd27a30', { shader: pool }))
    // Who stands in the way
    const e = this.encounter.peek()
    if (e && e.face !== 'none') g.at({ x: hero.x + hero.face * 82, y: y - 10, scale: e.face === 'dogs' ? 0.42 : 0.4 }, (g) => { if (e.face !== 'dogs') for (const k of [-24, 24]) g.rect(k, 60, 30, 130, '#26201c', { radius: 8 }); g.at({ y: e.face === 'dogs' ? 0 : -60 }, (g) => stranger(g, e.face, time)) })
  }
  private chest(g: Pen, c: Chest, x: number, y: number) {
    const open = c.done >= 1
    if (c.kind === 5) { g.rect(x, y - 31, 60, 64, INK, { radius: 4 }); g.rect(x, y - 31, 53, 57, '#4a5a5a', { radius: 3, to: '#2c3838' }); if (open) g.rect(x, y - 31, 40, 44, '#0f0d0c'); else { g.circle(x, y - 31, 12, INK); g.circle(x, y - 31, 9, '#c9b27a'); g.rect(x, y - 31, 3, 15, INK, { rotation: 0.6 }) } }
    else if (c.kind === 0) { g.rect(x, y - 20, 58, 42, INK, { radius: 3 }); g.rect(x, y - 20, 52, 36, '#8a5a35', { radius: 2, to: '#5e3c24' }); if (open) { g.rect(x, y - 27, 42, 13, '#120d0a'); g.rect(x, y - 13, 50, 12, '#a8743a') } else for (const k of [-29, -12]) { g.rect(x, y + k, 46, 13, '#a8743a'); g.circle(x, y + k, 2.4, INK) } }
    else if (c.kind === 1) { g.rect(x, y - 40, 44, 82, INK, { radius: 3 }); g.rect(x, y - 40, 38, 76, '#7d8a8a', { radius: 2, to: '#525c5c' }); if (open) g.rect(x, y - 40, 30, 66, '#120f0d'); else { g.rect(x, y - 40, 2.5, 76, INK); g.circle(x - 5, y - 38, 2.4, INK); g.circle(x + 5, y - 38, 2.4, INK) } }
    else if (c.kind === 2) { g.polygon([x - 29, y, x - 26, y - 33, x + 26, y - 33, x + 29, y], INK); g.polygon([x - 25, y - 3, x - 22, y - 29, x + 22, y - 29, x + 25, y - 3], '#b08a55', { to: '#7a5c36' }); if (open) g.rect(x, y - 27, 40, 7, '#120d0a'); else g.rect(x, y - 17, 48, 5, '#d9c39a') }
    else if (c.kind === 3) { g.rect(x, y - 14, 62, 30, INK, { radius: 5 }); g.rect(x, y - 14, 56, 24, '#6b4a5a', { radius: 4 }); g.rect(x, y - 36, 62, 24, INK, { radius: 8 }); g.rect(x, y - 36, 55, 18, '#7d586a', { radius: 6 }); if (open) g.line([x - 14, y - 26, x + 4, y - 16, x + 14, y - 26], INK, { width: 3 }) }
    else { g.rect(x, y - 5, 66, 12, '#3a3028', { radius: 5 }); for (const [a, h, r] of [[-20, 14, 0.4], [2, 20, -0.2], [20, 13, 0.7]]) { g.rect(x + a, y - h, 24, 17, INK, { rotation: r }); g.rect(x + a, y - h, 19, 12, open ? '#4a4238' : '#8a7d6a', { rotation: r }) } }
    if (open && c.items.length) icon(g, c.items[0].id, x, y - 70 + Math.sin(this.light * 3) * 3, 30)
  }
  private person(g: Pen, x: number, y: number, time: number) {
    const { hero, s } = this, going = this.goal || hero.climbing || this.input.axis('left', 'right'), a = going ? Math.sin(hero.walk) : 0, f = hero.face, suit = has(s, 'suit') ? '#e0b83a' : has(s, 'coat') ? '#6d7f5a' : '#6a5a4a'
    const bob = going ? Math.abs(Math.cos(hero.walk)) * 2 : Math.sin(time * 2) * 0.7, mask = has(s, 'mask'), hood = suit === '#e0b83a' ? suit : '#5a4838', trail = -a * 2.5
    g.at({ x, y }, (g) => {
      // Drawn to the right, and turned over for the left.
      const X = (p: number[]) => p.map((v, i) => (i % 2 ? v : v * f)), at = (p: number[]) => X(p.map((v, i) => (i % 2 ? v + bob : v)))
      for (const k of [-1, 1]) {
        const step = k * a, lift = Math.max(0, k * Math.cos(hero.walk)) * (going ? 5 : 0), foot = step * 15, cloth = k < 0 ? '#34302c' : '#4a443d'
        rope(g, X([0, -28 + bob, step * 9 + 3, -15 - lift * 0.6, foot, -5 - lift]), cloth, 7.5)
        form(g, X([foot - 6, -8 - lift, foot + 3, -8 - lift, foot + 9, -3 - lift, foot + 10, 1 - lift, foot - 6, 1 - lift]), k < 0 ? '#3f2b1e' : '#5e402b', undefined, 3.4)
      }
      const pack = has(s, 'bag') ? '#7d8a4a' : '#6b5038'
      form(g, at([-6, -60, -20, -60, -26, -50, -25, -30, -8, -26]), pack, undefined, 4); rope(g, at([-24, -64, -8, -64]), '#a3543a', 6); stroke(g, at([-24, -44, -10, -44]), '#2b1f17', 2)
      form(g, at([-9, -61, 7, -61, 12, -48, 11, -30, 13, -20, -12, -20, -10, -34, -12, -50]), suit as '#fff', undefined, 4)
      rope(g, at([-11, -33, 11, -33]), '#33261d', 3); g.rect(f * 5, -33 + bob, 5, 5, '#d9b65a', { radius: 1 }); stroke(g, at([-5, -60, 1, -46, -5, -34]), '#33261d', 3.4)
      stroke(g, at([8, -58, 11, -47, 10, -36]), '#ffe6b866', 2)
      if (mask) { rope(g, at([10, -66, 15, -54, 7, -44]), '#2b3130', 3.4); g.rect(f * 5, -41 + bob, 9, 10, INK, { radius: 3 }); g.rect(f * 5, -41 + bob, 6, 7, '#8e959a', { radius: 2 }) }
      form(g, at([-1, -88, -12, -84, -16, -72, -12, -59, 2, -56, 11, -61, 13, -76, 8, -86]), hood as '#fff', undefined, 4)
      if (mask) { form(g, at([4, -82, 12, -79, 14, -68, 8, -61, 1, -65, 0, -76]), '#36423f', undefined, 3); g.circle(f * 8, -74 + bob, 4.8, INK); g.circle(f * 8, -74 + bob, 3.5, '#9fd6c4'); g.circle(f * 9, -75.4 + bob, 1.1, '#f2fffa'); g.circle(f * 13, -65 + bob, 4.4, INK); g.circle(f * 13, -65 + bob, 2.9, '#8e959a') }
      else { form(g, at([3, -82, 10, -80, 12, -73, 14.5, -70, 11.5, -68, 10, -62, 3, -62, 0, -70]), '#cf9670', undefined, 3); g.circle(f * 8, -74 + bob, 1.6, INK); stroke(g, at([5, -78, 11, -78]), '#4a2f20', 2); stroke(g, at([7, -65.5, 11, -65.5]), '#7a4030', 1.6) }
      stroke(g, at([-12, -76, -7, -84, 1, -86]), '#ffe6b855', 2)
      form(g, at([-6, -60, -10, -58, -18 + trail, -56 + a, -26 + trail * 2, -50 - a * 2, -15, -52, 8, -54, 9, -59]), '#b0483a', undefined, 3)
      const reach = [-1, -54, 7, -43, 20, -49]
      rope(g, at(reach), suit as '#fff', 6.5); g.circle(f * 20, -49 + bob, 5, INK); g.circle(f * 20, -49 + bob, 3.4, '#6b4a33')
      const lamp = has(s, 'torch') ? '#d6b04a' : '#8e959a'
      form(g, at([18, -53, 28, -53, 33, -56, 33, -44, 28, -47, 18, -47]), lamp, undefined, 3); g.rect(f * 34, -50 + bob, 3, 11, '#fff3c4', { radius: 1.5 }); g.circle(f * 35, -50 + bob, 8, '#fff3c444')
    })
  }
  ui(): Child {
    const carried = () => this.bag.value.map((k) => ({ key: `${k.id}${k.q}`, ...k }))
    const load = () => { this.bag.value; return Math.round(this.load * 10) / 10 }
    return stack({ width: 'grow', height: 'grow' }, [
      column({ width: 'grow', padding: 12, gap: 8, align: 'start' }, [
        row([panel, { padding: [9, 12], gap: 14, align: 'center' }], [
          column({ gap: 3 }, [text('Air', { size: 13, weight: 700 }), bar(() => this.air.value, () => colorOf(this.air.value), 96, 9)]).label(() => `Air: ${Math.round(this.air.value * 100)} percent`),
          column({ gap: 3 }, [text('Health', { size: 13, weight: 700 }), bar(() => (this.s.health - this.wounds.value) / 100, () => colorOf((this.s.health - this.wounds.value) / 100), 70, 9)]).label('Health'),
          button([choice, tight], () => { this.inBag.value = !this.inBag.peek() }, text(() => `Bag ${load()}/${loadOf(this.s)}`)),
        ]),
        when(() => this.inBag.value, () => column([panel, { padding: 10, gap: 8 }], [text('Tap something to drop it.', { size: 14 }), tiles(carried, (t) => this.drop(t.id, t.q ?? 1), () => 4, 'Nothing in it yet.')])),
        when(() => this.note.value, () => text(() => this.note.value, { fill: '#120d0ae0', color: PAPER, radius: 6, padding: [8, 12], size: 16, maxWidth: 420 })),
      ]),
      row({ place: 'bottom', padding: 12, gap: 8 }, when(() => !this.encounter.value && !this.asking.value, () => button([choice, tight, { padding: [11, 16] }], () => { this.goal = { x: -150, floor: 0, chest: null, leave: true } }, 'Back to the station'))),
      when(() => this.asking.value, () => this.middle([
        text('Go down?', title), text(() => `${this.bag.value.length ? 'What is in your bag comes with you.' : 'Your bag is empty.'} You cannot come back here today.`, { lineHeight: 1.4 }),
        button([choice, strong], () => this.leave(), 'Down, and home').autoFocus(), button(choice, () => { this.asking.value = false }, 'Not yet'),
      ])),
      swap(() => this.encounter.value, (e) => e && this.middle(swap(() => this.said.value, () => talk(e, this.said, () => { this.encounter.value = null; changed() }, (t) => { this.said.value = t })))),
    ])
  }
  private middle(child: Child): Child { return column({ width: 'grow', height: 'grow', align: 'center', justify: 'end', padding: 14, scroll: true }, column([panel, { width: 'grow', maxWidth: 460 }], child)) }
}
