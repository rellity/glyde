import { afterAll, describe, expect, test } from 'bun:test'
import { join, type Room } from 'glyde'
import { relay } from '../packages/glyde/src/tool/relay'
import { downOn } from '../packages/glyde/src/web/motion'

const server = relay({ port: 0, guests: 3 })
const at = `ws://localhost:${server.port}`
afterAll(() => { void server.stop(true) })
const rest = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** Waits until it is so, and gives up after two seconds. */
async function until(what: () => unknown): Promise<void> { for (let i = 0; i < 200 && !what(); i++) await rest(10); expect(what()).toBeTruthy() }
type P = { x: number; looks: string }

for (const [where, place] of [['over the server', `${at}/`], ['between tabs', 'local:']] as const) describe(where, () => {
  const enter = (room: string, name: string) => join<unknown, P>(place + room, { name })
  test('who is there, who decides, and messages', async () => {
    const a = await enter('one', 'Ada'); await rest(3); const b = await enter('one', 'Bo'); await rest(3); const c = await enter('one', 'Cy')
    const other = await enter('two', 'Di')
    await until(() => a.others.length === 2 && b.others.length === 2 && c.others.length === 2)
    expect(a.others.map((g) => g.name).sort()).toEqual(['Bo', 'Cy'])
    expect(other.others.length).toBe(0)
    expect([a, b, c, other].map((r) => r.host.value)).toEqual([true, false, false, true])
    const heard: string[] = []
    const listen = (r: Room<unknown, P>, who: string) => r.hear((m, from) => heard.push(`${from.name}>${who} ${m}`))
    listen(b, 'b')
    a.send('one'); a.send('two'); a.send('only b', a.others.find((g) => g.name === 'Bo'))
    await until(() => heard.length === 3)
    // These came before somebody listened.
    listen(c, 'c')
    await until(() => heard.length === 5)
    expect(heard).toEqual(['Ada>b one', 'Ada>b two', 'Ada>b only b', 'Ada>c one', 'Ada>c two'])
    a.leave()
    expect(a.joined.value).toBe(false)
    await until(() => b.host.value)
    expect(c.host.value).toBe(false)
    for (const r of [b, c, other]) r.leave()
  })
  test('shares arrive smoothly, also for those who come later', async () => {
    const a = await enter('three', 'Ada'); await rest(3); const b = await enter('three', 'Bo')
    await until(() => b.others.length === 1)
    const seen: number[] = [], from = performance.now(), you = b.others[0]
    expect(you.shared).toBeNull()
    while (performance.now() - from < 700) {
      a.share({ x: performance.now() - from, looks: 'left' })
      const s = you.shared
      if (s) seen.push(s.x)
      await rest(8)
    }
    // It never goes back, and never far at once, though a message comes only every 50 ms.
    for (let i = 1; i < seen.length; i++) { expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]); expect(seen[i] - seen[i - 1]).toBeLessThan(45) }
    expect(seen.at(-1)).toBeGreaterThan(480)
    a.share({ x: 5000, looks: 'right' }, { jump: true })
    const between: number[] = []
    await until(() => { const { x } = you.shared!; between.push(x); return x === 5000 })
    expect(between.every((x) => x === 5000 || x < 750)).toBe(true)
    expect(you.shared!.looks).toBe('right')
    const late = await enter('three', 'Cy')
    await until(() => late.others.find((g) => g.name === 'Ada')?.shared?.x === 5000)
    for (const r of [a, b, late]) r.leave()
  })
})

test('full rooms, no server, bad names, and leaving with a scene', async () => {
  const all = await Promise.all([1, 2, 3].map((n) => join(`${at}/full`, { name: String(n) })))
  await expect(join(`${at}/full`)).rejects.toThrow('full')
  await expect(join('ws://localhost:1/x')).rejects.toThrow('Could not connect to localhost:1')
  await expect(join(`${at}/a.b`)).rejects.toThrow('Could not connect')
  const done = new AbortController(), r = await join(`${at}/full2`, { signal: done.signal })
  done.abort()
  expect(r.joined.value).toBe(false)
  await expect(join(`${at}/full2`, { signal: done.signal })).rejects.toThrow()
  for (const r of all) r.leave()
})
test('nobody can speak for somebody else, or too much', async () => {
  const a = await join(`${at}/bad`, { name: 'Ada' }), heard: unknown[] = []
  a.hear((m, from) => heard.push([m, from.name]))
  const open = async () => { const s = new WebSocket(`${at}/bad?name=Eve${'e'.repeat(50)}`); const gone = new Promise<number>((r) => { s.onclose = (e) => r(e.code) }); await new Promise((r) => { s.onmessage = r }); return { s, gone } }
  const one = await open()
  one.s.send(JSON.stringify({ t: 'say', from: a.me.id, m: 1 }))
  await until(() => heard.length === 1)
  expect(heard).toEqual([[1, `Eve${'e'.repeat(29)}`]])
  one.s.send('{"t":"out","id":1}')
  expect(await one.gone).toBe(1008)
  const two = await open()
  for (let i = 0; i < 400; i++) two.s.send('{"t":"say","m":2}')
  expect(await two.gone).toBe(1008)
  await until(() => a.others.length === 0)
  expect(a.joined.value).toBe(true)
  a.leave()
})
test('down on the screen, however the phone is held', () => {
  const near = (p: { x: number; y: number }, x: number, y: number) => { expect(p.x).toBeCloseTo(x, 5); expect(p.y).toBeCloseTo(y, 5) }
  const G = 9.81
  near(downOn({ x: 0, y: G }, 0), 0, 1)      // upright
  near(downOn({ x: -G, y: 0 }, 0), 1, 0)     // its right side down
  near(downOn({ x: G, y: 0 }, 90), 0, 1)     // turned to the left, and the picture with it
  near(downOn({ x: -G, y: 0 }, 270), 0, 1)
  near(downOn({ x: 0, y: -G }, 180), 0, 1)
  near(downOn({ x: 0, y: 0 }, 90), 0, 0)     // flat
})

test('leaving twice, as when a scene ends and later the page closes, is fine', async () => {
  const room = await join('local:twice', { name: 'Ada' })
  room.leave()
  expect(() => room.leave()).not.toThrow()
  expect(room.joined.peek()).toBe(false)
})
