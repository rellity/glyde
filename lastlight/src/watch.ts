// The game: seven nights, with a choice at each dawn.

import { box, button, column, computed, heading, live, row, signal, stack, style, swap, text, tween, when, rect, Label, Shape, Transform, type Child, type Pointer, type SceneClass, type Script } from 'glyde'
import { Lighthouse } from './lighthouse'
import { FLAMES, kinds, lampWith, NIGHTS, offer, plan, upgrades, type UpgradeId } from './rules'
import { sound } from './sounds'
import { best, newRun, run, settings, type Run } from './store'
import { AMBER, body, Choice, CREAM, HowTo, INK, Options, panel, title } from './ui'
import { Menu } from './menu'

type Phase = 'night' | 'dawn' | 'over' | 'won'

export class Watch extends Lighthouse {
  /** What was reached so far. It is saved at dawn. */
  state: Run = run.peek() ?? newRun()
  actions = {
    left: ['KeyA', 'ArrowLeft', 'StickLeft', 'PadLeft'], right: ['KeyD', 'ArrowRight', 'StickRight', 'PadRight'],
    fire: ['Space', 'PadA'], pause: ['Escape', 'KeyP', 'PadStart'],
  }
  phase = signal<Phase>('night')
  flames = signal(this.state.flames)
  score = signal(this.state.score)
  charge = signal(0.4)
  message = signal('')
  offers = signal<UpgradeId[]>([])
  private record = false
  private page = signal<'main' | 'options' | 'help'>('main')
  private red = this.overlay.spawn(Transform, rect(6000, 6000, '#d9432f00', { z: 90 }))
  private sun = this.overlay.spawn(Transform, rect(6000, 6000, '#ff9d6b00', { z: 80 }))

  enter() {
    super.enter()
    this.lamp = lampWith(this.state.upgrades)
    this.play(this.night())
  }

  private *night(): Script {
    const { night } = this.state
    this.phase.value = 'night'
    this.message.value = `Night ${night}`
    sound(this.audio, 'horn', { volume: 0.7 })
    yield 1.6
    if (night === 1) this.message.value = 'Hold the beam on the eyes in the dark.'
    for (const { kind, wait } of plan(night, () => this.world.random())) {
      yield wait
      this.spawnShade(kind)
      if (this.message.value && this.shades > 2) this.message.value = ''
    }
    yield () => this.shades === 0
    this.message.value = ''
    yield 0.6
    yield* this.dawn()
  }

  private *dawn(): Script {
    sound(this.audio, 'dawn')
    yield* tween(this.sun.get(Shape), { fill: '#ff9d6b66' }, 1.4)
    if (this.state.night >= NIGHTS) { this.finish('won'); return }
    this.offers.value = offer(this.flames.peek(), () => this.world.random())
    this.phase.value = 'dawn'
  }

  choose(id: UpgradeId) {
    if (this.phase.peek() !== 'dawn') return
    sound(this.audio, 'pick')
    if (id === 'wick') this.flames.value = Math.min(FLAMES, this.flames.peek() + 1)
    this.state = { night: this.state.night + 1, score: this.score.peek(), flames: this.flames.peek(), upgrades: [...this.state.upgrades, id] }
    run.value = this.state
    // Now, not when the night begins with the next step, or a second press would count too.
    this.phase.value = 'night'
    this.lamp = lampWith(this.state.upgrades)
    this.play(tween(this.sun.get(Shape), { fill: '#ff9d6b00' }, 1.2))
    this.play(this.night())
  }

  private finish(how: 'over' | 'won') {
    const score = this.score.peek()
    // Winning counts as one night more than the last.
    const night = how === 'won' ? NIGHTS + 1 : this.state.night
    this.record = score > best.peek().score
    if (this.record) best.value = { score, night }
    run.value = null
    this.phase.value = how
  }

  protected burnt(kind: number, x: number, y: number) {
    const { points } = kinds[kind]
    this.score.value += points
    this.charge.value = Math.min(1, this.charge.peek() + points / 170 * this.lamp.charge)
    sound(this.audio, 'burn', { rate: 1.3 - kinds[kind].size / 200, pan: Math.max(-1, Math.min(1, x / 500)) })
    this.play(this.points(points, x, y))
  }
  private *points(points: number, x: number, y: number): Script {
    const label = this.world.spawn(Transform.with({ x, y }), Label.with({ text: `+${points}`, size: 19, color: 0xff2eb5ff, shadow: 0xff0f1004, z: 7 }))
    yield [tween(label.get(Transform), { y: y - 34 }, 0.8), tween(label.get(Label), { opacity: 0 }, 0.8)]
    label.destroy()
  }

