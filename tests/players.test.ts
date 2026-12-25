// Several gamepads, and everything else that reaches a scene from outside.
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { effect, flush, Input, Scene, Sheet, type DroppedFile, type Pointer } from '../packages/glyde/src'
import { launch, type Game } from '../packages/glyde/src/game'
import { Pads } from '../packages/glyde/src/input'
import { platform, setPlatform, type HostEvents } from '../packages/glyde/src/platform'
import { Controls } from '../packages/glyde/src/native/controls'
import { signal } from '../packages/glyde/src/core/signal'
import { box, input as field } from '../packages/glyde/src/ui/node'

const pad = (id: number, axes: number[], ...held: number[]) => ({ id, axes, buttons: Array.from({ length: 17 }, (_, i) => Number(held.includes(i))) })

describe('players', () => {
  const both = () => {
    const input = new Input()
    input.actions = { left: ['KeyA', 'StickLeft'], right: ['KeyD', 'StickRight'], jump: ['Space', 'PadA'] }
    const pads = new Pads((c, v, p) => input.pad(c, v, p), () => false, (n) => input.connected(n))
    return { input, pads }
  }
  test('each gamepad is somebody else, and all together count too', () => {
    const { input, pads } = both()
    pads.update([pad(5, [-1, 0]), pad(9, [0, 0], 0)], 0)
    const [a, b] = [input.player(0), input.player(1)]
    expect([a.axis('left', 'right'), b.axis('left', 'right'), input.axis('left', 'right')]).toEqual([-1, 0, -1])
    expect([a.pressed('jump'), b.pressed('jump'), input.pressed('jump')]).toEqual([false, true, true])
    input.endStep(1 / 120)
    expect([b.pressed('jump'), b.pressed('jump', 0.1), b.down('jump')]).toEqual([false, true, true])
    // Both hold it, and one lets go.
    pads.update([pad(5, [0, 0], 0), pad(9, [0, 0], 0)], 0)
    pads.update([pad(5, [0, 0], 0), pad(9, [0, 0])], 0)
    expect([a.down('jump'), b.down('jump'), input.down('jump')]).toEqual([true, false, true])
    expect(() => a.down('jmp')).toThrow('There is no action `jmp`')
    input.clear()
    expect([a.down('jump'), input.down('jump')]).toEqual([false, false])
  })
  test('one keeps its number when another leaves, and a new one takes the free number', () => {
    const { input, pads } = both()
    const seen: number[][] = []
    effect(() => { seen.push(input.players.map((p) => p.number)) })
    const go = (...ids: number[]) => { pads.update(ids.map((id) => pad(id, [0, 0], 0)), 0); flush() }
    go(5, 9); go(9); go(9, 3); go(9, 3)
    expect(seen).toEqual([[], [0, 1], [1], [0, 1]])
    expect([pads.idOf(0), pads.idOf(1), pads.idOf(2)]).toEqual([3, 9, undefined])
    expect(input.down('jump')).toBe(true)
    go()
    expect([input.down('jump'), input.player(0).there]).toEqual([false, false])
  })
  test('while the player does something else, nothing is held but everyone stays', () => {
    const { input, pads } = both()
    pads.update([pad(1, [1, 0])], 0)
    pads.update([pad(1, [1, 0])], 0, false)
    expect([input.value('right'), input.players.length]).toEqual([0, 1])
  })
  test('the keyboard without gamepads, and shared by two', () => {
    const { input, pads } = both()
    const two = input.with({ left: ['ArrowLeft'], right: ['ArrowRight'] })
    pads.update([pad(1, [1, 0])], 0)
    expect([input.keyboard.value('right'), input.value('right')]).toEqual([0, 1])
    input.press('KeyA'); input.press('ArrowRight')
    expect([input.keyboard.axis('left', 'right'), two.axis('left', 'right')]).toEqual([-1, 1])
    expect(() => two.down('jump')).toThrow('There is no action')
  })
  test('only one shakes', () => {
    const { input } = both(), got: unknown[] = []
    input.shaker = (...a) => { got.push(a) }
    input.player(1).rumble(2, 0.3)
    input.rumble(0.5)
    expect(got).toEqual([[1, 0.3, 1], [0.5, 0.15, null]])
  })
})

