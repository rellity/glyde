// Turns the rules into a show: scripts decide what happens when, and wait for
// the player in between.

import { animate, color, ease, Label, rect, Scene, Shape, signal, Sprite, Transform, tween, type Color, type Entity, type Pointer, type Script } from 'glyde'
import { Actor, burst, drift, faceSheet, fade, playEffect, sheets, summonSheets } from './actors'
import { attack, waves, type Item, type Skill } from './data'
import { Hud, PANEL } from './hud'
import { Battle, type Fighter, type Hit, type Order } from './rules'
import { circle, sky, speed } from './fills'
import { allSounds, music, sounds } from './sounds'
import { ink, statusColor } from './theme'

export interface MenuItem { label: string; detail?: string; hint: string; disabled?: boolean; aim?: Fighter[]; pick(): void }
export interface Menu { title: string; items: MenuItem[]; back?: () => void }
export type Ending = 'won' | 'lost'

const WIDTH = 400
const HEIGHT = 210
const HERO_SPOTS = [[96, 34], [118, 66], [140, 98]]
const FOE_SPOTS: Record<number, number[][]> = { 1: [[-105, 84]], 3: [[-84, 28], [-122, 66], [-70, 98]] }

export class Arena extends Scene {
  // The color at the top of the sky, for tall screens.
  background = '#121233' as const
  assets = [...sheets, ...allSounds]
  systems = [animate, drift, fade]

  battle = new Battle(() => this.world.random())
  menu = signal<Menu | null>(null)
  message = signal('')
  auto = signal(false)
  fast = signal(false)
  sound = signal(true)
  wave = signal(0)
  active = signal<Fighter | null>(null)
  /** Hides the panels while something big happens. */
  cinema = signal(false)
  ending = signal<Ending | null>(null)

  private sky = this.world.spawn(Transform.with({ y: -20 }), Shape.with({ width: 900, height: 420, shader: sky, z: -1000 }))
  private ground = this.world.spawn(Transform.with({ y: 588 }), rect(900, 800, '#425745', { z: -999 }))
  private actors = new Map<Fighter, Actor>()
  private marks: Fighter[] = []
  private markers: Entity[] = []
  private shake = 0

  enter() {
    this.markers = [0, 1, 2].map(() => this.world.spawn(Transform, rect(8, 8, '#ffe066', { border: '#5a3a10', borderWidth: 1.5, z: 900 })))
    this.battle.heroes.forEach((h, i) => this.actors.set(h, new Actor(this, h, HERO_SPOTS[i][0], HERO_SPOTS[i][1])))
    this.audio.play(music, { loop: true, volume: 0.35 })
    this.play(this.run())
  }

  ui() { return Hud(this) }

  actor(f: Fighter): Actor { return this.actors.get(f)! }

  // ------------------------------------------------------------- the story

  private *run(): Script {
    const { battle } = this
    for (let w = 0; w < waves.length; w++) {
      this.wave.value = w
      if (w > 0) yield* this.interlude()
      battle.begin(waves[w])
      const spots = FOE_SPOTS[waves[w].length]
      battle.foes.value.forEach((f, i) => this.actors.set(f, new Actor(this, f, spots[i][0], spots[i][1])))
      const newcomers = w === 0 ? battle.all : battle.foes.value
      this.message.value = w === waves.length - 1 ? 'The Cinder Wyrm descends!' : 'Enemies approach!'
      yield newcomers.map((f) => this.actor(f).walkIn())
      yield 0.5
      while (!battle.won && !battle.lost) yield* this.turn()
      if (battle.lost) return yield* this.end('lost')
    }
    yield* this.end('won')
  }

  private *interlude(): Script {
    this.message.value = 'Victory! The party rests and grows stronger.'
    yield* this.cheer()
    this.battle.rest()
    for (const h of this.battle.heroes) {
      this.actor(h).settle()
      this.play(playEffect(this, 'heal', this.actor(h), this.actor(h)))
    }
    yield 1
  }

  private *cheer(): Script {
    this.audio.play(sounds.fanfare, { volume: 0.5 })
    for (const h of this.battle.heroes) if (h.alive) this.actor(h).pose('cheer')
    yield 1.6
  }