  protected arrived() {
    if (this.phase.peek() !== 'night' || !this.flames.peek()) return
    this.flames.value--
    this.shaking = 1
    sound(this.audio, 'hit')
    this.play(this.hurt())
    if (this.flames.peek() === 0) {
      this.stopScripts()
      this.play(this.dark())
    }
  }
  private *hurt(): Script {
    const look = this.red.get(Shape)
    if (settings.peek().flashes) look.fill = 0x702f43d9
    yield* tween(look, { fill: '#d9432f00' }, 0.6)
  }
  private *dark(): Script {
    this.message.value = ''
    this.red.get(Shape).fill = 0x002f43d9
    yield* tween(this as { bright: number }, { bright: 0 }, 1.3)
    yield 0.5
    this.finish('over')
  }

  fire() {
    if (this.charge.peek() < 1 || this.phase.peek() !== 'night' || this.paused.peek() || !this.flames.peek()) return
    this.charge.value = 0
    if (settings.peek().flashes) this.shaking = 0.6
    this.flare()
  }

  step(dt: number) {
    const keys = this.input.axis('left', 'right')
    if (keys) this.aim = this.angle + keys * this.lamp.turn * dt * 1.01
    super.step(dt)
  }
  private turn(p: Pointer) { this.aim = Math.atan2(p.y, p.x) }
  pointerDown(p: Pointer) { this.turn(p) }
  pointerMove(p: Pointer) { this.turn(p) }

  keyDown(code: string) {
    if (this.input.is(code, 'fire')) this.fire()
    if (this.input.is(code, 'pause')) {
      if (this.paused.peek() && this.page.peek() !== 'main') this.page.value = 'main'
      else this.pause(!this.paused.peek())
    }
  }
  away() { if (!this.paused.peek()) this.pause(true) }
  pause(on: boolean) {
    if (on && this.phase.peek() !== 'night') return
    this.page.value = 'main'
    this.paused.value = on
    sound(this.audio, 'pick')
  }
  private leave(to: SceneClass) { sound(this.audio, 'pick'); void this.game?.go(to) }

  ui(): Child {
    const { phase, paused } = this
    return stack({ width: 'grow', height: 'grow' }, [
      this.hud(),
      when(() => paused.value, () => this.over(() => swap(() => this.page.value, (page) =>
        page === 'options' ? Options(() => { this.page.value = 'main' }, () => sound(this.audio, 'burn'))
          : page === 'help' ? HowTo(() => { this.page.value = 'main' }) : this.pauseMenu()))),
      swap(() => phase.value, (p) => p === 'night' ? null : this.over(() => (p === 'dawn' ? this.dawnMenu() : this.endMenu(p === 'won')))),
    ])
  }

  private over(child: () => Child): Child {
    return column({ width: 'grow', height: 'grow', fill: '#04100f8c' },
      column({ width: 'grow', height: 'grow', scroll: true, padding: 16, align: 'center', justify: 'center' }, child()))
  }

