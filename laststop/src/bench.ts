import { button, column, live, row, Scene, signal, stack, swap, text, when, type Child, type Pen, type Pointer } from 'glyde'
import { Anvil } from './bench/anvil'
import { Dismantling } from './bench/dismantling'
import { Needle } from './bench/needle'
import { Pans } from './bench/pans'
import { Scale } from './bench/scale'
import { Still } from './bench/still'
import { Wiring } from './bench/wiring'
import type { Handwork, Tools } from './bench/work'
import { GUILDS, needsOf, recipeOf, type RecipeId, type Work } from './guilds'
import { WORKS } from './home'
import { count, ITEMS, nameOf, QUALITY, type ItemId } from './items'
import { PAPER, pool, wood } from './look'
import { hardness, levelOf, make, scrap } from './rules'
import { allSounds, sound } from './sounds'
import { keep, life, settings } from './store'
import { choice, panel, picture, small, strong, title } from './ui'

export const WORK_NAMES: Record<Work, string> = { wiring: 'Wire the board', dismantling: 'Take it apart', still: 'Hold the heat', scale: 'Weigh and grind', anvil: 'Strike while it is hot', needle: 'Follow the seam', pans: 'Watch the pan' }
/** Metal of the junkers' kind is bent on the anvil too, and packs are wired. */
export const workOf = (r: RecipeId): Work => (r === 'pack' ? 'wiring' : r === 'picks' ? 'anvil' : r === 'mask' || r === 'suit' ? 'needle' : GUILDS[recipeOf(r).guild].work!)

