// What happens around a game: the splash, and the time while nobody looks.
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Crash } from '../packages/glyde/src/crash'
import { launch, type Game } from '../packages/glyde/src/game'
import { platform, setPlatform, type HostEvents } from '../packages/glyde/src/platform'
import { Scene } from '../packages/glyde/src/scene'
import { flush } from '../packages/glyde/src/core/signal'
import { synth } from '../packages/glyde/src/sound/sound'
import { fade } from '../packages/glyde/src/transition'
import { text } from '../packages/glyde/src/ui/node'
import { isMarked, web } from '../packages/glyde/src/mark'
import { web as nativeWeb } from '../packages/glyde/src/native/web'
import { build } from '../packages/glyde/src/tool/build'

let events: HostEvents
let held: boolean[] = []
let drawn = 0
let wanted = false
let extra: object = {}
const old = { now: performance.now, date: Date.now }
let clock = 0
let before: unknown

beforeEach(() => {
  before = platform(true)
  held = []; drawn = 0; wanted = false; extra = {}; clock = 1000
  performance.now = () => clock
  Date.now = () => 1e12 + clock
  setPlatform({ ...(before as object), host: (_: unknown, e: HostEvents) => {
    events = e
    return {
      width: 100, height: 100, dpr: 1, pixelWidth: 100, pixelHeight: 100, sound: { setVolume() {} }, inputs: () => {}, splash: null,
      renderer: { ok: true, maxSize: 4096, atlas: {}, draw() { drawn++ } },
      open: async () => {}, resize() {}, listen() {}, close() {}, sync() {}, requestFrame() { wanted = true }, hold(h: boolean) { held.push(h) }, ...extra,
    }
  } } as never)
})
afterEach(() => { performance.now = old.now; Date.now = old.date; setPlatform(before as never) })

class Level extends Scene {
  log: (string | number)[] = []
  step() {}
  away() { this.log.push('away') }
  back(missed: number) { this.log.push(+missed.toFixed(1)) }
}
class Online extends Level { pauseWhen = 'never' as const }
class Careful extends Level { pauseWhen = 'unfocused' as const }

const start = async (first: new () => Level): Promise<Game & { scene: Level }> => {
  const game = await launch(class { main(g: Game) { g.go(first) } })
  frames(2)
  return game as never
}
const frames = (count: number, ms = 1000 / 60) => {
  for (let i = 0; i < count; i++) { clock += ms; if (wanted) { wanted = false; events.frame(clock) } }
}

describe('while the player is away', () => {
  test('the game stands still, is silent, and hears how long it was', async () => {
    const { scene } = await start(Level)
    events.watched(false, false)
    expect([scene.log, held.at(-1)]).toEqual([['away'], true])
    const { steps } = scene
    const before = drawn
    frames(20, 500)
    expect([scene.steps, drawn]).toEqual([steps, before])
    events.watched(true, true)
    expect([scene.log, held.at(-1)]).toEqual([['away', 10], false])
    frames(61)
    expect(Math.abs(scene.steps - steps - 120)).toBeLessThanOrEqual(2)
  })
  test('another window in front changes nothing, unless the scene says so', async () => {
    const a = await start(Level)
    events.watched(true, false)
    const { steps } = a.scene
    frames(30)
    expect(a.scene.steps).toBeGreaterThan(steps + 50)
    expect(a.scene.log).toEqual([])

    const b = (await start(Careful))
    events.watched(true, false)
    const still = b.scene.steps, before = drawn
    wanted = true
    frames(30)
    expect(b.scene.steps).toBe(still)
    expect(drawn).toBeGreaterThan(before) // still there to look at
    events.watched(true, true)
    frames(30)
    expect(b.scene.steps).toBeGreaterThan(still + 50)
    expect(b.scene.log).toEqual(['away', 0.5])
  })
  test('a scene that never pauses keeps the time, without drawing', async () => {
    const { scene } = await start(Online)
    const { steps } = scene
    const from = clock
    events.watched(false, false)
    expect(held.at(-1)).toBe(false)
    const before = drawn
    // Uneven, as browsers do it: one long gap too.
    frames(40, 50); frames(3, 1000); frames(1, 20_000)
    expect(drawn).toBe(before)
    events.watched(true, true)
    frames(60)
    expect(Math.abs(scene.steps - steps - (clock - from) / 1000 * 120)).toBeLessThanOrEqual(2)
    expect(scene.log).toEqual(['away', 0])
  })
  test('but gives up on more than a minute, and says so', async () => {
    const { scene } = await start(Online)
    const { steps } = scene
    events.watched(false, false)
    // The page was frozen: nothing came through in ten minutes.
    clock += 600_000
    events.watched(true, true)
    frames(5)
    expect(scene.log).toEqual(['away', 540])
    expect(scene.steps - steps).toBeLessThan(61 * 120)
    expect(scene.steps - steps).toBeGreaterThan(59 * 120)
  })
  test('time in a pause menu is not made up for', async () => {
    const { scene } = await start(Online)
    scene.paused.value = true
    frames(200, 500)
    const { steps } = scene
    scene.paused.value = false
    frames(30)
    expect(scene.steps - steps).toBeLessThan(65)
  })
  test('the scene on screen decides', async () => {
    const game = await start(Online)
    await game.go(Careful)
    events.watched(true, false)
    expect(held.at(-1)).toBe(true)
    await game.go(Online)
    expect(held.at(-1)).toBe(false)
  })
})

