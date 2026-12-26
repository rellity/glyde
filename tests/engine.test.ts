import { beforeAll, describe, expect, test } from 'bun:test'
import { deflateSync } from 'node:zlib'
import {
  Audio, box, button, checkbox, color, column, dialog, dropdown, flush, Group, heading, input, placeOf, Rect, row, Scene, signal, simulate, slider, span, stack, synth, tabs, text, tween, type UINode,
} from '../packages/glyde/src'
import { Quads, STRIDE } from '../packages/glyde/src/gpu/quads'
import { Controls } from '../packages/glyde/src/ui/controls'
import type { Button } from '../packages/glyde/src/ui/node'
import { readPng } from '../packages/glyde/src/native/png'
import { Mixer } from '../packages/glyde/src/sound/mixer'
import { readWav } from '../packages/glyde/src/sound/wav'
import { HtmlWriter } from '../packages/glyde/src/tool/html'
import { build } from '../packages/glyde/src/tool/build'
import { layout } from '../packages/glyde/src/ui/layout'
import { setMeasurer } from '../packages/glyde/src/ui/text'

beforeAll(() => setMeasurer({ width: (t) => t.length * 10, baseline: () => 18 }))

describe('things in things', () => {
  test('a child moves, turns and grows with its parent', () => {
    const ship = new Group({ x: 100, y: 50, rotation: Math.PI / 2, scale: 2 })
    const gun = ship.add(new Group({ x: 10 })), tip = gun.add(new Group({ x: 5, scale: 3 }))
    const at = placeOf(tip)
    expect(at.x).toBeCloseTo(100)
    expect(at.y).toBeCloseTo(80)
    expect(at.rotation).toBeCloseTo(Math.PI / 2)
    expect(at.scale).toBeCloseTo(6)
  })
  test('nothing can be inside itself', () => {
    const a = new Group(), b = a.add(new Group()), c = b.add(new Group())
    expect(() => c.add(a)).toThrow()
    expect(() => a.add(a)).toThrow()
    expect(a.parent).toBeNull()
  })
  test('what is higher is drawn later, counted from the parent, and then what came later', () => {
    class S extends Scene {
      a = this.add(new Rect(1, 1)); low = this.add(new Rect(2, 2, '#fff', { z: -1 }))
      b = this.add(new Rect(3, 3, '#fff', { z: 2 })); in = this.b.add(new Rect(4, 4, '#fff', { z: -3 }))
      c = this.add(new Rect(5, 5))
    }
    const q = new Quads()
    new S().paint(q, 1)
    expect(Array.from({ length: q.count }, (_, i) => q.floats[i * STRIDE + 2] * 2)).toEqual([2, 4, 1, 5, 3])
  })
  test('children are drawn between two steps where their parent is, but never on the way to a new one', () => {
    class S extends Scene {
      mover = this.add(new Group())
      kid = this.mover.add(new Rect(2, 2, '#fff', { x: 5 }))
      far = this.add(new Group({ x: 60 }))
      step() { this.mover.x += 10 }
    }
    const s = new S()
    const x = (blend: number) => { const q = new Quads(); s.paint(q, blend); return q.floats[0] }
    simulate(s, 2 / s.stepRate)
    expect(x(1)).toBeCloseTo(25)
    expect(x(0.5)).toBeCloseTo(20)
    s.far.add(s.kid)
    expect(x(0.5)).toBeCloseTo(65)
    expect(STRIDE).toBe(21)
  })
  test('the overlay stays with the camera', () => {
    class S extends Scene {}
    const s = new S()
    s.overlay.add(new Rect(2, 2, '#fff', { x: 3 }))
    s.camera.x = 400; s.camera.y = -70
    const q = new Quads()
    s.paint(q, 1)
    expect([q.floats[0], q.floats[1]]).toEqual([403, -70])
  })
  test('tween also fades colors', () => {
    class S extends Scene { box = this.add(new Rect(1, 1, '#ff000000')) }
    const s = new S()
    s.play(tween(s.box, { fill: '#ff0000' }, 1))
    simulate(s, 0.5)
    const half = color(s.box.fill) >>> 24
    expect(half).toBeGreaterThan(110); expect(half).toBeLessThan(145)
    simulate(s, 0.6)
    expect(color(s.box.fill)).toBe(color('#ff0000'))
  })
})