describe('what a scene hears', () => {
  let events: HostEvents, before: unknown
  const calls: unknown[] = []
  beforeEach(() => {
    before = platform(true)
    calls.length = 0
    setPlatform({ ...(before as object), host: (_: unknown, e: HostEvents) => {
      events = e
      return {
        width: 100, height: 100, dpr: 1, pixelWidth: 100, pixelHeight: 100, sound: { setVolume() {} }, inputs: () => {}, splash: null,
        renderer: { ok: true, maxSize: 4096, atlas: {}, draw() {} },
        open: async () => {}, resize() {}, listen() {}, close() {}, sync() {}, requestFrame() {}, setCursor: (c: unknown) => { calls.push(c) },
        lock: async (on: boolean) => { events.locked(on); return on },
      }
    } } as never)
  })
  afterEach(() => { setPlatform(before as never) })
  const start = async <T extends Scene>(first: new () => T): Promise<Game & { scene: T }> => {
    return await launch(class { main(g: Game) { g.go(first) } }) as never
  }
  class Hears extends Scene {
    got: unknown[] = []
    override pointerMove(p: Pointer) { this.got.push([p.x, p.y, p.dx, p.dy]) }
    override wheel(p: Pointer, dy: number) { this.got.push(['wheel', p.x, dy]) }
    override typed(text: string) { this.got.push(text) }
    override dropped(files: DroppedFile[], p: Pointer) { this.got.push([files[0].name, p.x]) }
    override keyDown(code: string, player?: number) { this.got.push([code, player]) }
  }
  test('movement in world units, also while the mouse is locked', async () => {
    const game = await start(Hears)
    game.scene.camera.zoom = 2
    events.pointer('move', 1, 50, 50, -1)
    events.pointer('move', 1, 60, 46, -1)
    expect(await game.lockPointer()).toBe(true)
    expect(game.pointerLocked.value).toBe(true)
    events.pointer('move', 1, 60, 46, -1, { dx: 8, dy: 0 })
    expect(game.scene.got).toEqual([[0, 0, 0, 0], [5, -2, 5, -2], [5, -2, 4, 0]])
    game.unlockPointer()
    expect(game.pointerLocked.value).toBe(false)
  })
  test('the wheel, letters, files, and which gamepad', async () => {
    const game = await start(Hears)
    expect(events.wheel(60, 50, 0, 100)).toBe(true)
    events.typed('é')
    expect(events.takesFiles()).toBe(true)
    events.dropped([{ name: 'a.png' } as DroppedFile], 50, 50)
    events.pad('PadA', 1, 1)
    events.pad('PadA', 1, 0)
    events.key('KeyA', true)
    expect(game.scene.got).toEqual([['wheel', 10, 100], 'é', ['a.png', 0], ['PadA', 1], ['PadA', 0], ['KeyA', undefined]])
  })
  test('fields of a scene can already ask for players', async () => {
    class Two extends Scene { actions = { go: ['KeyG', 'PadB'] }; other = this.input.with({ go: ['KeyH'] }); first = this.input.player(0) }
    const { scene } = await start(Two)
    events.key('KeyH', true)
    events.pad('PadB', 1, 0)
    expect([scene.other.down('go'), scene.first.down('go'), scene.input.keyboard.down('go')]).toEqual([true, true, false])
  })
  test('a scene that does not care leaves the wheel to the page', async () => {
    await start(Scene)
    expect([events.wheel(0, 0, 0, 100), events.takesFiles()]).toEqual([false, false])
  })
  test('a cursor lasts as long as its scene, and can be a frame', async () => {
    class Aim extends Scene { override enter() { this.game.cursor = 'crosshair' } }
    const game = await start(Aim)
    game.cursor = 'crosshair'
    const sheet = Sheet.empty(4, 2, { frameWidth: 2, frameHeight: 2 })
    sheet.setPixel(3, 1, '#ff0000')
    game.cursor = { sheet, frame: 1, x: 1 }
    expect(calls[0]).toBe('crosshair')
    expect(calls[1]).toMatchObject({ width: 2, height: 2, x: 1, y: 0 })
    expect([...(calls[1] as { pixels: Uint8ClampedArray }).pixels.subarray(12)]).toEqual([255, 0, 0, 255])
    await game.go(Scene)
    expect([calls.length, calls[2]]).toEqual([3, 'default'])
    expect(() => { game.cursor = { sheet: Sheet.empty(200, 2) } }).toThrow('128 pixels')
  })
})

test('on Windows, letters go to an input first, and pasted text loses its lines', () => {
  const value = signal('ab'), node = field(value), controls = new Controls(() => {})
  controls.sync(box({}, node))
  expect(controls.type('x')).toBe(false)
  controls.setFocus(node)
  expect([controls.type('one\r\ntwo'), controls.type('\x16'), value.value]).toEqual([true, true, 'abonetwo'])
})