describe('splash', () => {
  test('the first scene waits for it, the next ones do not', async () => {
    let seen!: () => void
    let left = 0
    extra = { splash: { played: () => new Promise<void>((r) => { seen = r }), leave: () => { left++ } } }
    let entered = false
    class First extends Level { enter() { entered = true } }
    const going = start(First)
    await Bun.sleep(5)
    expect(entered).toBe(false)
    seen()
    const game = await going
    expect([entered, left]).toEqual([true, 1])
    await game.go(Level)
    frames(3)
    expect(left).toBe(1)
  })
  const intro = async (Intro: new () => Scene, main: (g: Game) => unknown, more: object = {}) => {
    let game!: Game
    extra = { ...extra, listen() {} }
    const done = launch(class { splash() { return Intro } main(g: Game) { game = g; return main(g) as void } failed = undefined; constructor() { Object.assign(this, more) } } as never)
    done.catch(() => {})
    await Bun.sleep(2)
    return { game: game as Game & { scene: Level }, done }
  }
  class Intro extends Scene {
    enter() { this.play(this.show()) }
    *show() { yield 1 }
  }
  test('can be a scene, which is over when its scripts are, and the game is loaded', async () => {
    let loaded!: () => void
    class Heavy extends Level { assets = [{ load: () => new Promise<void>((r) => { loaded = r }) }] as never }
    const { game, done } = await intro(Intro, (g) => { g.go(Heavy) })
    expect(game.scene).toBeInstanceOf(Intro)
    frames(90); await Bun.sleep(1)
    expect(game.scene).toBeInstanceOf(Intro)
    loaded(); await done
    expect(game.scene).toBeInstanceOf(Heavy)

    const quick = await intro(Intro, (g) => { g.go(Level) })
    frames(30); await Bun.sleep(1)
    expect(quick.game.scene).toBeInstanceOf(Intro)
    frames(40); await quick.done
    expect(quick.game.scene).toBeInstanceOf(Level)
  })
  test('a key skips that scene, and an edit of the code does too', async () => {
    const { game, done } = await intro(Intro, (g) => { g.go(Level) })
    events.key('Enter', true)
    await done
    expect(game.scene).toBeInstanceOf(Level)
    extra = { again: true }
    expect((await intro(Intro, (g) => { g.go(Level) })).game.scene).toBeInstanceOf(Level)
  })
  test('a mistake in `main` shows instead of an endless intro', async () => {
    const error = console.error
    console.error = () => {}
    try {
      const { game, done } = await intro(Intro, () => { throw new Error('mine') })
      await done
      expect(game.scene).toBeInstanceOf(Crash)
      const nothing = await intro(Intro, () => {})
      await nothing.done
      expect(nothing.game.scene).toBeInstanceOf(Crash)
    } finally { console.error = error }
  })
  test('is in the page before any script, in the chosen color, or not at all', async () => {
    const game = await mkdtemp(join(tmpdir(), 'glyde-'))
    const page = async (line: string) => {
      await writeFile(join(game, 'src/main.ts'), `import { Scene, type Game, type Window } from 'glyde'\nexport default class Main implements Window {\n  ${line}\n  main(game: Game) { game.go(Scene) }\n}\n`)
      return (await build({ root: game, target: 'web' })).files.get('index.html')!.text()
    }
    try {
      await mkdir(join(game, 'src'))
      const usual = await page('')
      expect(usual.indexOf('id="glyde-splash"')).toBeGreaterThan(0)
      expect(usual.indexOf('id="glyde-splash"')).toBeLessThan(usual.indexOf('<script'))
      const light = await page("splash() { return '#ffe08a' }")
      expect(light).toContain('background: #ffe08a; color: #14161f')
      expect(await page('splash(): string { const parts: string[] = ["10", "1a", "6b"]; return "#" + parts.join("") }')).toContain('background: #101a6b')
      expect(await page('splash() { return false }')).not.toContain('glyde-splash')
      await expect(page('splash() { return Scene.name }')).rejects.toThrow('use nothing from outside')
      await expect(page("splash() { return 'blue' }")).rejects.toThrow('has to return a color')
      for (const none of ['return', 'return;', '']) expect(await page(`splash() { ${none} }`)).not.toContain('glyde-splash')
      await expect(page("splash = '#ffe08a'")).rejects.toThrow('has to be a method')
    } finally { await rm(game, { recursive: true }) }
  })
  test('a scene with `@web` is in the page, and others start with the usual splash', async () => {
    const game = await mkdtemp(join(tmpdir(), 'glyde-'))
    const made = async (classes: string) => {
      await writeFile(join(game, 'src/main.ts'), `import { Scene, box, shader, signal, text, type Game, type Window } from 'glyde'\nimport { web } from 'glyde/web'\n${classes}\nexport default class Main implements Window {\n  splash() { return Intro }\n  main(game: Game) { game.go(Scene) }\n}\n`)
      const { files, notes } = await build({ root: game, target: 'web' })
      return { html: await files.get('index.html')!.text(), notes }
    }
    try {
      await mkdir(join(game, 'src'))
      const marked = `class Intro extends Scene {
        background = '#123456' as const
        said = signal('before')
        enter() { this.said.value = '<b>&' }
        @web ui() { return text(this.said, { size: 30 }) }
      }`
      const { html, notes } = await made(marked)
      expect(html).toContain('html { background: #123456; }')
      // As it looks when the scene starts, so after `enter`.
      expect(html).toContain('>&#60;b&#62;&#38;</div>')
      expect(html.indexOf('data-web')).toBeLessThan(html.indexOf('<script'))
      expect(html).not.toContain('@keyframes')
      expect(notes).toMatch(/^splash [\d.]+ kB in the page$/)

      // The build for Windows has the scene, and nothing of the browser. It would refuse to build otherwise.
      expect((await build({ root: game, target: 'native' })).files.has('game.js')).toBe(true)

      const own = await made(marked.replace('@web ', "@web((scene: Intro) => text(['In a browser ', scene.said.value].join('')))\n"))
      expect(own.html).toContain('>In a browser &#60;b&#62;&#38;</div>')

      const usual = await made(marked.replace('@web ', ''))
      expect(usual.html).not.toContain('data-web')
      expect(usual.html).toContain('@keyframes glyde-roll')
      expect(usual.html).toContain('html { background: #123456; }')
      expect(usual.notes).toBe('')
      // It is about this one method, not about the name.
      const other = await made(`class First extends Scene { @web ui() { return text('First') } }\nclass Intro extends First { ui() { return text('Second') } }`)
      expect(other.html).toContain('@keyframes glyde-roll')

      const shaded = await made(`const glow = shader((p) => p.x > 0.5 ? '#fff' : '#000')\nclass Intro extends Scene { @web ui() { return box({ fill: glow, width: 9, height: 9 }) } }`)
      expect(shaded.notes).toContain('without boxes with a shader')
      // It cannot run here. The game still works, and the build says why.
      const broken = await made(`${marked}\nconsole.log(document.body)`)
      expect(broken.html).toContain('@keyframes glyde-roll')
      expect(broken.notes).toMatch(/cannot run while building: .*document/)
    } finally { await rm(game, { recursive: true }) }
  })
  test('`@web` only goes on ui()', () => {
    expect(() => { class Wrong extends Scene { @web other() { return null } } return Wrong }).toThrow('@web goes on ui()')
  })
  test('`@web(page)` replaces ui() in browsers only', () => {
    const page = (scene: { name: string }) => text(`page ${scene.name}`)
    class InBrowser extends Scene { name = 'one'; @web(page) ui() { return text('native') } }
    class OnWindows extends Scene { name = 'two'; @nativeWeb(page) ui() { return text('native') } }
    class Plain extends Scene { @nativeWeb ui() { return text('plain') } }
    const said = (s: Scene) => (s.ui() as ReturnType<typeof text>).text
    expect([new InBrowser(), new OnWindows(), new Plain()].map(said)).toEqual(['page one', 'native', 'plain'])
    expect(isMarked(new InBrowser().ui)).toBe(true)
    // @ts-expect-error: the function is for a scene with a name
    class Other extends Scene { @web(page) ui() { return text('') } }
    void Other
    expect(() => { class Wrong extends Scene { name = ''; @web(page) other() { return null } } return Wrong }).toThrow('@web goes on ui()')
  })
  test('a scene waits for the usual splash of the page', async () => {
    let seen!: () => void
    extra = { splash: { played: () => new Promise<void>((r) => { seen = r }), leave() {} } }
    let loading = false
    class Next extends Level { assets = [{ load: async () => { loading = true } }] as never }
    const { game, done } = await intro(Intro, (g) => { g.go(Next) })
    expect(game.scene).toBeUndefined()
    // But the game does not wait with its own files.
    expect(loading).toBe(true)
    seen(); await Bun.sleep(1)
    expect(game.scene).toBeInstanceOf(Intro)
    events.key('Enter', true)
    await done
    expect(game.scene).toBeInstanceOf(Level)
  })
})