describe('sound', () => {
  const full = { volume: 1, rate: 1, pan: 0, loop: false, keep: false }
  const ones = async (n: number) => { const s = synth(n / 44_100, () => 0.5); await s.load(); return s }
  test('mixes, pans, loops, and ends', async () => {
    const s = await ones(10)
    const m = new Mixer()
    const v = m.play(s, full)
    const out = new Float32Array(40)
    m.mix(out)
    expect(out[0]).toBeCloseTo(0.5); expect(out[1]).toBeCloseTo(0.5)
    expect(out[18]).toBeCloseTo(0.5); expect(out[20]).toBe(0)
    expect(v.done).toBe(true); expect(m.playing).toBe(0)
    m.play(s, { ...full, pan: -1 }); m.mix(out)
    expect(out[0]).toBeGreaterThan(0.5); expect(out[1]).toBeCloseTo(0)
    const loop = m.play(s, { ...full, loop: true }); m.mix(out)
    expect(out[38]).toBeCloseTo(0.5)
    loop.stop(0.0001); m.mix(out)
    expect(loop.done).toBe(true)
  })
  test('loud sums are bent, not cut, and never pass 1', async () => {
    const s = await ones(100)
    const m = new Mixer()
    for (let i = 0; i < 8; i++) m.play(s, full)
    const out = new Float32Array(20); m.mix(out)
    expect(out[0]).toBeGreaterThan(0.9); expect(out[0]).toBeLessThanOrEqual(1)
  })
  test('a scene without a host is silent, and leaving a scene stops all but what is kept', async () => {
    const s = synth(1, () => 0)
    expect(new Audio().play(s).done).toBe(true)
    const m = new Mixer(), a = new Audio(m)
    expect(() => a.play(s)).toThrow('not loaded')
    await s.load()
    a.play(s, { loop: true }); a.play(s, { loop: true, keep: true })
    a.endScene()
    for (let i = 0; i < 40; i++) m.mix(new Float32Array(882))
    expect(m.playing).toBe(1)
  })
  test('changes of volume and side do not crackle', async () => {
    const s = await ones(44_100)
    const m = new Mixer()
    const v = m.play(s, { ...full, loop: true })
    const out = new Float32Array(882)
    let last = [0.5, 0.5], jump = 0
    for (let i = 0; i < 60; i++) {
      if (i % 5 === 2) { v.setPan(i % 2 ? -1 : 1); v.setVolume(i % 3 ? 0.2 : 1) }
      m.mix(out)
      for (let j = 0; j < out.length; j++) { jump = Math.max(jump, Math.abs(out[j] - last[j % 2])); last[j % 2] = out[j] }
    }
    expect(jump).toBeLessThan(0.005)
    v.setPan(-1); v.setVolume(1); m.mix(out); m.mix(out)
    expect([out[880] > 0.6, out[881] < 0.01]).toEqual([true, true])
  })
  test('the height of a sound can change while it plays', async () => {
    const s = synth(1, (t) => Math.sin(t * 100 * Math.PI * 2) * 0.5)
    await s.load()
    const m = new Mixer(), v = m.play(s, { ...full, loop: true })
    const swings = () => { const out = new Float32Array(8820); m.mix(out); let n = 0; for (let i = 2; i < out.length; i += 2) if (out[i - 2] <= 0 && out[i] > 0) n++; return n }
    expect(swings()).toBeCloseTo(10, -0.5)
    v.setRate(3); swings()
    expect(Math.abs(swings() - 30)).toBeLessThan(2)
  })
  test('music fades over to the next, and the same one goes on', async () => {
    const [one, two] = [await ones(1000), await ones(1000)]
    const m = new Mixer(), a = new Audio(m), out = new Float32Array(882)
    const run = (seconds: number) => { for (let i = 0; i < seconds * 100; i++) m.mix(out); return out[880] }
    a.music(one)
    expect(run(0.1)).toBeCloseTo(0.5)
    a.music(one)
    a.endScene()
    expect([run(0.5) > 0.49, m.playing]).toEqual([true, 1])
    a.music(two, { fade: 1 })
    // Half of both is as loud as before.
    expect(run(0.5)).toBeCloseTo(0.5, 1)
    expect(m.playing).toBe(2)
    expect(run(0.6)).toBeCloseTo(0.5)
    expect(m.playing).toBe(1)
    a.music(two, { volume: 0.4 })
    expect(run(1.1)).toBeCloseTo(0.2)
    a.music(null, { fade: 0.1 })
    run(0.2)
    expect(m.playing).toBe(0)
    a.music(two, { volume: 0.5 })
    expect(run(0.1)).toBeCloseTo(0.25)
  })
  test('a sound with a place follows its thing, also after that is gone', async () => {
    const s = await ones(1000)
    const m = new Mixer(), a = new Audio(m), out = new Float32Array(882)
    const hear = () => { a.follow(); for (let i = 0; i < 4; i++) m.mix(out); return [out[880], out[881]] }
    const parent = new Group({ x: 100 })
    const e = parent.add(new Group({ x: -100 }))
    const v = a.play(s, { at: e, reach: 200, loop: true })
    expect(hear()[0]).toBeCloseTo(0.5)
    parent.x = 200
    const [left, right] = hear()
    expect([right > left * 2, right < 0.25]).toEqual([true, true])
    parent.remove()
    expect(hear()[1]).toBeCloseTo(right)
    a.ear = { hear: (x, y) => ({ far: Math.hypot(x - 100, y), side: x - 100 }) }
    expect(hear()[0]).toBeCloseTo(0.5)
    v.setVolume(0.5)
    expect(hear()[0]).toBeCloseTo(0.25)
    v.stop(); hear(); hear()
    expect(m.playing).toBe(0)
  })
  test('reads WAV files', () => {
    const make = (format: number, bits: number, channels: number, body: Uint8Array) => {
      const b = Buffer.alloc(44 + body.length)
      b.write('RIFF', 0); b.writeUInt32LE(36 + body.length, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(format, 20)
      b.writeUInt16LE(channels, 22); b.writeUInt32LE(8000, 24); b.writeUInt16LE(channels * bits / 8, 32); b.writeUInt16LE(bits, 34)
      b.write('data', 36); b.writeUInt32LE(body.length, 40); b.set(body, 44)
      return new Uint8Array(b)
    }
    const stereo = readWav(make(1, 16, 2, new Uint8Array(new Int16Array([16384, -16384, 0, 32767]).buffer)))
    expect(stereo.rate).toBe(8000)
    expect([...stereo.channels[0]]).toEqual([0.5, 0])
    expect(stereo.channels[1][0]).toBe(-0.5)
    expect(readWav(make(1, 8, 1, new Uint8Array([128, 192]))).channels[0][1]).toBe(0.5)
    expect(readWav(make(1, 24, 1, new Uint8Array([0, 0, 0xc0]))).channels[0][0]).toBe(-0.5)
    expect(readWav(make(3, 32, 1, new Uint8Array(new Float32Array([0.25]).buffer))).channels[0][0]).toBe(0.25)
    expect(() => readWav(new Uint8Array(50))).toThrow('Not a WAV')
  })
})

describe('PNG files', () => {
  const chunk = (name: string, body: Uint8Array) => {
    const b = Buffer.alloc(12 + body.length); b.writeUInt32BE(body.length, 0); b.write(name, 4, 'latin1'); b.set(body, 8); return b
  }
  const png = (w: number, h: number, depth: number, type: number, raw: Uint8Array, extra: Buffer[] = []) => {
    const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = depth; head[9] = type
    return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), ...extra, chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array())]))
  }
  test('undoes every filter', () => {
    const w = 7, h = 10, line = w * 4
    const pixels = Uint8Array.from({ length: line * h }, (_, i) => (i % 4 === 3 ? 255 : (i * 73 + (i >> 3) * 31) & 255))
    const raw = new Uint8Array((line + 1) * h)
    const at = (y: number, i: number) => (y < 0 || i < 0 ? 0 : pixels[y * line + i])
    for (let y = 0; y < h; y++) {
      const f = y % 5
      raw[y * (line + 1)] = f
      for (let i = 0; i < line; i++) {
        const a = at(y, i - 4), b = at(y - 1, i), c = i < 4 ? 0 : at(y - 1, i - 4)
        const p = a + b - c, d = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)]
        const paeth = d[0] <= d[1] && d[0] <= d[2] ? a : d[1] <= d[2] ? b : c
        raw[y * (line + 1) + 1 + i] = at(y, i) - [0, a, b, (a + b) >> 1, paeth][f]
      }
    }
    expect([...readPng(png(w, h, 8, 6, raw)).pixels]).toEqual([...pixels])
  })
  test('reads palettes with fewer bits, and multiplies by alpha', () => {
    const got = readPng(png(3, 1, 2, 3, new Uint8Array([0, 0b00011000]), [chunk('PLTE', new Uint8Array([10, 20, 30, 200, 100, 50, 0, 0, 0])), chunk('tRNS', new Uint8Array([255, 51]))]))
    expect([...got.pixels]).toEqual([10, 20, 30, 255, 40, 20, 10, 51, 0, 0, 0, 255])
    expect(() => readPng(new Uint8Array(60))).toThrow('Not a PNG')
  })
})