  private *end(ending: Ending): Script {
    this.active.value = null
    this.message.value = ending === 'won' ? 'The Wyrm is no more.' : 'The party has fallen…'
    if (ending === 'won') yield* this.cheer()
    this.ending.value = ending
  }

  private *turn(): Script {
    const { battle } = this
    const { actor, hits } = battle.next()
    this.active.value = actor
    if (hits.length) {
      this.message.value = `${actor.name} suffers.`
      yield* this.show(hits)
      if (!actor.alive) return
    }
    const me = this.actor(actor)
    if (!actor.isHero) {
      yield 0.25
      return yield* this.perform(battle.decide(actor))
    }
    yield* me.moveTo(me.x - 16, 0.15)
    const order = yield* this.command(actor)
    yield* this.perform(order)
  }

  // ------------------------------------------------------------ the player

  private *command(hero: Fighter): Script<Order> {
    const { battle } = this
    this.message.value = `${hero.name}’s turn.`
    let order = null as Order | null
    const choose = (o: Order) => { order = o }

    const main = (): void => {
      this.menu.value = { title: hero.name, items: [
        ...(hero.kind.ultimate && hero.gauge.value >= 100 ? [{ ...this.entry(hero, hero.kind.ultimate, main, choose), detail: 'Ultimate' }] : []),
        this.entry(hero, attack, main, choose),
        { label: 'Skills', hint: 'Special moves. They cost MP.', pick: () => skills() },
        { label: 'Items', hint: 'Shared by the party.', pick: () => stock() },
      ] }
    }
    const open = (title: string, items: MenuItem[]) => { this.menu.value = { title, items, back: main } }
    const skills = (): void => open('Skills', hero.kind.skills.map((s) => this.entry(hero, s, skills, choose)))
    const stock = (): void => open('Items', battle.items.value.map((i) => this.entry(hero, i.skill, stock, choose, i)))
    main()
    try {
      yield () => order !== null || this.auto.value
    } finally {
      this.menu.value = null
      this.aim([])
    }
    return order ?? battle.decide(hero)
  }

  /** A menu line that uses `skill`, asking for a target first if there is a choice. */
  private entry(hero: Fighter, skill: Skill, back: () => void, choose: (o: Order) => void, item?: Item): MenuItem {
    const { battle } = this
    const candidates = battle.candidates(hero, skill)
    const single = ['enemy', 'ally', 'fallen'].includes(skill.target)
    return {
      label: skill.name, hint: skill.hint, detail: item ? `×${item.count}` : skill.cost ? `${skill.cost} MP` : undefined,
      disabled: !battle.canUse(hero, skill) || item?.count === 0,
      aim: single ? undefined : candidates,
      pick: () => {
        if (!single) return choose({ actor: hero, skill, targets: candidates, item })
        this.menu.value = { title: skill.name, back, items: candidates.map((target) => ({
          label: target.name, hint: skill.hint, detail: target.isHero ? `${target.hp.value} HP` : undefined, aim: [target],
          pick: () => choose({ actor: hero, skill, targets: [target], item }),
        })) }
      },
    }
  }

  /** Put a marker over these fighters. */
  aim(targets: Fighter[]): void { this.marks = targets }

  /** The menu line for the fighter under the pointer, while choosing a target. */
  private under(p: Pointer): MenuItem | undefined {
    return this.menu.value?.items.find((i) => {
      if (i.aim?.length !== 1 || !this.menu.value?.back) return false
      const a = this.actor(i.aim[0])
      return Math.hypot(p.x - a.chest.x, p.y - a.chest.y) < a.size * 0.55
    })
  }
  pointerDown(p: Pointer) { this.under(p)?.pick() }
  pointerMove(p: Pointer) {
    const item = this.under(p)
    if (item?.aim) this.aim(item.aim)
  }

  // -------------------------------------------------------------- the show

