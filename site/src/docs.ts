// The documentation is a glyde game. The article is its UI, and beside it runs
// a second scene: the demo of the page.

import {
  box, button, column, each, heading, input, link, live, row, Scene, signal, stack, swap, text, when, type Child, type Pointer, type SceneSource, type StyleValue,
} from 'glyde'
import { code, field, here, navLink, onStage, quiet, sheet, small, STAGE, turn, MONO, ink } from './look'
import { groups, pages, type Page } from './pages'
import { highlight, prose } from './highlight'

const find = (): Page => pages.find((p) => p.id === location.hash.slice(1)) ?? pages[0]

export class Docs extends Scene {
  background = STAGE
  page = signal(find())
  demo = signal<Scene | null>(null)
  menu = signal(false)
  search = signal('')
  /** The hole in the UI that shows the world. */
  hole = box({ width: 'grow', height: 'grow' })
  private stop = new AbortController()

  enter() {
    this.paused.value = matchMedia('(prefers-reduced-motion: reduce)').matches
    addEventListener('hashchange', () => this.open(find()), { signal: this.stop.signal })
    this.open(this.page.value)
  }
  exit() { this.stop.abort() }

  private open(page: Page) {
    this.page.value = page
    this.menu.value = false
    document.title = page === pages[0] ? 'glyde documentation' : `${page.title} · glyde`
    void this.run(page.demo)
  }

  async run(demo: SceneSource) {
    const next = this.game.make(demo)
    const page = this.page.peek()
    await Promise.all(next.assets.map((a) => a.load()))
    if (this.page.peek() !== page) return // left in the meantime
    const old = this.demo.peek()
    if (old) this.game.end(old)
    this.audio.endScene()
    // It shares what there is only one of.
    this.game.cursor = 'default'
    next.game = this.game
    // Its own camera, because a demo may have set it up or kept it while it was made.
    next.camera.width = this.camera.width
    next.camera.height = this.camera.height
    this.camera = next.camera
    next.input = this.input
    next.audio = this.audio
    this.audio.ear = next.camera
    next.enter()
    this.demo.value = next
    // Something to look at, even while paused.
    next.tick()
    this.game?.wake()
  }

  // Everything about the world is the demo's business.
  override tick() {
    const demo = this.demo.peek()
    if (demo) demo.tick()
    else this.input.endStep(1 / this.stepRate)
    this.steps++
  }
  override get animated() { return !this.paused.peek() }
  override paint(...args: Parameters<Scene['paint']>) {
    // Put the middle of the demo's world in the middle of the hole.
    const { camera, hole } = this
    const [width, height] = hole.size
    camera.fit(400, 300, width, height)
    camera.x = (camera.width / 2 - hole.pos[0] - width / 2) / camera.zoom
    camera.y = (camera.height / 2 - hole.pos[1] - height / 2) / camera.zoom
    // Tilted, that is a distance in the picture. A land is seen from its middle.
    const { view, land } = this.demo.peek() ?? {}
    if (view) {
      const off = view.unproject(camera.x, camera.y)
      camera.x = off.x + (land ? land.columns * land.tile / 2 : 0)
      camera.y = off.y + (land ? land.rows * land.tile / 2 : 0)
    }
    return this.demo.peek()?.paint(...args) ?? true
  }
  pointerDown(p: Pointer) { this.demo.peek()?.pointerDown(p) }
  pointerMove(p: Pointer) { this.demo.peek()?.pointerMove(p) }
  pointerUp(p: Pointer) { this.demo.peek()?.pointerUp(p) }
  wheel(p: Pointer, dy: number) { this.demo.peek()?.wheel(p, dy) }
  frame(dt: number) { this.demo.peek()?.frame(dt) }

  ui() {
    const size = live(() => (this.camera.width < 760 ? 'phone' : this.camera.width < 1120 ? 'middle' : 'wide'))
    // A width that long lines of the article cannot push against.
    const side = (share: number) => { const w = live(() => Math.round(this.camera.width * share)); return () => ({ width: w.value, height: 'grow' as const }) }
    return swap(() => size.value, (size) => {
      if (size === 'wide') {
        return row({ width: 'grow', height: 'grow' }, [
          column([sheet, { width: 236, height: 'grow' }], [Brand(), Contents(this)]),
          box({ width: 1, height: 'grow', fill: '#dfe2ea' }),
          Article(this, [26, 32, 60, 32]),
          Stage(this, side(0.33)),
        ])
      }
      const parts = [Article(this, size === 'phone' ? [20, 18, 48, 18] : [24, 32, 56, 32]), Stage(this, size === 'phone' ? { width: 'grow', height: 260 } : side(0.4))]
      return column({ width: 'grow', height: 'grow' }, [
        row([sheet, { width: 'grow', align: 'center', justify: 'between', padding: [0, 12, 0, 0] }], [
          Brand(),
          button(small, () => { this.menu.value = !this.menu.value }, () => (this.menu.value ? 'Close' : 'Contents')),
        ]),
        stack({ width: 'grow', height: 'grow' }, [
          size === 'phone' ? column({ width: 'grow', height: 'grow' }, parts.reverse()) : row({ width: 'grow', height: 'grow' }, parts),
          when(() => this.menu.value, () => column([sheet, { width: 'grow', height: 'grow' }], Contents(this))),
        ]),
      ])
    })
  }
}