describe('mixed text', () => {
  test('breaks lines across parts, keeps their fonts and colors, and does not leave indentation alone', () => {
    const t = text(['aa ', span('bbb', { weight: 700, color: '#f00' }), 'b cc\n    dddddd'], { width: 70 })
    layout(column({}, [t]), 400, 300)
    expect(t.lines.map((l) => l.text)).toEqual(['aa bbbb', 'cc', '    dddddd'])
    expect(t.lines[0].runs.map((r) => [r.text, r.x, r.mark!.font.weight, r.mark!.color])).toEqual([['aa', 0, 400, undefined], ['bbb', 30, 700, '#f00'], ['b', 60, 400, undefined]])
    expect(t.lines[0].width).toBe(70)
    expect(t.lines[2].runs[0]).toMatchObject({ text: 'dddddd', x: 40 })
  })
  test('a text can change between plain and mixed', () => {
    const on = signal(false)
    const t = text(() => (on.value ? ['a', span('b', { size: 30 })] : 'ab'))
    const all = column({}, [t])
    layout(all, 400, 300); expect(t.lines[0].parts).toBeUndefined()
    on.value = true; flush(); layout(all, 400, 300); expect(t.lines[0].parts!.map((p) => p.font.size)).toEqual([16, 30])
    on.value = false; flush(); layout(all, 400, 300); expect(t.lines[0].parts).toBeUndefined()
  })
})