  private *perform(order: Order): Script {
    const { actor, skill, targets } = order
    const me = this.actor(actor)
    this.message.value = skill.name === 'Attack' ? `${actor.name} attacks ${targets[0].name}.` : `${actor.name} uses ${skill.name}.`
    if (skill.ultimate) yield* this.cutIn(actor, skill)
    if (skill.summon) return yield* this.summon(order)
    const contact = skill.kind === 'physical' && targets.length === 1
    if (contact) {
      const to = this.actor(targets[0])
      yield* me.moveTo(to.x - me.forward * (to.size + me.size) * 0.42, 0.28, to.y + 1)
      me.entity.get(Transform).y = to.y + 1
      me.pose('strike')
      yield 0.1
    } else {
      me.pose('ready')
      if (skill.kind !== 'physical') burst(this, me.chest, 10, ['#ffffff', '#9fb8ff'], { speed: 30, rise: 20, size: 3 })
      yield 0.35
      me.pose('strike')
      yield 0.1
    }
    let hits: Hit[] = []
    for (let part = 0; part < (skill.hits ?? 1) && targets.some((t) => t.alive || skill.target === 'fallen'); part++) {
      if (part) {
        // Dash through to the other side.
        const to = this.actor(targets[0])
        me.entity.get(Sprite).flip = part % 2 === 1
        yield* tween(me.at, { x: to.x + (part % 2 ? 1 : -1) * me.forward * (to.size + me.size) * 0.42 }, 0.09)
        me.pose('strike')
      }
      yield targets.map((t) => playEffect(this, skill.effect, me, this.actor(t)))
      hits = this.battle.act(order, part)
      const last = part === (skill.hits ?? 1) - 1 || targets.every((t) => !t.alive)
      if (last) yield* this.show(hits, skill.ultimate)
      else {
        this.play(this.show(hits))
        yield 0.12
      }
    }
    if (skill.ultimate) this.cinema.value = false
    me.entity.get(Sprite).flip = false
    me.settle()
    yield [this.goHome(me), this.followUps(order, hits)]
    yield 0.2
  }

  private *goHome(a: Actor): Script {
    if (a.fighter.alive && (a.at.x !== a.x || a.at.y !== a.y)) yield* a.moveTo(a.x, 0.22)
  }

  /** Allies jump in one after another, for as long as the rules allow. */
  private *followUps(order: Order, hits: Hit[]): Script {
    const joined: Fighter[] = [order.actor]
    for (;;) {
      const next = this.battle.followUp(order, hits, joined)
      if (!next) return
      joined.push(next.actor)
      const me = this.actor(next.actor)
      const to = this.actor(next.targets[0])
      this.message.value = `${next.actor.name} follows up!`
      this.play(this.float(me, 'Follow-up!', 11, ink.weak, 8))
      me.pose('ready')
      yield 0.12
      const side = to.x - me.forward * (to.size + me.size) * 0.4
      // Leap in, and come down on the target.
      yield* tween(me.at, { x: (me.x + side) / 2, y: Math.min(me.y, to.y) - 46 }, 0.14, ease.out)
      me.pose('strike')
      yield* tween(me.at, { x: side, y: to.y + 1 }, 0.12, ease.in)
      yield* playEffect(this, 'slash', me, to)
      hits = this.battle.act(next)
      yield* this.show(hits)
      me.settle()
      this.play(this.goHome(me))
      order = next
    }
  }

  // ------------------------------------------------------- the big moments