  private hud(): Child {
    const { flames, score, charge } = this
    const ready = computed(() => charge.value >= 1)
    const chip = style({ fill: '#04100fcc', radius: 3, padding: [8, 13], align: 'center' })
    return stack({ width: 'grow', height: 'grow', padding: 14, color: CREAM }, [
      row({ width: 'grow', justify: 'between', align: 'start' }, [
        row([chip, { gap: 7 }], Array.from({ length: FLAMES }, (_, i) =>
          box(() => ({ width: 14, height: 20, radius: 7, transition: 0.3, fill: flames.value > i ? AMBER : '#f7ebcf2e' }))))
          .role('img').label(() => `${flames.value} of ${FLAMES} flames`),
        row({ gap: 8 }, [
          row(chip, text(() => score.value, { size: 19, weight: 700, lineHeight: 1.1 }).label(() => `Score ${score.value}`)),
          button([chip, { size: 16, weight: 700, transition: 0.12, hover: { fill: '#2b4a45' }, focus: { fill: AMBER, color: INK } }], () => this.pause(true), 'Pause'),
        ]),
      ]),
      when(() => this.message.value, () => text(() => this.message.value,
        [title, { size: live(() => (this.camera.width < 560 ? 26 : 38)).peek(), place: 'top', padding: [70, 10, 0, 10], textAlign: 'center' }]).role('status')),
      button(() => ({
        place: 'bottom', width: 210, height: 50, radius: 3, transition: 0.15, size: 18, weight: 700,
        fill: ready.value ? AMBER : '#04100fcc', color: ready.value ? INK : CREAM, border: { width: 2, color: ready.value ? '#fff0c9' : '#f7ebcf40' },
        press: { fill: '#fff0c9' }, focus: { border: { width: 2, color: '#ffffff' } },
      }), () => this.fire(), stack({ width: 'grow', height: 'grow' }, [
        box(() => ({ place: 'left', height: 46, width: `${Math.round(charge.value * 100)}%` as const, fill: ready.value ? '#ffb52e00' : '#ffb52e47' })),
        text(() => (ready.value ? 'Throw the flare' : 'Flare'), { place: 'center' }),
      ])).label(() => (ready.value ? 'Throw the flare' : `Flare, ${Math.round(charge.value * 100)} percent`)).disabled(() => !ready.value),
    ])
  }

  private menu(items: [string, () => void][]) {
    const choice = new Choice(() => sound(this.audio, 'move'))
    return column({ width: 'grow', gap: 6 }, items.map(([label, press], i) => {
      const item = choice.item(i, label, press, { width: 'grow' })
      return i ? item : item.autoFocus()
    })).arrows()
  }

  private pauseMenu(): Child {
    return column([panel, { width: 'grow', maxWidth: 340 }], [
      heading(2, 'Paused', [title, { size: 34 }]),
      this.menu([
        ['Resume', () => this.pause(false)],
        ['How to play', () => { this.page.value = 'help' }],
        ['Options', () => { this.page.value = 'options' }],
        ['Main menu', () => this.leave(Menu)],
      ]),
      text(this.state.night > 1 ? `You can continue later from the start of night ${this.state.night}.` : 'The first night starts over if you leave.', { size: 14, lineHeight: 1.4, color: '#f7ebcfb8' }),
    ])
  }

  private dawnMenu(): Child {
    const choice = new Choice(() => sound(this.audio, 'move'))
    return column([panel, { width: 'grow', maxWidth: 440 }], [
      heading(2, `Night ${this.state.night} is over`, [title, { size: 32 }]),
      text('Choose something for the lamp.', body),
      column({ width: 'grow', gap: 8 }, this.offers.peek().map((id, i) => {
        const item = button(() => {
          const lit = choice.at.value === i
          return { width: 'grow', justify: 'start', padding: [11, 15], radius: 3, transition: 0.12, focus: {}, press: { fill: '#fff0c9' }, fill: lit ? AMBER : '#f7ebcf1f', color: lit ? INK : CREAM }
        }, () => this.choose(id), column({ gap: 1 }, [
          text(upgrades[id].name, { size: 20, weight: 700, lineHeight: 1.3 }), text(upgrades[id].about, { size: 15, lineHeight: 1.35 }),
        ])).active((on) => { if (on && choice.at.peek() !== i) { choice.at.value = i; sound(this.audio, 'move') } })
        return i ? item : item.autoFocus()
      })).arrows(),
    ])
  }

  private endMenu(won: boolean): Child {
    return column([panel, { width: 'grow', maxWidth: 400 }], [
      heading(2, won ? 'Morning' : 'The light went out', [title, { size: 36 }]),
      text(won ? `You kept the lamp burning for all ${NIGHTS} nights.` : `You kept watch until night ${this.state.night}.`, body),
      row({ width: 'grow', justify: 'between', align: 'center' }, [
        text(`Score ${this.score.peek()}`, { size: 26, weight: 700 }),
        text(this.record ? 'Your best so far' : `Best ${best.peek().score}`, { size: 16, color: AMBER }),
      ]),
      this.menu([
        ['Play again', () => { run.value = newRun(); this.leave(Watch) }],
        ['Main menu', () => this.leave(Menu)],
      ]),
    ])
  }
}