describe('transitions', () => {
  class Next extends Level {}
  const closing = fade({ seconds: 0.4 })
  test('the old scene goes on until it is covered, without its player', async () => {
    const game = await start(Level)
    const old = game.scene
    const done = game.go(Next, closing)
    frames(6)
    await Bun.sleep(1)
    expect(game.scene).toBe(old)
    const { steps } = old
    let pressed = 0
    old.keyDown = () => { pressed++ }
    events.key('Space', true)
    expect([pressed, game.input.down('Space')]).toEqual([0, false])
    frames(3)
    expect(old.steps).toBeGreaterThan(steps)
    frames(6)
    await done
    expect(game.scene).toBeInstanceOf(Next)
    // The new one listens while it opens.
    events.key('Enter', true)
    expect(game.input.down('Enter')).toBe(true)
  })
  test('a scene that cannot load opens the old one again', async () => {
    const game = await start(Level)
    class Broken extends Level { assets = [{ load: async () => { throw new Error('no file') } }] as never }
    const done = game.go(Broken, closing)
    await expect(done).rejects.toThrow('no file')
    frames(30)
    events.key('Space', true)
    expect(game.input.down('Space')).toBe(true)
  })
  test('the last wish counts, with or without a transition', async () => {
    const game = await start(Level)
    class Third extends Level {}
    const a = game.go(Next, closing)
    frames(4)
    const b = game.go(Third, closing)
    frames(20)
    await Promise.all([a, b])
    expect(game.scene).toBeInstanceOf(Third)
    const c = game.go(Next, closing), d = game.go(Level)
    await d
    expect(game.scene.constructor).toBe(Level)
    frames(20)
    await c
    expect(game.scene.constructor).toBe(Level)
    events.key('Space', true)
    expect(game.input.down('Space')).toBe(true)
  })
  test('the game rests again when it is open', async () => {
    class Still extends Scene {}
    const game = await start(Still as never)
    frames(5)
    expect(wanted).toBe(false)
    const done = game.go(Still, closing)
    frames(20)
    await done
    frames(40)
    expect(wanted).toBe(false)
  })
})