  /** The stage goes dark and the hero fills the screen for a moment. */
  private *cutIn(hero: Fighter, skill: Skill): Script {
    this.cinema.value = true
    this.audio.play(sounds.riser, { volume: 0.7 })
    const { left, right } = this.camera.bounds
    const width = right - left
    const tone = { knight: '#3f7cff', mage: '#ff5a3a', cleric: '#35c98a' }[hero.kind.look as 'knight'] as `#${string}`
    const row = ['knight', 'mage', 'cleric'].indexOf(hero.kind.look)
    // Everything is a child of the stage, so that one destroy() clears it.
    const stage = this.overlay.spawn(Transform)
    const flash = this.overlay.spawn(Transform, rect(width * 2, 900, '#ffffff00', { z: 990 }))
    const veil = stage.spawn(Transform, rect(width * 2, 900, '#05030f00', { z: 940 }))
    const band = stage.spawn(Transform.with({ x: width * 1.6, rotation: -0.09 }), rect(width * 1.5, 116, tone, { z: 950, shader: speed, border: '#ffffff', borderWidth: 2 }))
    const face = stage.spawn(Transform.with({ x: width, y: 58 - width * 0.04 }), Sprite.with({ sheet: faceSheet, frame: row, width: 150, height: 150, anchorY: 1, z: 960 }))
    const words = stage.spawn(Transform.with({ x: -width }))
    words.spawn(Transform.with({ y: -4 }), Label.with({ text: skill.name, size: 30, weight: 900, shadow: ink.dark, z: 970 }))
    words.spawn(Transform.with({ y: 22 }), Label.with({ text: hero.name, size: 14, weight: 700, shadow: ink.dark, z: 970 }))
    try {
      const faceX = width * 0.24
      const textX = -width * 0.2
      yield [
        tween(veil.get(Shape), { fill: '#05030fbf' }, 0.15), tween(band.get(Transform), { x: 0 }, 0.2, ease.out),
        tween(face.get(Transform), { x: faceX }, 0.28, ease.out), tween(words.get(Transform), { x: textX }, 0.28, ease.out),
      ]
      // Keep moving a little, so that it does not look frozen.
      yield [tween(face.get(Transform), { x: faceX - 12 }, 0.85, ease.linear), tween(words.get(Transform), { x: textX + 9 }, 0.85, ease.linear)]
      yield* tween(flash.get(Shape), { fill: '#ffffff' }, 0.07)
      stage.destroy()
      this.audio.play(sounds.boom, { volume: 0.8 })
      yield* tween(flash.get(Shape), { fill: '#ffffff00' }, 0.2)
    } finally {
      stage.destroy()
      flash.destroy()
    }
  }

  /** A creature takes the stage, does its work, and leaves. */
  private *summon(order: Order): Script {
    const { left, right } = this.camera.bounds
    const { actor, skill, targets } = order
    const ice = skill.summon === 'stag'
    const tone = ice ? '#8fdcff' : '#ffd86a'
    const night = ice ? '#06142e' : '#1c0f33'
    this.cinema.value = true
    this.audio.play(sounds.rise, { rate: ice ? 1 : 0.75, volume: 0.7 })
    const me = this.actor(actor)
    const veil = this.overlay.spawn(Transform, rect((right - left) * 2, 900, `${night}00`, { z: -500 }))
    const spot = { x: 40, y: 96 }
    const ring = this.world.spawn(Transform.with(spot))
    const rune = ring.spawn(Transform.with({ scale: 0 }), rect(190, 190, tone, { z: -400, shader: circle }))
    const beast = ring.spawn(
      Transform.with({ y: 14 }),
      Sprite.with({ sheet: summonSheets[skill.summon!], width: 0.01, height: 0.01, anchorY: 1, z: 300, flash: color('#ffffff') }),
    )
    const body = beast.get(Sprite)
    const at = beast.get(Transform)
    try {
      me.pose('ready')
      const others = this.battle.heroes.filter((h) => h !== actor && h.alive).map((h) => this.actor(h))
      yield [tween(veil.get(Shape), { fill: `${night}cc` }, 0.4), tween(rune.get(Transform), { scale: 1 }, 0.5, ease.out), ...others.map((o) => o.moveTo(o.x + 46, 0.4))]
      const glow = this.play(this.motes(spot, tone))
      this.play(this.quake())
      yield* tween(body, { width: 170, height: 170 }, 0.45, ease.out)
      this.play(this.float({ chest: { x: spot.x, y: spot.y + 62 } }, skill.name, 20, color(tone)))
      yield* tween(body, { flash: '#ffffff00' }, 0.33)
      yield* tween(at, { y: 4 }, 0.35)
      glow.stop()
      // Charge, strike, and hold
      yield* tween(at, { x: 26 }, 0.22, ease.out)
      body.frame = 1
      yield* tween(at, { x: -60 }, 0.14, ease.in)
      this.audio.play(sounds.boom, { volume: 0.8 })
      yield targets.map((t) => playEffect(this, skill.effect, me, this.actor(t)))
      yield* this.show(this.battle.act(order), true)
      yield [
        tween(body, { height: 300, width: 20 }, 0.3, ease.in), tween(veil.get(Shape), { fill: `${night}00` }, 0.4), tween(rune.get(Transform), { scale: 0 }, 0.35),
        ...others.map((o) => o.moveTo(o.x, 0.4)),
      ]
    } finally {
      veil.destroy()
      ring.destroy()
      this.cinema.value = false
    }
    me.settle()
    yield* this.goHome(me)
    yield 0.2
  }