describe('native controls', () => {
  const setup = (ui: UINode) => {
    const c = new Controls(() => {})
    const sync = () => { flush(); layout(ui, 400, 300); c.sync(ui) }
    sync()
    return { c, sync }
  }
  const middle = (n: UINode): [number, number] => {
    let x = n.size[0] / 2, y = n.size[1] / 2
    for (let p: UINode | null = n; p; p = p.parent) { x += p.pos[0]; y += p.pos[1]; if (p !== n) y -= p.scrollY }
    return [x, y]
  }
  test('a gamepad finds the menu, moves in it and presses, and leaves the rest to the game', () => {
    const got: string[] = []
    const { c } = setup(column({}, [
      button({}, () => got.push('hud'), 'Pause'),
      column({}, [button({}, () => got.push('a'), 'A'), button({}, () => got.push('b'), 'B')]).arrows(),
    ]))
    expect(c.navigate('Enter')).toBe(false)
    expect(c.navigate('ArrowDown')).toBe(true)
    expect(c.navigate('ArrowDown')).toBe(true)
    expect(c.navigate('Enter')).toBe(true)
    expect(got).toEqual(['b'])
    const bare = setup(column({}, button({}, () => {}, 'Pause')))
    expect([bare.c.navigate('ArrowDown'), bare.c.navigate('Enter')]).toEqual([false, false])
  })
  test('presses a button, unless the pointer is let go elsewhere or it is disabled', () => {
    let presses = 0
    const off = signal(false)
    const b = button({ width: 50, height: 20 }, () => { presses++ }, 'A').disabled(() => off.value)
    const { c, sync } = setup(stack({ width: 'grow', height: 'grow' }, [b]))
    const [x, y] = middle(b)
    expect(c.pointer('down', x, y)).toBe(true)
    c.pointer('up', x, y)
    expect(presses).toBe(1)
    c.pointer('down', x, y); c.pointer('up', 300, 200)
    expect(presses).toBe(1)
    off.value = true; sync()
    c.pointer('down', x, y); c.pointer('up', x, y)
    expect(presses).toBe(1)
    expect(c.focus.node).toBeNull()
  })
  test('the world gets what the UI does not cover, and keeps a drag that began there', () => {
    const b = button({ width: 50, height: 20 }, () => {}, 'A')
    const { c } = setup(stack({ width: 'grow', height: 'grow' }, [b]))
    expect(c.pointer('down', 300, 200)).toBe(false)
    expect(c.pointer('move', ...middle(b))).toBe(false)
    expect(c.pointer('up', ...middle(b))).toBe(false)
    expect(c.pointer('move', ...middle(b))).toBe(true)
  })
  test('two fingers hold two buttons, one of them in the world', () => {
    const got: string[] = []
    const [a, b] = ['a', 'b'].map((n) => button({ width: 50, height: 20 }, () => { got.push(n) }, n))
    const { c } = setup(column({}, [a, b]))
    expect(c.pointer('down', 300, 200, 0, 7, false)).toBe(false)
    expect(c.pointer('down', ...middle(a), 0, 8, false)).toBe(true)
    c.pointer('down', ...middle(b), 0, 9, false)
    expect(c.pointer('move', 310, 200, 0, 7, false)).toBe(false)
    c.pointer('up', ...middle(b), 0, 9, false)
    c.cancel(8); c.pointer('up', ...middle(a), 0, 8, false)
    expect(got).toEqual(['b'])
  })
  test('a finger scrolls a list, and does not press what it started on', () => {
    let presses = 0
    const all = Array.from({ length: 20 }, () => button({ width: 50, height: 20 }, () => { presses++ }, 'A'))
    const list = column({ width: 100, height: 100, scroll: true }, all)
    const { c } = setup(stack({}, [list]))
    c.pointer('down', 20, 80, 0, 5, false); c.pointer('move', 20, 77, 0, 5, false)
    expect(list.scrollY).toBe(0)
    c.pointer('move', 20, 30, 0, 5, false)
    expect(list.scrollY).toBe(50)
    c.pointer('up', 20, 30, 0, 5, false)
    expect(presses).toBe(0)
    c.pointer('down', 20, 80, 0, 6, false); c.pointer('up', 20, 82, 0, 6, false)
    expect([presses, list.scrollY]).toEqual([1, 50])
  })
  test('a slider is dragged, moved with keys, and stays on its steps', () => {
    const v = signal(0.5), s = slider(v, { width: 120, height: 20 }, { min: 0, max: 1, step: 0.1 })
    const next = button({}, () => {}, 'Next')
    const { c, sync } = setup(column({}, [s, next]).arrows())
    c.pointer('down', 10, 10); expect(v.value).toBe(0)
    // Also far above it, and past its end.
    c.pointer('move', 60, 200); expect(v.value).toBe(0.5)
    c.pointer('move', 900, 10); expect(v.value).toBe(1)
    c.pointer('up', 70, 10); expect(v.value).toBe(0.6)
    c.setFocus(s)
    c.key('ArrowLeft'); c.key('ArrowLeft'); c.key('ArrowLeft'); expect(v.value).toBe(0.3)
    expect([c.navigate('ArrowRight'), v.value]).toEqual([true, 0.4])
    c.key('End'); expect(v.value).toBe(1); sync()
    expect([s.children[2].pos[0], s.children[1].size[0]]).toEqual([100, 110])
    c.key('ArrowDown'); expect(c.focus.node).toBe(next)
  })
  test('a finger that starts on a slider can still scroll', () => {
    const v = signal(0.5), list = column({ width: 120, height: 60, scroll: true }, [slider(v, { width: 120, height: 40 }), box({ height: 200 })])
    const { c } = setup(stack({}, [list]))
    c.pointer('down', 20, 30, 0, 5, false); c.pointer('move', 22, 5, 0, 5, false); c.pointer('up', 22, 5, 0, 5, false)
    expect([v.value, list.scrollY]).toEqual([0.5, 25])
    list.scrollY = 0
    c.pointer('down', 20, 30, 0, 5, false); c.pointer('move', 60, 32, 0, 5, false); c.pointer('move', 110, 0, 0, 5, false); c.pointer('up', 110, 0, 0, 5, false)
    expect([v.value, list.scrollY]).toEqual([1, 0])
  })
  test('a page before the game has a slider in the same place', () => {
    const ui = stack({}, slider(signal(0.25), { width: 'grow' }))
    layout(ui, 400, 300)
    const html = new HtmlWriter((u) => u).write(ui)
    expect(html).toContain('width:calc((100% - 20px)*0.25 + 10px)')
    expect(html).toContain('margin-left:calc((100% - 20px)*0.25)')
  })
  test('a checkbox turns something on and says so', () => {
    const v = signal(false), b = checkbox(v, 'Music')
    const { c, sync } = setup(column({}, b))
    c.setFocus(b); c.key('Space'); sync()
    expect([v.value, b.ariaRole, b.ariaMore.get('checked')]).toEqual([true, 'checkbox', 'true'])
  })
  test('arrows choose a tab, Tab stops once, and the arrows go on below', () => {
    const v = signal('b'), bar = tabs(v, { a: 'A', b: 'B', c: 'C' }), under = button({}, () => {}, 'Under')
    const { c, sync } = setup(column({}, [bar, under]).arrows())
    c.key('Tab'); expect(v.value).toBe('b')
    c.key('ArrowRight'); sync(); expect(v.value).toBe('c')
    c.key('ArrowDown'); expect([c.focus.node, v.value]).toEqual([under, 'c'])
    // Coming back does not choose another one.
    c.key('ArrowUp'); expect([(c.focus.node as Button).isStop, v.value]).toEqual([true, 'c'])
    c.key('Tab'); expect(c.focus.node).toBe(under)
  })
  test('a dropdown opens over everything, and gives the focus back', () => {
    const v = signal(2), d = dropdown(v, [[1, 'One'], [2, 'Two'], [3, 'Three']])
    let behind = 0
    const all = column({}, [column({ height: 60, scroll: true }, d), button({}, () => { behind++ }, 'Behind')])
    const { c, sync } = setup(all)
    c.setFocus(d, true); c.key('Enter'); sync()
    expect([all.layers.length, c.focus.node!.ariaRole, c.focus.node!.ariaMore.get('selected')]).toEqual([1, 'option', 'true'])
    // Its list is right under it, not cut off by what it is in.
    expect(c.focus.node!.parent!.pos[1]).toBe(d.size[1] + 4)
    c.key('ArrowDown'); sync()
    c.key('Enter'); sync()
    expect([v.value, all.layers.length, c.focus.node]).toEqual([3, 0, d])
    // A press next to it only closes it.
    c.key('Enter'); sync(); c.pointer('down', 390, 290); sync()
    expect([v.value, all.layers.length, behind]).toEqual([3, 0, 0])
  })
  test('while a dialog is open, nothing behind it can be reached', () => {
    const open = signal(false), got: string[] = []
    const opener = button({ width: 400, height: 300 }, () => { open.value = true }, 'Open')
    const all = box({ color: '#123' }, [opener, dialog(open, {}, () => [heading(2, 'Leave?'), button({}, () => got.push('yes'), 'Yes'), button({}, () => { open.value = false }, 'No')])])
    const { c, sync } = setup(all)
    c.setFocus(opener, true); c.navigate('Enter'); sync()
    const [layer] = all.layers, panel = layer.children[0]
    expect([panel.ariaRole, panel.ariaLabel, (c.focus.node as Button).parent]).toEqual(['dialog', 'Leave?', panel])
    c.key('Tab'); c.key('Tab'); expect(c.focus.node!.parent).toBe(panel)
    c.navigate('Enter'); expect(got).toEqual(['yes'])
    expect(c.navigate('Escape')).toBe(true); sync()
    expect([open.value, c.focus.node, c.navigate('Escape')]).toEqual([false, opener, false])
  })
  test('Tab and arrows move the focus, and Enter presses', () => {
    const pressed: string[] = []
    const make = (n: string) => button({ width: 50, height: 20 }, () => { pressed.push(n) }, n)
    const [a, b, d] = ['a', 'b', 'd'].map(make)
    const { c } = setup(column({}, [a, column({}, [b, d]).arrows()]))
    c.key('Tab'); expect(c.focus.node).toBe(a)
    c.key('ArrowDown'); expect(c.focus.node).toBe(a)
    c.key('Tab'); c.key('ArrowDown'); expect(c.focus.node).toBe(d)
    c.key('Enter'); expect(pressed).toEqual(['d'])
    c.key('Tab'); expect(c.focus.node).toBe(a)
    c.key('Tab', true); expect(c.focus.node).toBe(d)
  })
  test('typing edits text, and the game does not see those keys', () => {
    const name = signal('ab')
    const i = input(name, { width: 100 })
    const { c } = setup(row({}, [i]))
    c.pointer('down', ...middle(i))
    expect(c.key('KeyX')).toBe(true); c.type('x')
    expect(name.value).toBe('abx')
    c.key('ArrowLeft'); c.type('😀'); expect(name.value).toBe('ab😀x')
    c.key('Backspace'); expect(name.value).toBe('abx')
    c.key('Home'); c.key('Delete'); expect(name.value).toBe('bx')
    c.type('\r'); expect(name.value).toBe('bx')
    c.key('Escape'); expect(c.key('KeyX')).toBe(false)
  })
  test('scrolls with the wheel and to what has focus', () => {
    const all = Array.from({ length: 10 }, (_, i) => button({ height: 30, width: 80 }, () => {}, String(i)))
    const list = column({ height: 60, width: 100, scroll: true }, all)
    const { c } = setup(column({}, [list]))
    c.wheel(20, 20, 50); expect(list.scrollY).toBe(50)
    c.wheel(20, 20, 9999); expect(list.scrollY).toBe(240)
    c.setFocus(all[0]); expect(list.scrollY).toBe(0)
    c.setFocus(all[5]); expect(list.scrollY).toBe(120)
  })
  test('a new button can ask for the focus, once', () => {
    const show = signal(true)
    const b = button({ width: 50, height: 20 }, () => {}, 'A').autoFocus()
    const { c, sync } = setup(column({}, [b, text(() => String(show.value))]))
    expect(c.focus.node).toBe(b)
    c.setFocus(null); show.value = false; sync()
    expect(c.focus.node).toBeNull()
  })
})

