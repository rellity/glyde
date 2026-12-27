import { expect, test } from 'bun:test'
import { join } from 'node:path'
import { build } from '../packages/glyde/src/tool/build'
import { sourceMark } from '../packages/glyde/src/native/cpp/build'

const NATIVE = join(import.meta.dir, '../packages/glyde/src/native')

test('Hermes and Bun offer the game the same', async () => {
  const names = async (file: string) => [...(await Bun.file(join(NATIVE, file)).text()).matchAll(/^export (?:async )?(?:const|function) (\w+)/gm)].map((m) => m[1]).sort()
  expect(await names('os.hermes.ts')).toEqual(await names('os.ts'))
})

test('the libraries for Android were built from the code that is here', async () => {
  for (const abi of ['arm64-v8a', 'x86_64']) expect(Buffer.from(await Bun.file(join(NATIVE, `android/${abi}/libglyde.so`)).arrayBuffer()).includes(await sourceMark())).toBe(true)
})

/** Runs the code that is built for Android with a system that only writes down what it is asked for. */
test('a game for Android needs nothing of Bun, and keeps time by itself', async () => {
  const { files } = await build({ root: join(import.meta.dir, '../overland'), target: 'android' })
  const code = await files.get('game.js')!.text()
  expect(code).not.toMatch(/\b(Bun|Buffer|require)\b[.(]|\bprocess\.|import\.meta|^import /m)
  expect(code).not.toContain('SV_Position') // the shaders of Direct3D
  const { stdout, stderr } = Bun.spawnSync([process.execPath, 'run', '-'], { stdin: Buffer.from(`
    delete globalThis.TextDecoder; delete globalThis.TextEncoder; delete globalThis.AbortController
    const said = [], print = console.log; let now = 0
    globalThis.glydeSystem = new Proxy({ log: (level, text) => said.push(text), now: () => now, homeFolder: () => '/home', setting: () => '' }, { get: (t, k) => t[k] ?? (() => { throw new Error('asked for ' + String(k)) }) })
    try { (0, eval)(${JSON.stringify(code)}) } catch (e) { said.push(e.message) }
    const done = []
    setTimeout((a) => done.push(a), 30, 'late'); setTimeout(() => done.push('early'), 10); const no = setTimeout(() => done.push('never'), 5); clearTimeout(no)
    let n = 0; const often = setInterval(() => { done.push('often'); if (++n === 2) clearInterval(often) }, 12)
    setImmediate(() => done.push('now'))
    const waits = []; for (let i = 0; i < 40; i++) { waits.push(glydeTurn()); now++ }
    print(JSON.stringify({ done, first: waits[0], letters: new TextDecoder().decode(new TextEncoder().encode('aé€😀')) }))`), stdout: 'pipe', stderr: 'pipe' })
  expect(stderr.toString()).toBe('')
  expect(JSON.parse(stdout.toString().trim().split('\n').at(-1)!)).toEqual({ done: ['now', 'early', 'often', 'often', 'late'], first: 10, letters: 'aé€😀' })
})