  private *motes(at: { x: number; y: number }, tone: `#${string}`): Script {
    for (;;) {
      burst(this, { x: at.x + (this.world.random() - 0.5) * 150, y: at.y }, 2, [tone, '#ffffff'], { speed: 14, rise: 90, size: 5, life: 0.9 })
      yield 0.04
    }
  }

  private *show(hits: Hit[], always = false): Script {
    const big = always || hits.some((h) => h.crit || (h.kind === 'damage' && h.amount > h.target.max.hp * 0.3))
    if (big) this.play(this.quake())
    yield hits.map((h) => this.showHit(h))
  }

  private *showHit(h: Hit): Script {
    const a = this.actor(h.target)
    if (h.kind === 'miss') return yield* this.float(a, 'Miss', 11, ink.damage)
    if (h.kind !== 'none') {
      const c = h.kind === 'heal' ? ink.heal : h.kind === 'mana' ? ink.mana : h.factor > 1 ? ink.weak : ink.damage
      this.play(this.float(a, String(h.amount), h.crit || h.factor > 1 ? 19 : 14, c))
      if (h.factor !== 1) this.play(this.float(a, h.factor > 1 ? 'Weak!' : 'Resist', 9, c, 16))
      else if (h.crit) this.play(this.float(a, 'Critical!', 9, c, 16))
    }
    if (h.rose) a.settle()
    if (h.kind === 'damage') {
      this.audio.play(sounds.hit, { volume: h.crit ? 0.9 : 0.55, rate: h.crit ? 0.8 : 1 })
      yield* a.flinch()
    }
    if (h.status) yield* this.float(a, h.status, 10, color(statusColor[h.status]))
    if (h.fell) yield* a.fall()
    else yield 0.25
  }

  private *float(a: { chest: { x: number; y: number } }, text: string, size: number, c: Color, above = 0): Script {
    const { x, y } = a.chest
    const label = this.world.spawn(Transform.with({ x, y: y - 6 - above }), Label.with({ text, size, color: c, shadow: ink.dark, z: 800, weight: 800 }))
    yield* tween(label.get(Transform), { y: y - 26 - above }, 0.3, ease.out)
    yield 0.25
    yield* tween(label.get(Label), { opacity: 0 }, 0.25)
    label.destroy()
  }

  private *quake(): Script {
    for (let i = 6; i > 0; i--) {
      this.shake = (i % 2 ? 1 : -1) * i * 0.7
      yield 0.035
    }
    this.shake = 0
  }

  // ---------------------------------------------------------- every step

  step() {
    this.speed = this.fast.peek() ? 3 : 1
    this.audio.volume.value = this.sound.peek() ? 1 : 0
    if (this.input.pressed('KeyM')) this.sound.value = !this.sound.peek()
    if (this.input.pressed('Escape') || this.input.pressed('PadB')) this.menu.value?.back?.()
    const lift = Math.sin(this.steps / this.stepRate * 7) * 2
    this.markers.forEach((m, i) => {
      const f = this.marks[i]
      const t = m.get(Transform)
      const a = f && this.actor(f)
      const shown = a?.entity.alive
      t.scale = shown ? 1 : 0
      t.rotation = Math.PI / 4
      if (shown) { t.x = a.at.x; t.y = a.at.y - a.size - 6 + lift }
    })
  }

  frame() {
    // The stage goes in the space above the panel.
    const { camera } = this
    const free = Math.max(120, camera.height - PANEL)
    camera.fit(WIDTH, HEIGHT, camera.width, free)
    camera.x = this.shake
    const { left, right } = camera.bounds
    this.sky.get(Shape).width = this.ground.get(Shape).width = Math.max(900, right - left + 40)
    camera.y = (camera.height - free) / 2 / camera.zoom + 5
  }
}