const Brand = () =>
  link({ padding: [14, 20], gap: 10 }, `#${pages[0].id}`, [
    box({ width: 14, height: 14, radius: 3, fill: STAGE }),
    text('glyde', { size: 19, weight: 800, letterSpacing: -0.3, lineHeight: 1.3 }),
  ]).label('glyde, first page')

const Contents = (docs: Docs): Child => {
  const wanted = (p: Page) => {
    const words = docs.search.value.trim().toLowerCase()
    return !words || p.words.includes(words)
  }
  return column({ width: 'grow', height: 'grow', scroll: true, padding: [2, 10, 24, 10], gap: 2 }, [
    box({ width: 'grow', padding: [2, 2, 10, 2] }, input(docs.search, field).placeholder('Search').label('Search the pages')),
    groups.map((g) => when(() => pages.some((p) => p.group === g && wanted(p)), () => [
      heading(2, g, { size: 13, weight: 700, color: ink.quiet, padding: [12, 10, 4, 10], lineHeight: 1.3 }),
      each(() => pages.filter((p) => p.group === g && wanted(p)), (p) => p.id, (p) =>
        link(() => [navLink, docs.page.value === p.value && here], `#${p.value.id}`, p.value.title).current(() => docs.page.value === p.value)),
    ])),
    when(() => !pages.some(wanted), () => text('No page has that.', [quiet, { padding: 10 }])),
  ]).role('navigation').label('Contents')
}

const Article = (docs: Docs, padding: [number, number, number, number]): Child =>
  swap(() => docs.page.value, (page) => {
    const i = pages.indexOf(page)
    const other = (p: Page | undefined, word: string) => p && link(turn, `#${p.id}`, column({ gap: 0 }, [text(word, quiet), text(p.title, { weight: 700, size: 16 })]))
    return column([sheet, { width: 'grow', height: 'grow', scroll: true, padding, align: 'center' }], [
      column({ width: 'grow', maxWidth: 700, gap: 16 }, [
        heading(1, page.headline ?? page.title, { size: 38, weight: 800, lineHeight: 1.12, letterSpacing: -0.8 }),
        text(prose(page.lead), { size: 20, lineHeight: 1.45, color: ink.quiet }).selectable(),
        page.body.map((b) => Block(b)),
        heading(2, 'What is running here', { size: 23, weight: 750, lineHeight: 1.25, padding: [14, 0, 0, 0] }),
        text(prose(page.note), {}).selectable(),
        page.source.map((s) => Code(s)),
        row({ width: 'grow', gap: 12, padding: [16, 0, 0, 0] }, [other(pages[i - 1], 'Before'), other(pages[i + 1], 'Next')]),
      ]),
    ]).role('main')
  })

const Block = (b: Page['body'][number]): Child => {
  if (typeof b === 'string') return text(prose(b), {}).selectable()
  if ('h' in b) return heading(2, b.h, { size: 23, weight: 750, lineHeight: 1.25, padding: [14, 0, 0, 0] })
  if ('code' in b) return Code(b.code)
  if ('links' in b) return column({ width: 'grow', gap: 8 }, b.links.map(([title, href, about]) =>
    link(turn, href, column({ gap: 0 }, [text(title, { weight: 700, size: 16 }), text(about, quiet)]))))
  return column({ width: 'grow', gap: 0 }, b.list.map(([name, about]) =>
    column({ width: 'grow', padding: [9, 0], gap: 1 }, [
      text(name, b.plain ? { weight: 700, lineHeight: 1.5 } : { font: MONO, size: 14.5, weight: 600, color: ink.keyword, lineHeight: 1.5 }).selectable(),
      text(prose(about), { size: 16, lineHeight: 1.5 }).selectable(),
    ])))
}

const Code = (source: string): Child => {
  const copied = signal(false)
  const copy = () => { void navigator.clipboard.writeText(source).then(() => { copied.value = true; setTimeout(() => { copied.value = false }, 1500) }, () => {}) }
  return column(code, [
    text(highlight(source), { width: 'grow', font: MONO, size: 13, lineHeight: 1.6 }).selectable(),
    row({ width: 'grow', justify: 'end' }, button(small, copy, () => (copied.value ? 'Copied' : 'Copy'))),
  ])
}

const Stage = (docs: Docs, size: StyleValue): Child =>
  column(size, [
    stack({ width: 'grow', height: 'grow', color: '#fff' }, [docs.hole, swap(() => docs.demo.value, (d) => d && d.ui())]),
    row({ width: 'grow', padding: [8, 12], gap: 10, align: 'center', justify: 'between' }, [
      text(() => docs.page.value.hint, { size: 14, lineHeight: 1.35, width: 'grow', color: '#fff' }),
      button(onStage, () => { docs.paused.value = !docs.paused.value }, () => (docs.paused.value ? 'Play' : 'Pause')),
      button(onStage, () => void docs.run(docs.page.value.demo), 'Restart'),
    ]),
  ])