describe('the build', () => {
  test('leaves the other platform out', async () => {
    const [web, native] = await Promise.all((['web', 'native'] as const).map(async (target) => {
      const { files } = await build({ root: 'battle', target })
      return files.get('game.js')!.text()
    }))
    for (const word of ['.node"', 'SV_Position', 'makePipeline', 'openWindow']) { expect(web).not.toContain(word); expect(native).toContain(word) }
    for (const word of ['requestAdapter', 'createElement', 'AudioContext', 'textureLoad']) { expect(native).not.toContain(word); expect(web).toContain(word) }
  })
  test('brings the add-on along, in one file', async () => {
    const [native, web] = await Promise.all((['native', 'web'] as const).map(async (target) => [...(await build({ root: 'battle', target })).files.keys()]))
    expect(native.filter((name) => /\.(node|dll)$/.test(name))).toEqual([expect.stringMatching(/^system\.win32-x64.*\.node$/)])
    expect(web.filter((name) => /\.(node|dll)$/.test(name))).toEqual([])
  })
  test('fails if a game brings in the other platform', async () => {
    const { mkdtemp, mkdir, rm, writeFile } = await import('node:fs/promises')
    await mkdir('tests/out', { recursive: true })
    const root = await mkdtemp('tests/out/stray-')
    try {
      await mkdir(`${root}/src`)
      await writeFile(`${root}/src/main.ts`, `import { launch } from '../../../../packages/glyde/src/web'\nexport default launch\n`)
      expect(build({ root, target: 'native' })).rejects.toThrow('the other platform')
      await Bun.sleep(300)
    } finally { await rm(root, { recursive: true }) }
  })
})