/** The table where things are made, or taken apart, by hand. */
export class Bench extends Scene {
  background = '#1a1411' as const
  assets = allSounds
  work: Handwork
  private result = signal<{ head: string; lines: string[]; items: ItemId[]; good: boolean } | null>(null)
  private hint = signal('')
  /** For keys and gamepads: a hand that moves. */
  private hand = { x: 0, y: 0, shown: false, down: false }
  private pointer: number | null = null
  private name: string
  constructor(private job: { recipe: RecipeId } | { scrap: ItemId }, private home: () => void) {
    super()
    const s = life(), easy = settings.peek().easy
    const tools = (hard: number): Tools => ({ hard: hard * (easy ? 0.35 : 1), dice: Math.random, sound: (name, volume = 1, rate = 1) => sound(this.audio, name, { volume, rate }) })
    if ('scrap' in job) {
      this.name = nameOf(job.scrap)
      this.work = new Dismantling(tools(Math.max(0.1, 0.6 - levelOf(s, 'junkers') * 0.1)), job.scrap, ITEMS[job.scrap].parts!)
      return
    }
    const r = job.recipe, t = tools(hardness(s, r)), kind = workOf(r)
    this.name = nameOf(recipeOf(r).makes, recipeOf(r).n)
    this.work = kind === 'wiring' ? new Wiring(t) : kind === 'still' ? new Still(t) : kind === 'scale' ? new Scale(t) : kind === 'anvil' ? new Anvil(t) : kind === 'needle' ? new Needle(t)
      : new Pans(t, needsOf(r).map(([id]) => id).filter((id) => ITEMS[id].tags.includes('food') || id === 'herbs'))
  }
  private get tall() { return this.camera.height > this.camera.width * 0.95 }
  frame() {
    const { camera } = this
    camera.x = 0; camera.y = 0
    // The words stand above it, or beside it on a wide screen.
    camera.fit(430, 440, this.tall ? camera.width : camera.width - 340, this.tall ? camera.height - 215 : camera.height - 20)
    camera.shiftX = this.tall ? 0 : 160 / camera.width
    camera.shiftY = this.tall ? 104 / camera.height : 0
  }
  pointerDown(p: Pointer) { if (this.pointer !== null || this.result.peek()) return; this.pointer = p.id; this.hand.shown = false; this.work.down(p.x, p.y) }
  pointerMove(p: Pointer) { if (p.id === this.pointer) this.work.move(p.x, p.y) }
  pointerUp(p: Pointer) { if (p.id === this.pointer) { this.pointer = null; this.work.up(p.x, p.y) } }
  actions = { left: ['ArrowLeft', 'KeyA', 'StickLeft', 'PadLeft'], right: ['ArrowRight', 'KeyD', 'StickRight', 'PadRight'], up: ['ArrowUp', 'KeyW', 'StickUp', 'PadUp'], down: ['ArrowDown', 'KeyS', 'StickDown', 'PadDown'], press: ['Space', 'PadA'] }
  step(dt: number) {
    const { input, hand, work } = this
    if (this.result.peek()) return
    const x = input.axis('left', 'right'), y = input.axis('up', 'down'), press = input.down('press')
    if (x || y || press) hand.shown = true
    if (hand.shown) {
      hand.x = Math.max(-190, Math.min(190, hand.x + x * dt * 190)); hand.y = Math.max(-190, Math.min(190, hand.y + y * dt * 190))
      if (press && !hand.down) work.down(hand.x, hand.y)
      else if (!press && hand.down) work.up(hand.x, hand.y)
      else if (press && (x || y)) work.move(hand.x, hand.y)
      hand.down = press
    }
    work.step(dt)
    this.hint.value = work.hint()
    if (work.score !== null) this.finish(work.score)
  }
  private finish(score: number) {
    const s = life()
    if ('scrap' in this.job) {
      const out = scrap(s, this.job.scrap, this.work.whole ?? [])
      const sums = new Map<ItemId, number>(); for (const id of out) sums.set(id, (sums.get(id) ?? 0) + 1)
      this.result.value = { head: out.length ? 'That was inside' : 'Nothing but dust', lines: [[...sums].map(([id, n]) => count(id, n)).join(', ') || 'Every part broke.'], items: [...sums.keys()], good: score > 0.5 }
    } else {
      const { recipe } = this.job, r = recipeOf(recipe), before = levelOf(s, r.guild), out = make(s, recipe, score), after = levelOf(s, r.guild)
      this.result.value = {
        head: !out ? 'Ruined' : score >= 0.85 ? 'Fine work' : score >= 0.5 ? 'Good work' : 'It will do',
        lines: [
          out ? `${count(out.id, out.n)}${out.q === 1 ? '' : `, ${QUALITY[out.q]}`}. ${Math.round(score * 100)} out of 100.` : `${Math.round(score * 100)} out of 100. What went into it is gone.`,
          ...(out?.tomorrow ? [`It stays in the ${WORKS[r.on!].name.toLowerCase()} until tomorrow.`] : []),
          ...(after > before ? [`${GUILDS[r.guild].trade}: level ${after}!`] : []),
        ].map((l) => l.replace(/^./, (c) => c.toUpperCase())),
        items: out ? [out.id] : [], good: out !== null && score >= 0.5,
      }
    }
    sound(this.audio, this.result.peek()!.good ? 'good' : 'bad')
    keep()
  }
  keyDown(code: string) { if ((code === 'Escape' || code === 'PadB') && !this.result.peek()) this.home() }
  draw(g: Pen) {
    const time = this.steps / this.stepRate, b = this.camera.bounds
    g.rect((b.left + b.right) / 2, (b.top + b.bottom) / 2, b.right - b.left + 2, b.bottom - b.top + 2, '#5a3f2b', { shader: wood })
    for (let y = Math.floor(b.top / 130) * 130; y < b.bottom; y += 130) g.rect((b.left + b.right) / 2, y, b.right - b.left, 4, '#1a120d')
    g.blend('add', (g) => g.rect(0, -40, 760, 700, '#ffb85a3c', { shader: pool }))
    this.work.draw(g, time)
    const { hand } = this
    if (hand.shown) { g.circle(hand.x, hand.y, hand.down ? 9 : 13, '#120d0a'); g.circle(hand.x, hand.y, hand.down ? 6 : 10, '#fff3c4aa') }
  }
  ui(): Child {
    const words = () => [
      column({ gap: 3 }, [text('scrap' in this.job ? `Taking apart: ${this.name}` : `Making: ${this.name}`, small), text(WORK_NAMES['scrap' in this.job ? 'dismantling' : workOf(this.job.recipe)], title)]),
      text(() => this.hint.value, { size: 17, lineHeight: 1.4, minHeight: 48 }),
    ]
    const narrow = live(() => this.tall)
    return swap(() => narrow.value, (tall) => stack({ width: 'grow', height: 'grow' }, [
      column({ width: tall ? 'grow' : 320, height: 'grow', place: 'bottom-right', padding: 14, justify: 'end' }, column([panel, { width: 'grow', gap: 10 }], [
        ...words(),
        when(() => !this.result.value, () => row({ gap: 8 }, button([choice, { width: 'fit', padding: [8, 12], size: 15 }], this.home, 'Leave it for later'))),
      ])),
      when(() => this.result.value, () => {
        const { head, lines, items } = this.result.peek()!
        return column({ width: 'grow', height: 'grow', align: 'center', justify: 'center', padding: 16, fill: '#120d0aa0' }, column([panel, { width: 'grow', maxWidth: 380, align: 'center' }], [
          items.length > 0 && row({ gap: 6 }, items.map((id) => picture(id, items.length > 3 ? 58 : 84))),
          text(head, [title, { size: 30, color: PAPER }]),
          ...lines.map((l) => text(l, { size: 17, textAlign: 'center', lineHeight: 1.4 })),
          button([choice, strong], this.home, 'Go on').autoFocus(),
        ]))
      }),
    ]))
  }
}