describe('controls', () => {
  test('fullscreen follows the game and the player', async () => {
    const asked: boolean[] = []
    extra = { canFullscreen: true, setFullscreen: (on: boolean) => { asked.push(on) } }
    const game = await start(Level)
    expect([game.canFullscreen, game.fullscreen.value]).toEqual([true, false])
    game.fullscreen.value = true
    flush()
    expect(asked.at(-1)).toBe(true)
    events.fullscreen(false)
    flush()
    expect([asked.at(-1), game.fullscreen.value]).toEqual([false, false])
  })
  test('only the gamepad that is used shakes', async () => {
    const shaken: unknown[][] = []
    extra = { rumble: (...a: unknown[]) => { shaken.push(a) } }
    const { scene } = await start(Level)
    scene.input.rumble(1, 0.2)
    events.pad('PadA', 1)
    scene.input.rumble(3, 0.2)
    events.key('Space', true)
    scene.input.rumble(1)
    expect(shaken).toEqual([[1, 0.2, null]])
    new Level().input.rumble(1)
  })
  test('the camera hears', async () => {
    const played: { volume: number; pan: number }[] = []
    const voice = { done: false, setVolume: (v: number) => { played.push({ volume: v, pan: 9 }) }, setPan() {}, setRate() {}, stop() {} }
    extra = { sound: { setVolume() {}, play: (_: unknown, o: { volume: number; pan: number }) => { played.push(o); return voice } } }
    const { scene } = await start(Level)
    const s = synth(0.1, () => 0)
    await s.load()
    scene.audio.play(s, { at: { x: 0, y: 0 }, reach: 100 })
    expect(played[0]).toMatchObject({ volume: 1, pan: 0 })
    scene.camera.x = 50
    frames(3)
    expect(played.at(-1)!.volume).toBe(0.25)
  })
})