describe('project paths', () => {
  test('may be relative, inside the game, and outside of the workspace', async () => {
    const { mkdtemp, mkdir, rm, writeFile } = await import('node:fs/promises')
    const { tmpdir } = await import('node:os')
    const { join, relative } = await import('node:path')
    const { findProject } = await import('../packages/glyde/src/tool/config')
    const game = await mkdtemp(join(tmpdir(), 'glyde-'))
    try {
      await mkdir(join(game, 'src/parts'), { recursive: true })
      await writeFile(join(game, 'tsconfig.json'), '{ "compilerOptions": { "paths": { "~/*": ["./src/*"] } } }')
      await writeFile(join(game, 'src/parts/tone.ts'), "import { mix } from 'glyde'\nexport const tone = (t: number) => mix('#000', '#fff', t)\n")
      await writeFile(join(game, 'src/main.ts'), "import { box, Scene, shader, type Game } from 'glyde'\nimport { tone } from '~/parts/tone'\nimport map from './level.tmj'\nconsole.log(map)\nconst fill = shader((p) => tone(p.x))\nclass S extends Scene { ui() { return box({ fill }) } }\nexport default class { main(game: Game) { game.go(S) } }\n")
      await writeFile(join(game, 'src/level.tmj'), '{ "orientation": "orthogonal" }')
      const path = relative('.', game)
      expect(path.startsWith('..')).toBe(true)
      for (const p of ['', 'src', 'src/main.ts', 'src/parts']) expect(findProject(join(path, p))).toBe(game)
      expect(() => findProject(join(path, 'nope'))).toThrow('There is no')
      expect(() => findProject(tmpdir())).toThrow('There is no game in')
      expect((await (await build({ root: path, target: 'web', dev: true })).files.get('game.js')!.text())).toContain('fn tone_')
      expect((await (await build({ root: path, target: 'native', dev: true })).files.get('game.js')!.text())).toContain('gl_fragment')
      // Maps of the Tiled editor are data, not files to load.
      expect((await (await build({ root: path, target: 'web', dev: true })).files.get('game.js')!.text())).toContain('orientation: "orthogonal"')
    } finally { await rm(game, { recursive: true }) }
  })
})

describe('glyde.config.ts', () => {
  const game = async (config: string, use: (root: string, write: (text: string) => Promise<unknown>) => Promise<void>) => {
    const { mkdtemp, rm } = await import('node:fs/promises'), { tmpdir } = await import('node:os'), { join } = await import('node:path')
    // Far away from this engine, where nothing is installed.
    const root = await mkdtemp(join(tmpdir(), 'glyde-')), write = (text: string) => Bun.write(join(root, 'glyde.config.ts'), text)
    try {
      await Bun.write(join(root, 'game/start.ts'), "import { Scene, type Game } from 'glyde'\ndeclare const API: string\nconsole.log(API)\nexport default class { main(game: Game) { game.go(Scene) } }\n")
      await Bun.write(join(root, 'icon.png'), await Bun.file('tests/assets/src/panel.png').arrayBuffer())
      await write(config)
      await use(root, write)
    } finally { await rm(root, { recursive: true }) }
  }
  const task = { command: 'build', target: 'web', dev: false } as const
  const start = "import { defineConfig } from 'glyde/config'\nexport default "
  test('reaches the page and the game', () => game(`${start}defineConfig({ main: 'game/start.ts', title: 'Far', description: 'Away', icon: './icon.png', web: { mirror: false }, window: { width: 300 }, define: { API: 'https://a.b' } })`, async (root) => {
    const { files } = await build({ root, target: 'web', dev: true }), page = await files.get('index.html')!.text(), code = await files.get('game.js')!.text()
    expect(page).toContain('<title>Far</title>')
    expect(page).toContain('Away')
    // Without what the bundler decides: quotes, spaces, and how it writes `false`. The source map would only fill the screen.
    const plain = code.split('//# sourceMappingURL')[0].replaceAll('false', '!1').replace(/["'`\s]/g, '')
    expect(['https://a.b', 'title:Far', 'mirror:!1', 'width:300'].filter((part) => !plain.includes(part))).toEqual([])
    expect([...files.keys()].some((name) => /^icon-.*\.png$/.test(name))).toBe(true)
  }))
  test('can depend on what is done, and is read again after an edit', () => game(`${start}defineConfig(({ target, dev }) => ({ main: 'game/start.ts', title: target + dev, android: { key: 'my.keystore' } }))`, async (root, write) => {
    const { openProject } = await import('../packages/glyde/src/tool/config')
    expect((await openProject(`${root}/game`, task)).config).toMatchObject({ title: 'webfalse', out: `${root}/dist`, android: { key: `${root}/my.keystore` } })
    await write(`${start}{ main: 'game/start.ts', title: 'New' }`)
    expect((await openProject(root, task)).config.title).toBe('New')
  }))
  test('says what is wrong with it', () => game('', async (root, write) => {
    const { openProject } = await import('../packages/glyde/src/tool/config'), after = async (text: string) => { await write(text); return openProject(root, task) }
    await expect(after(`${start}{ main: 'game/start.ts', tilte: 'x' }`)).rejects.toThrow('there is no `tilte`. There is `main`, `title`')
    await expect(after(`${start}{ main: 'game/start.ts', window: { widht: 3 } }`)).rejects.toThrow('there is no `window.widht`')
    await expect(after(`${start}{ main: 'game/start.ts', server: { port: '80' } }`)).rejects.toThrow('`server.port` has to be a number')
    await expect(after(`${start}{ main: 'game/start.ts', native: { gpu: 'metal' } }`)).rejects.toThrow("'direct3d12' or 'vulkan'")
    await expect(after(`${start}{ main: 'game/start.ts', icon: 'none.png' }`)).rejects.toThrow('There is none at')
    await expect(after(`${start}{ main: 'nope.ts' }`)).rejects.toThrow('There is no')
    await expect(after('export const x = 1')).rejects.toThrow('has to export its settings')
    await expect(after('export default (')).rejects.toThrow('glyde.config.ts')
  }))
})

describe('main', () => {
  const start = async (main: (game: any) => unknown) => {
    const { launch } = await import('../packages/glyde/src/game')
    const { platform, setPlatform } = await import('../packages/glyde/src/platform')
    const before = platform(true)
    const host = { width: 100, height: 100, dpr: 1, renderer: {}, open: async () => {}, resize() {}, listen() {}, close() {}, requestFrame() {} }
    setPlatform({ ...before, host: () => host } as never)
    try { return await launch(class { main(game: any) { return main(game) as void } }) } finally { setPlatform(before as never) }
  }
  test('shows the first scene, and may go on after it', async () => {
    const { Scene } = await import('../packages/glyde/src/scene')
    class Splash extends Scene {}
    class Menu extends Scene {}
    expect((await start((game) => { game.go(Menu) })).scene).toBeInstanceOf(Menu)
    let next!: () => void
    const game = await start(async (game) => {
      await game.go(Splash)
      await new Promise<void>((resolve) => { next = resolve })
      await game.go(Menu)
    })
    expect(game.scene).toBeInstanceOf(Splash)
    next()
    await Bun.sleep(1)
    expect(game.scene).toBeInstanceOf(Menu)
  })
  test('explains what is wrong', async () => {
    const { Scene } = await import('../packages/glyde/src/scene')
    await expect(start(() => {})).rejects.toThrow('has to show a scene')
    await expect(start(() => { throw new Error('mine') })).rejects.toThrow('mine')
    class Broken extends Scene { enter() { throw new Error('in enter') } }
    await expect(start((game) => { game.go(Broken) })).rejects.toThrow('in enter')
    // Stopped while it was still busy: nothing opens anymore.
    const game = await start(async (game) => { game.stop(); await game.go(Scene) })
    expect(game.scene).toBeUndefined()
  })
})
